import type { Database } from "@/lib/database.types";
import type { Loan, LoanInstallment } from "@/lib/loans";
import { cutoffForPaymentDay } from "./loans.ts";

function loanActualForCategoryMonth(
  categoryId: string,
  month: string,
  loans: Loan[],
  installments: LoanInstallment[],
) {
  const linkedIds = new Set(loans
    .filter((loan) =>
      loan.auto_sync_budget &&
      loan.linked_budget_category_id === categoryId,
    )
    .map((loan) => loan.id));
  return roundMoney(installments
    .filter((installment) =>
      linkedIds.has(installment.loan_id) &&
      installment.status === "PAID" &&
      (installment.paid_date ?? installment.due_date).slice(0, 7) === month,
    )
    .reduce((total, installment) => total + Number(installment.payment_amount), 0));
}

export type IncomeSource = Database["public"]["Tables"]["budget_income_sources"]["Row"];
export type OneTimeIncome = Database["public"]["Tables"]["budget_one_time_income"]["Row"];
export type BudgetCategory = Database["public"]["Tables"]["budget_categories"]["Row"];
export type BudgetSubcategory = Database["public"]["Tables"]["budget_subcategories"]["Row"];
export type BudgetPlan = Database["public"]["Tables"]["budget_plans"]["Row"];
export type BudgetAllocation = Database["public"]["Tables"]["budget_allocations"]["Row"];
export type BudgetIncomeSnapshot = Database["public"]["Tables"]["budget_income_snapshots"]["Row"];
export type BudgetCardAllocation = Database["public"]["Tables"]["budget_card_allocations"]["Row"];
export type BudgetSubcategoryAllocation = Database["public"]["Tables"]["budget_subcategory_allocations"]["Row"];
export type BudgetExpense = Database["public"]["Tables"]["budget_expenses"]["Row"];
export type CardPayment = Database["public"]["Tables"]["card_payments"]["Row"];
export type GroceryCart = Database["public"]["Tables"]["grocery_carts"]["Row"];
export type BudgetStatus = "Not budgeted" | "On track" | "Near limit" | "Limit reached" | "Over limit";
export type CutoffView = "all" | "cutoff_1" | "cutoff_2";
export type AllocationSplitMode = "FULL_1ST" | "FULL_2ND" | "SPLIT_50_50" | "CUSTOM";
export type AllocationSplit = {
  splitMode: AllocationSplitMode;
  cutoff1Amount: string;
  cutoff2Amount: string;
};
export type PaydayCutoff = {
  key: "cutoff_1" | "cutoff_2";
  label: string;
  startDay: number;
  endDay: number;
  incomeSourceIds: string[];
};
export const defaultNearLimitPercentage = 20;
export type StartingAmountMode = "carry_forward" | "reset_monthly";
export type BudgetFrequency = "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
export type BudgetSetupIncome = {
  id: string;
  name: string;
  amount: string;
};
export type BudgetPeriodRange = {
  startDate: string;
  endDate: string;
  frequency: BudgetFrequency;
};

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

/** Money received once in `month` (YYYY-MM), such as a side job. It never repeats in another month. */
export function oneTimeIncomeTotal(entries: OneTimeIncome[], month: string, currency: string) {
  return roundMoney(entries
    .filter((entry) => entry.currency === currency && entry.received_on.slice(0, 7) === month)
    .reduce((total, entry) => total + Number(entry.amount), 0));
}

export function validateOneTimeIncome(
  draft: { name: string; amount: string; receivedOn: string },
  today: string,
) {
  if (!draft.name.trim()) return "Enter a name for this income.";
  const amount = Number(draft.amount);
  if (!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(draft.amount.trim()) || amount <= 0) {
    return "Enter an amount greater than zero, with up to two decimals.";
  }
  if (amount >= 1e12) return "Enter a smaller amount.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.receivedOn) || draft.receivedOn < "2000-01-01") return "Choose a valid date.";
  if (draft.receivedOn > today) return "The date cannot be in the future. Add this income once you receive it.";
  return "";
}

/** What is left of a source's monthly income after the loan payments made from it that month. */
export function incomeSourceMonth(source: IncomeSource, installments: LoanInstallment[], month: string) {
  const monthlyAmount = monthlyIncomeAmount(Number(source.amount), source.frequency);
  const loanPayments = roundMoney(installments
    .filter((row) =>
      row.paid_income_source_id === source.id &&
      row.status === "PAID" &&
      (row.paid_date ?? row.due_date).slice(0, 7) === month,
    )
    .reduce((total, row) => total + Number(row.payment_amount), 0));
  return { monthlyAmount, loanPayments, remaining: roundMoney(monthlyAmount - loanPayments) };
}

export function startingAmountTotals(sources: IncomeSource[]) {
  const amounts = new Map<string, number>();
  for (const source of sources) {
    if (source.active && source.starting_amount_enabled) {
      amounts.set(source.currency, roundMoney((amounts.get(source.currency) ?? 0) + Number(source.starting_amount)));
    }
  }
  return [...amounts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => ({ currency, amount }));
}

/** Recurring income saved with each budget plus that month's one-time income, oldest first, without starting or carried-forward amounts. */
export function savedIncomeHistory(plans: BudgetPlan[], currency: string, oneTimeIncome: OneTimeIncome[] = [], limit = 6) {
  return plans
    .filter((plan) => plan.currency === currency)
    .sort((left, right) => left.plan_month.localeCompare(right.plan_month))
    .slice(-limit)
    .map((plan) => {
      const month = plan.plan_month.slice(0, 7);
      return {
        month,
        amount: roundMoney(Number(plan.recurring_income_snapshot) + oneTimeIncomeTotal(oneTimeIncome, month, currency)),
      };
    });
}

export function projectedPlanIncome({
  month,
  currency,
  mode,
  plans,
  incomeSources,
  oneTimeIncome: oneTimeEntries = [],
}: {
  month: string;
  currency: string;
  mode: StartingAmountMode;
  plans: BudgetPlan[];
  incomeSources: IncomeSource[];
  oneTimeIncome?: OneTimeIncome[];
}) {
  const oneTimeIncome = oneTimeIncomeTotal(oneTimeEntries, month, currency);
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
    oneTimeIncome,
    available: roundMoney(recurringIncome + startingAmount + carryForward + oneTimeIncome),
  };
}

export function roundMoney(amount: number) {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function defaultPaydayCutoffs(): PaydayCutoff[] {
  return [
    { key: "cutoff_1", label: "1st Cutoff", startDay: 1, endDay: 15, incomeSourceIds: [] },
    { key: "cutoff_2", label: "2nd Cutoff", startDay: 16, endDay: 31, incomeSourceIds: [] },
  ];
}

export function normalizePaydayCutoffs(value: unknown): PaydayCutoff[] {
  if (!Array.isArray(value)) return defaultPaydayCutoffs();
  const defaults = defaultPaydayCutoffs();
  return defaults.map((fallback) => {
    const saved = value.find((entry) =>
      entry && typeof entry === "object" && (entry as PaydayCutoff).key === fallback.key,
    ) as Partial<PaydayCutoff> | undefined;
    const startDay = Math.min(31, Math.max(1, Number(saved?.startDay) || fallback.startDay));
    const endDay = Math.min(31, Math.max(startDay, Number(saved?.endDay) || fallback.endDay));
    return {
      ...fallback,
      label: typeof saved?.label === "string" && saved.label.trim() ? saved.label.trim().slice(0, 40) : fallback.label,
      startDay,
      endDay,
      incomeSourceIds: Array.isArray(saved?.incomeSourceIds)
        ? saved.incomeSourceIds.filter((id): id is string => typeof id === "string")
        : [],
    };
  });
}

export function allocationSplitFor(
  total: string | number,
  mode: AllocationSplitMode = "FULL_1ST",
): AllocationSplit {
  const amount = nonNegativeMoney(total);
  if (mode === "FULL_2ND") {
    return { splitMode: mode, cutoff1Amount: "0.00", cutoff2Amount: amount.toFixed(2) };
  }
  if (mode === "SPLIT_50_50") {
    const first = roundMoney(amount / 2);
    return {
      splitMode: mode,
      cutoff1Amount: first.toFixed(2),
      cutoff2Amount: roundMoney(amount - first).toFixed(2),
    };
  }
  return { splitMode: mode, cutoff1Amount: amount.toFixed(2), cutoff2Amount: "0.00" };
}

export function normalizeCustomAllocationSplit(
  total: string | number,
  cutoff1: string | number,
): AllocationSplit {
  const amount = nonNegativeMoney(total);
  const requestedFirst = Number(cutoff1);
  const first = Number.isFinite(requestedFirst)
    ? roundMoney(Math.min(amount, Math.max(0, requestedFirst)))
    : amount;
  return {
    splitMode: "CUSTOM",
    cutoff1Amount: first.toFixed(2),
    cutoff2Amount: roundMoney(amount - first).toFixed(2),
  };
}

export function allocationSplitFromSaved(
  total: string | number,
  mode: unknown,
  cutoff1: unknown,
  cutoff2: unknown,
): AllocationSplit {
  const amount = nonNegativeMoney(total);
  const validMode: AllocationSplitMode =
    mode === "FULL_1ST" || mode === "FULL_2ND" || mode === "SPLIT_50_50" || mode === "CUSTOM"
      ? mode
      : "FULL_1ST";
  if (validMode !== "CUSTOM") return allocationSplitFor(amount, validMode);
  const first = nonNegativeMoney(Number(cutoff1));
  const second = nonNegativeMoney(Number(cutoff2));
  if (roundMoney(first + second) !== amount) return allocationSplitFor(amount, "FULL_1ST");
  return {
    splitMode: validMode,
    cutoff1Amount: first.toFixed(2),
    cutoff2Amount: second.toFixed(2),
  };
}

export function cutoffAllocationTotals(
  splits: Record<string, AllocationSplit>,
  allowedIds?: string[],
) {
  const ids = allowedIds ?? Object.keys(splits);
  return ids.reduce(
    (totals, id) => {
      const split = splits[id];
      totals.cutoff1 = roundMoney(totals.cutoff1 + nonNegativeMoney(split?.cutoff1Amount ?? 0));
      totals.cutoff2 = roundMoney(totals.cutoff2 + nonNegativeMoney(split?.cutoff2Amount ?? 0));
      return totals;
    },
    { cutoff1: 0, cutoff2: 0 },
  );
}

export function cutoffIncomeTotals(
  income: number,
  sources: IncomeSource[],
  cutoffs: PaydayCutoff[],
  /** One-time income already counted in `income`; each entry goes to the cutoff covering its date. */
  oneTimeIncome: OneTimeIncome[] = [],
) {
  const oneTimeTotals = { cutoff_1: 0, cutoff_2: 0 };
  for (const entry of oneTimeIncome) {
    const key = cutoffForPaymentDay(Number(entry.received_on.slice(8, 10)), cutoffs);
    oneTimeTotals[key] = roundMoney(oneTimeTotals[key] + Number(entry.amount));
  }
  const assigned = new Set(cutoffs.flatMap((cutoff) => cutoff.incomeSourceIds));
  const sourceTotals = new Map(
    cutoffs.map((cutoff) => [
      cutoff.key,
      roundMoney(sources
        .filter((source) =>
          source.active &&
          cutoff.incomeSourceIds.includes(source.id),
        )
        .reduce((total, source) => total + monthlyIncomeAmount(Number(source.amount), source.frequency), 0)),
    ]),
  );
  const unassigned = roundMoney(sources
    .filter((source) => source.active && !assigned.has(source.id))
    .reduce((total, source) => total + monthlyIncomeAmount(Number(source.amount), source.frequency), 0));
  const knownIncome = roundMoney(
    sources.filter((source) => source.active).reduce(
      (total, source) => total + monthlyIncomeAmount(Number(source.amount), source.frequency),
      0,
    ),
  );
  const carriedOrOtherIncome = roundMoney(income - knownIncome - oneTimeTotals.cutoff_1 - oneTimeTotals.cutoff_2);
  const first = roundMoney((sourceTotals.get("cutoff_1") ?? 0) + unassigned / 2 + carriedOrOtherIncome / 2 + oneTimeTotals.cutoff_1);
  return {
    cutoff1: first,
    cutoff2: roundMoney(income - first),
  };
}

function dateFromIso(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function lastDayOfMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}

export function budgetPeriodDefaults(month: string): BudgetPeriodRange {
  const startDate = dateFromIso(`${month}-01`);
  const safeStart = startDate ?? dateFromIso(isoDate(new Date()));
  const start = safeStart ?? new Date(Date.UTC(2026, 0, 1));
  return {
    startDate: isoDate(start),
    endDate: isoDate(lastDayOfMonth(start)),
    frequency: "monthly",
  };
}

export function nextBudgetPeriod(
  endDate: string,
  frequency: BudgetFrequency = "monthly",
): BudgetPeriodRange {
  const previousEnd = dateFromIso(endDate);
  if (!previousEnd) return budgetPeriodDefaults(isoDate(new Date()).slice(0, 7));
  const start = new Date(previousEnd);
  start.setUTCDate(start.getUTCDate() + 1);
  const end = new Date(start);
  if (frequency === "weekly") end.setUTCDate(end.getUTCDate() + 6);
  else if (frequency === "biweekly") end.setUTCDate(end.getUTCDate() + 13);
  else if (frequency === "monthly") {
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
  } else if (frequency === "quarterly") {
    end.setUTCMonth(end.getUTCMonth() + 3, 0);
  } else {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    end.setUTCDate(end.getUTCDate() - 1);
  }
  return { startDate: isoDate(start), endDate: isoDate(end), frequency };
}

export function validateBudgetPeriod(
  range: BudgetPeriodRange,
  existing: Pick<BudgetPlan, "plan_month" | "period_start_date" | "period_end_date" | "closed_at" | "id">[],
  excludePlanId = "",
) {
  if (!range.startDate) return "Choose a start date.";
  if (!range.endDate) return "Choose an end date.";
  const start = dateFromIso(range.startDate);
  const end = dateFromIso(range.endDate);
  if (!start || !end) return "Enter valid period dates.";
  if (end <= start) return "End date must be after start date.";
  const overlaps = existing.some((plan) => {
    if (plan.id === excludePlanId || plan.closed_at) return false;
    const existingStart = dateFromIso(plan.period_start_date ?? plan.plan_month);
    const existingEnd = dateFromIso(
      plan.period_end_date ??
      isoDate(lastDayOfMonth(dateFromIso(plan.plan_month) ?? start)),
    );
    return existingStart !== null &&
      existingEnd !== null &&
      start <= existingEnd &&
      end >= existingStart;
  });
  return overlaps ? "This date range overlaps an existing active budget." : "";
}

export function setupIncomeTotal(entries: BudgetSetupIncome[]) {
  return roundMoney(entries.reduce((total, entry) => {
    if (!entry.name.trim() || !isValidAllocationInput(entry.amount) || entry.amount === "") return total;
    return total + nonNegativeMoney(entry.amount);
  }, 0));
}

export function setupIncomeIsValid(entries: BudgetSetupIncome[], allowZero = true) {
  if (entries.length === 0) return allowZero;
  return entries.every((entry) =>
    Boolean(entry.name.trim()) &&
    entry.amount !== "" &&
    isValidAllocationInput(entry.amount),
  );
}

export function validateNearLimitPercentage(value: string) {
  if (!value.trim()) return "Enter a Near Limit percentage.";
  const percentage = Number(value);
  if (Number.isFinite(percentage) && (percentage < 0 || percentage > 100)) {
    return "Near Limit percentage must be between 0 and 100.";
  }
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(value)) return "Enter a percentage with up to two decimal places.";
  if (!Number.isFinite(percentage)) {
    return "Near Limit percentage must be between 0 and 100.";
  }
  return "";
}

export function normalizeNearLimitPercentage(value: unknown) {
  if (value === null || value === undefined || value === "") return defaultNearLimitPercentage;
  const percentage = typeof value === "number" ? value : Number(value);
  return Number.isFinite(percentage) && percentage >= 0 && percentage <= 100
    ? roundMoney(percentage)
    : defaultNearLimitPercentage;
}

export function budgetStatus(
  allocated: number,
  spent: number,
  nearLimitPercentage = defaultNearLimitPercentage,
): BudgetStatus {
  const safeAllocated = roundMoney(allocated);
  const safeSpent = roundMoney(spent);
  if (safeAllocated <= 0) return "Not budgeted";
  const remaining = roundMoney(safeAllocated - safeSpent);
  if (remaining < 0) return "Over limit";
  if (remaining === 0) return "Limit reached";
  const remainingPercentage = remaining / safeAllocated * 100;
  if (remainingPercentage <= normalizeNearLimitPercentage(nearLimitPercentage)) return "Near limit";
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
  if (!value.trim()) return "Enter an actual spent amount.";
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
  nearLimitPercentage = defaultNearLimitPercentage,
}: {
  allocation: string | number;
  actualAllocation: string | number;
  subcategories: Pick<SubcategoryDraft, "id" | "allocation">[];
  subcategoryActualAllocations: Record<string, string>;
  additionalChildAllocations?: (string | number)[];
  additionalChildActualAllocations?: (string | number)[];
  nearLimitPercentage?: number;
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
    status: budgetStatus(allocated, actual, nearLimitPercentage),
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

/**
 * One month's logged expenses in the plan currency. `direct` holds amounts with no current
 * subcategory, and `uncategorized` holds amounts whose category no longer exists.
 */
export function expenseTotals({
  expenses,
  month,
  currency,
  categoryIds,
  subcategoryIds,
}: {
  expenses: BudgetExpense[];
  month: string;
  currency: string;
  categoryIds: Iterable<string>;
  subcategoryIds: Iterable<string>;
}) {
  const categories = new Set(categoryIds);
  const subcategories = new Set(subcategoryIds);
  const direct: Record<string, number> = {};
  const bySubcategory: Record<string, number> = {};
  let uncategorized = 0;
  for (const expense of expenses) {
    if (expense.currency !== currency || expense.spent_at.slice(0, 7) !== month) continue;
    const amount = Number(expense.amount);
    if (!expense.category_id || !categories.has(expense.category_id)) {
      uncategorized = roundMoney(uncategorized + amount);
    } else if (expense.subcategory_id && subcategories.has(expense.subcategory_id)) {
      bySubcategory[expense.subcategory_id] = roundMoney((bySubcategory[expense.subcategory_id] ?? 0) + amount);
    } else {
      direct[expense.category_id] = roundMoney((direct[expense.category_id] ?? 0) + amount);
    }
  }
  return { direct, bySubcategory, uncategorized };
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
  loans = [],
  loanInstallments = [],
  expenses = [],
  oneTimeIncome = [],
  nearLimitPercentage = defaultNearLimitPercentage,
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
  loans?: Loan[];
  loanInstallments?: LoanInstallment[];
  expenses?: BudgetExpense[];
  oneTimeIncome?: OneTimeIncome[];
  nearLimitPercentage?: number;
}) {
  const plan = plans.find((row) => row.plan_month.slice(0, 7) === month);
  const planCurrency = plan?.currency ?? currency;
  const planAllocations = allocations.filter((row) => row.plan_id === plan?.id);
  const planIncomeSnapshots = incomeSnapshots.filter((row) => row.plan_id === plan?.id);
  const planCardAllocations = cardAllocations.filter((row) => row.plan_id === plan?.id);
  const income = plan
    ? Number(plan.income_snapshot)
    : roundMoney(totalMonthlyIncome(incomeSources, planCurrency) + oneTimeIncomeTotal(oneTimeIncome, month, planCurrency));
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
  const budgetSyncedLoanIds = new Set(loans
    .filter((loan) => loan.auto_sync_budget && loan.linked_budget_category_id)
    .map((loan) => loan.id));
  const loanSpend = roundMoney(loanInstallments
    .filter((installment) =>
      budgetSyncedLoanIds.has(installment.loan_id) &&
      installment.status === "PAID" &&
      (installment.paid_date ?? installment.due_date).slice(0, 7) === month,
    )
    .reduce((total, installment) => total + Number(installment.payment_amount), 0));
  const expensesInMonth = expenses.filter((expense) => expense.spent_at.slice(0, 7) === month);
  const expenseSpendByCategory = new Map<string, number>();
  let expenseSpend = 0;
  for (const expense of expensesInMonth) {
    if (expense.currency !== planCurrency) continue;
    expenseSpend = roundMoney(expenseSpend + Number(expense.amount));
    if (expense.category_id) {
      expenseSpendByCategory.set(
        expense.category_id,
        roundMoney((expenseSpendByCategory.get(expense.category_id) ?? 0) + Number(expense.amount)),
      );
    }
  }
  const spent = roundMoney(grocerySpend + cardSpend + loanSpend + expenseSpend);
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
  for (const expense of expensesInMonth) {
    if (expense.currency !== planCurrency) {
      foreignSpending.set(expense.currency, roundMoney((foreignSpending.get(expense.currency) ?? 0) + Number(expense.amount)));
    }
  }

  const categories = planAllocations.map((allocation) => {
    const automatic =
      allocation.category_key === "groceries"
        ? grocerySpend
        : allocation.category_key === "credit_cards"
          ? cardSpend
          : loanActualForCategoryMonth(
              allocation.category_id,
              month,
              loans,
              loanInstallments,
            );
    const actual = roundMoney(automatic + (expenseSpendByCategory.get(allocation.category_id) ?? 0));
    return {
      ...allocation,
      actual,
      remaining: roundMoney(Number(allocation.amount) - actual),
      utilization: allocation.amount > 0 ? actual / Number(allocation.amount) * 100 : actual > 0 ? 100 : 0,
      status: budgetStatus(Number(allocation.amount), actual, nearLimitPercentage),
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
      status: budgetStatus(Number(allocation.amount), actual, nearLimitPercentage),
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
    loanSpend,
    expenseSpend,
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
