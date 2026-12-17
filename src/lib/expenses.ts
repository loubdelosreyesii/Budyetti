import type { BudgetCategory, BudgetExpense, BudgetSubcategory } from "@/lib/budget";

export type PaymentMethod = BudgetExpense["payment_method"];

export const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "debit", label: "Debit card / bank" },
  { value: "e_wallet", label: "E-wallet" },
];

export const importedExpenseNote = "Imported total";
const legacyPrefix = "budyetti:budget-actuals:";
const legacyBackupPrefix = "budyetti:budget-actuals-imported:";

function roundCents(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/** The calendar date where the user is, which can differ from the server's UTC date. */
export function localDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

export function lastDayOfMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** Today, or the last day of the month being viewed when that month is already over. */
export function defaultExpenseDate(month: string, today: string) {
  return month < today.slice(0, 7) ? lastDayOfMonth(month) : today;
}

export function validateExpenseDraft(
  draft: { amount: string; categoryId: string; spentAt: string },
  today: string,
) {
  const amount = Number(draft.amount);
  if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(draft.amount.trim()) || amount <= 0) {
    return "Enter an amount greater than zero, with up to two decimals.";
  }
  if (amount >= 1e12) return "Enter a smaller amount.";
  if (!draft.categoryId) return "Choose a category.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.spentAt) || draft.spentAt < "2000-01-01") return "Choose a valid date.";
  if (draft.spentAt > today) return "The date cannot be in the future.";
  return "";
}

export type LegacyMonth = { key: string; month: string; values: Record<string, string> };

/** Reads the Actual Spent totals that older versions kept only in this browser. */
export function readLegacyActuals(
  storage: Pick<Storage, "length" | "key" | "getItem">,
  ownerId: string,
  today: string,
): LegacyMonth[] {
  const prefix = `${legacyPrefix}${ownerId}:`;
  const months: LegacyMonth[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const month = key.slice(prefix.length);
    if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) || month > today.slice(0, 7)) continue;
    try {
      const parsed: unknown = JSON.parse(storage.getItem(key) ?? "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      const values = Object.fromEntries(
        Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      );
      months.push({ key, month, values });
    } catch {
      // Unreadable entries stay where they are.
    }
  }
  return months.sort((left, right) => left.month.localeCompare(right.month));
}

/** Keeps the old values as a backup under a name that is no longer offered for import. */
export function archiveLegacyActuals(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  months: LegacyMonth[],
) {
  for (const { key } of months) {
    const value = storage.getItem(key);
    if (value === null) continue;
    storage.setItem(key.replace(legacyPrefix, legacyBackupPrefix), value);
    storage.removeItem(key);
  }
}

export type LegacyImportRow = {
  importKey: string;
  month: string;
  spentAt: string;
  categoryId: string;
  subcategoryId: string | null;
  categoryName: string;
  label: string;
  amount: number;
  currency: string;
};

export type LegacyImportSkip = { month: string; label: string; amount: number; currency: string; reason: string };

/** Decides which old totals become expenses, so the budget shows the same spending afterwards. */
export function planLegacyImport({
  months,
  categories,
  subcategories,
  loanCategoryIds,
  groceryCartTotal,
  currencyForMonth,
  today,
}: {
  months: LegacyMonth[];
  categories: BudgetCategory[];
  subcategories: BudgetSubcategory[];
  loanCategoryIds: Set<string>;
  groceryCartTotal: (month: string) => number;
  currencyForMonth: (month: string) => string;
  today: string;
}) {
  const rows: LegacyImportRow[] = [];
  const skipped: LegacyImportSkip[] = [];
  for (const { month, values } of months) {
    const currency = currencyForMonth(month);
    // Carts are counted on their own, so only the typed amount above them is new spending.
    let cartTotalLeft = groceryCartTotal(month);
    for (const [id, value] of Object.entries(values)) {
      const typed = roundCents(Number(value));
      if (!Number.isFinite(typed) || typed <= 0) continue;
      const subcategory = subcategories.find((row) => row.id === id);
      const category = categories.find((row) => row.id === (subcategory?.category_id ?? id));
      const label = category
        ? subcategory ? `${category.name} · ${subcategory.name}` : category.name
        : "Deleted item";
      const skip = (reason: string) => skipped.push({ month, label, amount: typed, currency, reason });
      if (!category) {
        skip("The category or subcategory was deleted.");
        continue;
      }
      if (category.system_key === "credit_cards") {
        skip("Card spending is counted from card payments.");
        continue;
      }
      if (loanCategoryIds.has(category.id)) {
        skip("Loan spending is counted from paid installments.");
        continue;
      }
      if (!subcategory && subcategories.some((row) => row.category_id === category.id)) {
        skip("This category is counted from its subcategories.");
        continue;
      }
      let amount = typed;
      if (category.system_key === "groceries") {
        const covered = Math.min(cartTotalLeft, typed);
        cartTotalLeft = roundCents(cartTotalLeft - covered);
        amount = roundCents(typed - covered);
        if (amount <= 0) {
          skip("Already counted from completed grocery carts.");
          continue;
        }
      }
      rows.push({
        importKey: `${month}:${id}`,
        month,
        spentAt: defaultExpenseDate(month, today),
        categoryId: category.id,
        subcategoryId: subcategory?.id ?? null,
        categoryName: category.name,
        label,
        amount,
        currency,
      });
    }
  }
  return { rows, skipped };
}
