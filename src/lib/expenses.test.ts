import assert from "node:assert/strict";
import test from "node:test";
import type { BudgetCategory, BudgetSubcategory } from "./budget.ts";
import {
  acceptsExpenses,
  archiveLegacyActuals,
  defaultExpenseDate,
  frequentCategoryIds,
  isPaymentMethod,
  lastDayOfMonth,
  localDate,
  planCurrencyForMonth,
  planLegacyImport,
  readLegacyActuals,
  validateExpenseDraft,
} from "./expenses.ts";

const today = "2026-12-17";

test("frequentCategoryIds ranks the last 60 days by use, then by most recent", () => {
  const expenses = [
    { category_id: "food", spent_at: "2026-12-16" },
    { category_id: "food", spent_at: "2026-12-01" },
    { category_id: "transport", spent_at: "2026-12-15" },
    { category_id: "transport", spent_at: "2026-11-30" },
    { category_id: "fun", spent_at: "2026-12-10" },
    { category_id: "old", spent_at: "2026-09-01" },
    { category_id: "old", spent_at: "2026-09-02" },
    { category_id: "old", spent_at: "2026-09-03" },
    { category_id: "cards", spent_at: "2026-12-16" },
    { category_id: null, spent_at: "2026-12-16" },
    { category_id: "future", spent_at: "2026-12-20" },
  ];
  const accepted = ["food", "transport", "fun", "old", "future"];
  assert.deepEqual(frequentCategoryIds(expenses, accepted, today), ["food", "transport", "fun"]);
  assert.deepEqual(frequentCategoryIds(expenses, accepted, today, 1), ["food"]);
  assert.deepEqual(frequentCategoryIds([], accepted, today), []);
});

test("acceptsExpenses leaves out card and loan categories", () => {
  const loanIds = new Set(["car"]);
  assert.equal(acceptsExpenses({ id: "food", system_key: null }, loanIds), true);
  assert.equal(acceptsExpenses({ id: "cards", system_key: "credit_cards" }, loanIds), false);
  assert.equal(acceptsExpenses({ id: "car", system_key: null }, loanIds), false);
});

test("planCurrencyForMonth uses the month's plan or the default", () => {
  const plans = [{ plan_month: "2026-12-01", currency: "USD" }];
  assert.equal(planCurrencyForMonth(plans, "2026-12", "PHP"), "USD");
  assert.equal(planCurrencyForMonth(plans, "2026-11", "PHP"), "PHP");
});

test("isPaymentMethod accepts only known methods", () => {
  assert.equal(isPaymentMethod("e_wallet"), true);
  assert.equal(isPaymentMethod("bitcoin"), false);
  assert.equal(isPaymentMethod(null), false);
});

function memoryStorage(entries: Record<string, string>) {
  const values = new Map(Object.entries(entries));
  return {
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

const categories = [
  { id: "rent", name: "Rent", system_key: null },
  { id: "utilities", name: "Utilities", system_key: null },
  { id: "groceries", name: "Groceries", system_key: "groceries" },
  { id: "cards", name: "Credit Cards", system_key: "credit_cards" },
  { id: "car", name: "Car loan", system_key: null },
] as BudgetCategory[];
const subcategories = [{ id: "power", category_id: "utilities", name: "Electricity" }] as BudgetSubcategory[];

function plan(values: Record<string, string>, cartTotal = 0, month = "2026-11") {
  return planLegacyImport({
    months: [{ key: "key", month, values }],
    categories,
    subcategories,
    loanCategoryIds: new Set(["car"]),
    groceryCartTotal: () => cartTotal,
    currencyForMonth: () => "PHP",
    today,
  });
}

test("expense dates use the local calendar and default to the month being viewed", () => {
  assert.equal(localDate(new Date(2026, 0, 5, 1)), "2026-01-05");
  assert.equal(lastDayOfMonth("2028-02"), "2028-02-29");
  assert.equal(defaultExpenseDate("2026-11", today), "2026-11-30");
  assert.equal(defaultExpenseDate("2026-12", today), today);
  assert.equal(defaultExpenseDate("2027-01", today), today);
});

test("expense drafts need a positive amount, a category, and a date that is not in the future", () => {
  const draft = { amount: "150.50", categoryId: "rent", spentAt: today };
  assert.equal(validateExpenseDraft(draft, today), "");
  for (const amount of ["", "0", "-1", "1.234", "1e3", "."]) {
    assert.notEqual(validateExpenseDraft({ ...draft, amount }, today), "", amount);
  }
  assert.equal(validateExpenseDraft({ ...draft, categoryId: "" }, today), "Choose a category.");
  assert.equal(validateExpenseDraft({ ...draft, spentAt: "2026-12-18" }, today), "The date cannot be in the future.");
});

test("old browser totals are read per account, then archived instead of deleted", () => {
  const storage = memoryStorage({
    "budyetti:budget-actuals:user:2026-12": '{"rent":"5000"}',
    "budyetti:budget-actuals:user:2026-11": '{"rent":"4000"}',
    "budyetti:budget-actuals:user:2027-01": '{"rent":"1"}',
    "budyetti:budget-actuals:user:2026-10": "not json",
    "budyetti:budget-actuals:other:2026-12": '{"rent":"9"}',
    "budyetti-theme": "dark",
  });
  const months = readLegacyActuals(storage, "user", today);
  assert.deepEqual(months.map((row) => row.month), ["2026-11", "2026-12"]);
  archiveLegacyActuals(storage, months);
  assert.deepEqual(readLegacyActuals(storage, "user", today), []);
  assert.equal(storage.getItem("budyetti:budget-actuals-imported:user:2026-12"), '{"rent":"5000"}');
  assert.equal(storage.getItem("budyetti:budget-actuals:other:2026-12"), '{"rent":"9"}');
});

test("old totals become one expense each, with a stable key that prevents repeats", () => {
  const { rows, skipped } = plan({ rent: "5000", power: "2100.05", groceries: "0" });
  assert.deepEqual(rows.map((row) => [row.importKey, row.categoryId, row.subcategoryId, row.amount, row.spentAt]), [
    ["2026-11:rent", "rent", null, 5000, "2026-11-30"],
    ["2026-11:power", "utilities", "power", 2100.05, "2026-11-30"],
  ]);
  assert.deepEqual(skipped, []);
  assert.deepEqual(plan({ rent: "5000" }).rows[0], rows[0]);
  assert.equal(plan({ rent: "5000" }, 0, "2026-12").rows[0].spentAt, today);
});

test("old totals that are counted elsewhere are reported instead of imported", () => {
  const { rows, skipped } = plan({ cards: "900", car: "800", utilities: "700", gone: "600" });
  assert.deepEqual(rows, []);
  assert.deepEqual(skipped.map((row) => [row.label, row.amount]), [
    ["Credit Cards", 900],
    ["Car loan", 800],
    ["Utilities", 700],
    ["Deleted item", 600],
  ]);
});

test("grocery totals import only the part above completed carts", () => {
  assert.equal(plan({ groceries: "1500" }, 1200).rows[0].amount, 300);
  assert.deepEqual(plan({ groceries: "1200" }, 1200).rows, []);
  assert.equal(plan({ groceries: "1200" }, 1200).skipped.length, 1);
});
