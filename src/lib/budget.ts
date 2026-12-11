import type { Database } from "@/lib/database.types";

export type IncomeSource = Database["public"]["Tables"]["budget_income_sources"]["Row"];
export type BudgetCategory = Database["public"]["Tables"]["budget_categories"]["Row"];
export type BudgetSubcategory = Database["public"]["Tables"]["budget_subcategories"]["Row"];
export type BudgetPlan = Database["public"]["Tables"]["budget_plans"]["Row"];
export type BudgetAllocation = Database["public"]["Tables"]["budget_allocations"]["Row"];
export type BudgetIncomeSnapshot = Database["public"]["Tables"]["budget_income_snapshots"]["Row"];
export type BudgetCardAllocation = Database["public"]["Tables"]["budget_card_allocations"]["Row"];
export type BudgetSubcategoryAllocation = Database["public"]["Tables"]["budget_subcategory_allocations"]["Row"];
export type CardPayment = Database["public"]["Tables"]["card_payments"]["Row"];
export type GroceryCart = Database["public"]["Tables"]["grocery_carts"]["Row"];
export type BudgetStatus = "Not budgeted" | "On track" | "Near limit" | "Overspent";
export type StartingAmountMode = "carry_forward" | "reset_monthly";

export const incomeFrequencies = [
  ["weekly", "Weekly"],
  ["biweekly", "Biweekly"],
  ["monthly", "Monthly"],
  ["quarterly", "Quarterly"],
  ["yearly", "Yearly"],
] as const;

export const incomeTypes = [
  ["salary", "Salary"],
  ["business", "Business"],
  ["freelance", "Freelance"],
  ["commission", "Commission"],
  ["allowance", "Allowance"],
  ["rental_income", "Rental income"],
  ["investment_income", "Investment income"],
  ["others", "Others"],
] as const;

export function monthlyIncomeAmount(amount: number, frequency: string) {
  const monthlyAmount = {
    weekly: amount * 52 / 12,
    biweekly: amount * 26 / 12,
    monthly: amount,
    quarterly: amount / 3,
    yearly: amount / 12,
  }[frequency as (typeof incomeFrequencies)[number][0]];
  return roundMoney(monthlyAmount ?? 0);
}

export function totalMonthlyIncome(sources: IncomeSource[], currency: string) {
  return roundMoney(
    sources.reduce(
      (total, source) => total + (
        source.active && source.currency === currency
          ? monthlyIncomeAmount(Number(source.amount), source.frequency)
          : 0
      ),
      0,
    ),
  );
}

export function monthlyIncomeTotals(sources: IncomeSource[]) {
  const amounts = new Map<string, number>();
  for (const source of sources) {
    if (source.active) {
      amounts.set(
        source.currency,
        roundMoney((amounts.get(source.currency) ?? 0) + monthlyIncomeAmount(Number(source.amount), source.frequency)),
      );
    }
  }
  return [...amounts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => ({ currency, amount }));
}

export function projectedPlanIncome({
  month,
  currency,
  mode,
  plans,
  incomeSources,
}: {
  month: string;
  currency: string;
  mode: StartingAmountMode;
  plans: BudgetPlan[];
  incomeSources: IncomeSource[];
}) {
  const recurringIncome = totalMonthlyIncome(incomeSources, currency);
  const previousPlans = plans
    .filter((plan) => plan.currency === currency && plan.plan_month.slice(0, 7) < month)
    .sort((left, right) => right.plan_month.localeCompare(left.plan_month));
  const carryForward = mode === "carry_forward"
    ? Number(previousPlans[0]?.unallocated_snapshot ?? 0)
    : 0;
  const startingAmount = roundMoney(incomeSources.reduce((total, source) => {
    if (
      !source.active ||
      !source.starting_amount_enabled ||
      source.currency !== currency ||
      source.starting_amount_month.slice(0, 7) > month
    ) return total;

    const alreadyIncluded = mode === "carry_forward" && plans.some((plan) =>
      plan.currency === currency &&
      plan.plan_month.slice(0, 7) >= source.starting_amount_month.slice(0, 7) &&
      plan.plan_month.slice(0, 7) < month,
    );
    return total + (alreadyIncluded ? 0 : Number(source.starting_amount));
  }, 0));

  return {
    recurringIncome,
    startingAmount,
    carryForward,
    available: roundMoney(recurringIncome + startingAmount + carryForward),
  };
}

export function roundMoney(amount: number) {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function budgetStatus(allocated: number, spent: number): BudgetStatus {
  if (allocated <= 0) return "Not budgeted";
  if (spent > allocated) return "Overspent";
  if (spent / allocated >= 0.8) return "Near limit";
  return "On track";
}

export function nonNegativeMoney(value: string | number) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? roundMoney(amount) : 0;
}

export function isValidAllocationInput(value: string) {
  if (value === "") return true;
  return /^(?:\d+|\d*\.\d{0,2})$/.test(value) && Number.isFinite(Number(value)) && Number(value) >= 0;
}

export function validateActualAllocationInput(value: string) {
  if (!value.trim()) return "Enter an actual allocation.";
  if (!/^(?:\d+|\d*\.\d{0,2})$/.test(value) || !Number.isFinite(Number(value)) || Number(value) < 0) {
    return "Enter a valid non-negative amount.";
  }
  return "";
}

export function cardActualAllocation(
  cardId: string,
  month: string,
  currency: string,
  payments: CardPayment[],
) {
  return roundMoney(payments
    .filter((payment) =>
      payment.card_id === cardId &&
      payment.currency === currency &&
      payment.paid_at.slice(0, 7) === month,
    )
    .reduce((total, payment) => total + (Number.isFinite(Number(payment.amount)) ? Number(payment.amount) : 0), 0));
}

export function categoryActualAllocation(
  subcategoryActuals: number[],
  fallbackActual = 0,
) {
  if (!subcategoryActuals.length) return roundMoney(Math.max(0, fallbackActual));
  return roundMoney(subcategoryActuals.reduce(
    (total, amount) => total + (Number.isFinite(amount) ? Math.max(0, amount) : 0),
    0,
  ));
}

export function categoryAllocationTotal(values: Record<string, string>) {
  return roundMoney(Object.values(values).reduce((total, value) => total + nonNegativeMoney(value), 0));
}

export function budgetSummary(availableIncome: number, allocationValues: Record<string, string>) {
  const allocated = categoryAllocationTotal(allocationValues);
  return {
    availableIncome: roundMoney(availableIncome),
    allocated,
    unallocatedIncome: roundMoney(availableIncome - allocated),
  };
}

export function categoryRemaining(allocated: number, actual: number) {
  return roundMoney(allocated - actual);
}

export function categoryAmounts({
  allocation,
  actualAllocation,
  subcategories,
  subcategoryActualAllocations,
  additionalChildAllocations = [],
  additionalChildActualAllocations = [],
}: {
  allocation: string | number;
  actualAllocation: string | number;
  subcategories: Pick<SubcategoryDraft, "id" | "allocation">[];
  subcategoryActualAllocations: Record<string, string>;
  additionalChildAllocations?: (string | number)[];
  additionalChildActualAllocations?: (string | number)[];
}) {
  const calculatedFromSubcategories =
    subcategories.length > 0 || additionalChildAllocations.length > 0;
  const allocated = calculatedFromSubcategories
    ? roundMoney(
        [...subcategories.map((subcategory) => subcategory.allocation), ...additionalChildAllocations]
          .reduce<number>((total, amount) => total + nonNegativeMoney(amount), 0),
      )
    : nonNegativeMoney(allocation);
  const actual = calculatedFromSubcategories
    ? roundMoney(
        [
          ...subcategories.map((subcategory) => subcategoryActualAllocations[subcategory.id] ?? "0"),
          ...additionalChildActualAllocations,
        ].reduce<number>((total, amount) => total + nonNegativeMoney(amount), 0),
      )
    : nonNegativeMoney(actualAllocation);
  return {
    allocation: allocated,
    actualAllocation: actual,
    remaining: categoryRemaining(allocated, actual),
    status: budgetStatus(allocated, actual),
    calculatedFromSubcategories,
  };
}

export function cardAllocationsExceedParent(
  parentAllocation: number,
  cardAllocations: Record<string, string>,
) {
  return categoryAllocationTotal(cardAllocations) > nonNegativeMoney(parentAllocation);
}

export function subcategoryAllocationsByCategory(
  values: Record<string, string>,
  categoryIdsBySubcategory: Record<string, string>,
) {
  return Object.entries(values).reduce<Record<string, number>>((totals, [subcategoryId, value]) => {
    const categoryId = categoryIdsBySubcategory[subcategoryId];
    if (categoryId) totals[categoryId] = roundMoney((totals[categoryId] ?? 0) + nonNegativeMoney(value));
    return totals;
  }, {});
}

export function subcategoryAllocationsExceedParents(
  parentAllocations: Record<string, string>,
  childAllocations: Record<string, string>,
  categoryIdsBySubcategory: Record<string, string>,
) {
  const totals = subcategoryAllocationsByCategory(childAllocations, categoryIdsBySubcategory);
  return Object.entries(totals).some(([categoryId, total]) =>
    total > nonNegativeMoney(parentAllocations[categoryId] ?? ""),
  );
}

export type SubcategoryDraft = {
  id: string;
  categoryId: string;
  name: string;
  allocation: string;
};

export function createUuid() {
  const bytes = new Uint8Array(16);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function subcategoryAssignment(parentAllocation: number, values: string[]) {
  const assignedAmount = roundMoney(
    values.reduce((total, value) => total + nonNegativeMoney(value), 0),
  );
  const safeParent = nonNegativeMoney(parentAllocation);
  return {
    assignedAmount,
    parentAllocation: safeParent,
    leftToAssign: roundMoney(safeParent - assignedAmount),
  };
}

export function validateSubcategoryDraft({
  name,
  allocation,
  rows,
  categoryId,
  excludeId,
}: {
  name: string;
  allocation: string;
  rows: SubcategoryDraft[];
  categoryId: string;
  excludeId?: string;
}) {
  const trimmedName = name.trim();
  if (!trimmedName) return "Enter a subcategory name.";
  if (rows.some((row) =>
    row.categoryId === categoryId &&
    row.id !== excludeId &&
    row.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase(),
  )) {
    return "A subcategory with this name already exists in this category.";
  }
  if (allocation === "" || !isValidAllocationInput(allocation)) {
    return "Enter a valid non-negative allocation.";
  }
  return "";
}

export function budgetDraftHasChanges({
  allocations,
  savedAllocations,
  cardAllocations,
  savedCardAllocations,
  notes,
  savedNotes,
  startingAmountMode,
  savedStartingAmountMode,
  subcategoryAllocations = {},
  savedSubcategoryAllocations = {},
  subcategories = [],
  savedSubcategories = [],
}: {
  allocations: Record<string, string>;
  savedAllocations: Record<string, string>;
  cardAllocations: Record<string, string>;
  savedCardAllocations: Record<string, string>;
  notes: string;
  savedNotes: string;
  startingAmountMode: StartingAmountMode;
  savedStartingAmountMode: StartingAmountMode;
  subcategoryAllocations?: Record<string, string>;
  savedSubcategoryAllocations?: Record<string, string>;
  subcategories?: SubcategoryDraft[];
  savedSubcategories?: SubcategoryDraft[];
}) {
  const equalAmounts = (draft: Record<string, string>, saved: Record<string, string>) => {
    const ids = new Set([...Object.keys(draft), ...Object.keys(saved)]);
    return [...ids].every((id) => nonNegativeMoney(draft[id] ?? "") === nonNegativeMoney(saved[id] ?? ""));
  };

  return (
    !equalAmounts(allocations, savedAllocations) ||
    !equalAmounts(cardAllocations, savedCardAllocations) ||
    !equalAmounts(subcategoryAllocations, savedSubcategoryAllocations) ||
    JSON.stringify(
      subcategories
        .map((row) => ({ ...row, name: row.name.trim(), allocation: nonNegativeMoney(row.allocation) }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    ) !== JSON.stringify(
      savedSubcategories
        .map((row) => ({ ...row, name: row.name.trim(), allocation: nonNegativeMoney(row.allocation) }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    ) ||
    notes !== savedNotes ||
    startingAmountMode !== savedStartingAmountMode
  );
}

export function calculateBudgetActuals({
  month,
  currency,
  plans,
  allocations,
  incomeSources,
  incomeSnapshots,
  cardAllocations,
  groceryCarts,
  cardPayments,
}: {
  month: string;
  currency: string;
  plans: BudgetPlan[];
  allocations: BudgetAllocation[];
  incomeSources: IncomeSource[];
  incomeSnapshots: BudgetIncomeSnapshot[];
  cardAllocations: BudgetCardAllocation[];
  groceryCarts: GroceryCart[];
  cardPayments: CardPayment[];
}) {
  const plan = plans.find((row) => row.plan_month.slice(0, 7) === month);
  const planCurrency = plan?.currency ?? currency;
  const planAllocations = allocations.filter((row) => row.plan_id === plan?.id);
  const planIncomeSnapshots = incomeSnapshots.filter((row) => row.plan_id === plan?.id);
  const planCardAllocations = cardAllocations.filter((row) => row.plan_id === plan?.id);
  const income = plan ? Number(plan.income_snapshot) : totalMonthlyIncome(incomeSources, planCurrency);
  const allocated = roundMoney(planAllocations.reduce((total, row) => total + Number(row.amount), 0));
  const groceryCartsInMonth = groceryCarts.filter(
    (cart) =>
      cart.status === "completed" &&
      cart.completed_at?.slice(0, 7) === month,
  );
  const paymentsInMonth = cardPayments.filter((payment) => payment.paid_at.slice(0, 7) === month);
  const grocerySpend = roundMoney(
    groceryCartsInMonth
      .filter((cart) => cart.currency === planCurrency)
      .reduce((total, cart) => total + Number(cart.total), 0),
  );
  const cardSpend = roundMoney(
    paymentsInMonth
      .filter((payment) => payment.currency === planCurrency)
      .reduce((total, payment) => total + Number(payment.amount), 0),
  );
  const spent = roundMoney(grocerySpend + cardSpend);
  const foreignSpending = new Map<string, number>();
  const foreignGrocerySpending = new Map<string, number>();
  const foreignCardSpending = new Map<string, number>();
  for (const cart of groceryCartsInMonth) {
    if (cart.currency !== planCurrency) {
      const next = roundMoney((foreignGrocerySpending.get(cart.currency) ?? 0) + Number(cart.total));
      foreignGrocerySpending.set(cart.currency, next);
      foreignSpending.set(cart.currency, roundMoney((foreignSpending.get(cart.currency) ?? 0) + Number(cart.total)));
    }
  }
  for (const payment of paymentsInMonth) {
    if (payment.currency !== planCurrency) {
      const next = roundMoney((foreignCardSpending.get(payment.currency) ?? 0) + Number(payment.amount));
      foreignCardSpending.set(payment.currency, next);
      foreignSpending.set(payment.currency, roundMoney((foreignSpending.get(payment.currency) ?? 0) + Number(payment.amount)));
    }
  }

  const categories = planAllocations.map((allocation) => {
    const actual =
      allocation.category_key === "groceries"
        ? grocerySpend
        : allocation.category_key === "credit_cards"
          ? cardSpend
          : 0;
    return {
      ...allocation,
      actual,
      remaining: roundMoney(Number(allocation.amount) - actual),
      utilization: allocation.amount > 0 ? actual / Number(allocation.amount) * 100 : actual > 0 ? 100 : 0,
      status: budgetStatus(Number(allocation.amount), actual),
    };
  });
  const allocatedForCards = categories.find((category) => category.category_key === "credit_cards")?.amount ?? 0;
  const cardSubAllocations = planCardAllocations.map((allocation) => {
    const actual = roundMoney(
      paymentsInMonth
        .filter((payment) => payment.currency === planCurrency && payment.card_id === allocation.card_id)
        .reduce((total, payment) => total + Number(payment.amount), 0),
    );
    return {
      ...allocation,
      actual,
      remaining: roundMoney(Number(allocation.amount) - actual),
      utilization: allocation.amount > 0 ? actual / Number(allocation.amount) * 100 : actual > 0 ? 100 : 0,
      status: budgetStatus(Number(allocation.amount), actual),
    };
  });
  const snapshotIncomes = plan
    ? planIncomeSnapshots.map((source) => ({
        name: source.source_name,
        monthlyAmount: Number(source.monthly_amount),
        currency: source.currency,
      }))
    : incomeSources
        .filter((source) => source.active && source.currency === planCurrency)
        .map((source) => ({
          name: source.name,
          monthlyAmount: monthlyIncomeAmount(Number(source.amount), source.frequency),
          currency: source.currency,
        }));
  const topIncome = [...snapshotIncomes].sort((left, right) => right.monthlyAmount - left.monthlyAmount)[0];
  const topCategory = [...categories].sort((left, right) => Number(right.amount) - Number(left.amount))[0];

  return {
    plan,
    currency: planCurrency,
    income,
    allocated,
    spent,
    grocerySpend,
    cardSpend,
    remaining: roundMoney(income - spent),
    unallocated: roundMoney(income - allocated),
    utilization: allocated > 0 ? spent / allocated * 100 : spent > 0 ? 100 : 0,
    categories,
    cardSubAllocations,
    allocatedForCards: Number(allocatedForCards),
    foreignSpending: [...foreignSpending.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([foreignCurrency, amount]) => ({ currency: foreignCurrency, amount })),
    foreignGrocerySpending: [...foreignGrocerySpending.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([foreignCurrency, amount]) => ({ currency: foreignCurrency, amount })),
    foreignCardSpending: [...foreignCardSpending.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([foreignCurrency, amount]) => ({ currency: foreignCurrency, amount })),
    topIncome,
    topCategory,
  };
}

export function groceryPurchasePreview(allocated: number, spent: number, cartTotal: number) {
  const after = roundMoney(spent + cartTotal);
  return {
    current: roundMoney(spent),
    after,
    remaining: roundMoney(allocated - after),
    utilization: allocated > 0 ? after / allocated * 100 : after > 0 ? 100 : 0,
    overBy: roundMoney(Math.max(0, after - allocated)),
  };
}
