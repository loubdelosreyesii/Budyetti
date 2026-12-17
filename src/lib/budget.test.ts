import assert from "node:assert/strict";
import test from "node:test";
import type { LoanInstallment } from "./loans.ts";
import {
  budgetDraftHasChanges,
  budgetStatus,
  budgetSummary,
  calculateBudgetActuals,
  cardAllocationsExceedParent,
  cardActualAllocation,
  categoryAmounts,
  categoryActualAllocation,
  categoryAllocationTotal,
  categoryRemaining,
  createUuid,
  groceryPurchasePreview,
  isValidAllocationInput,
  subcategoryAllocationsByCategory,
  subcategoryAssignment,
  subcategoryAllocationsExceedParents,
  validateSubcategoryDraft,
  monthlyIncomeAmount,
  monthlyIncomeTotals,
  projectedPlanIncome,
  totalMonthlyIncome,
  validateActualAllocationInput,
  validateNearLimitPercentage,
  expenseTotals,
  normalizeNearLimitPercentage,
  defaultNearLimitPercentage,
  budgetPeriodDefaults,
  nextBudgetPeriod,
  setupIncomeIsValid,
  setupIncomeTotal,
  validateBudgetPeriod,
  allocationSplitFor,
  allocationSplitFromSaved,
  cutoffAllocationTotals,
  cutoffIncomeTotals,
  defaultPaydayCutoffs,
  normalizeCustomAllocationSplit,
  type BudgetAllocation,
  type BudgetExpense,
  type BudgetPlan,
  type CardPayment,
  type GroceryCart,
  incomeSourceMonth,
  oneTimeIncomeTotal,
  validateOneTimeIncome,
  savedIncomeHistory,
  startingAmountTotals,
  type IncomeSource,
  type OneTimeIncome,
  type SubcategoryDraft,
  roundMoney,
} from "./budget.ts";

test("monthly income normalizes each supported frequency", () => {
  assert.equal(monthlyIncomeAmount(1000, "weekly"), 4333.33);
  assert.equal(monthlyIncomeAmount(1000, "biweekly"), 2166.67);
  assert.equal(monthlyIncomeAmount(1000, "quarterly"), 333.33);
  assert.equal(monthlyIncomeAmount(12000, "yearly"), 1000);
  assert.equal(monthlyIncomeAmount(1000, "unknown"), 0);
});

test("monthly income totals remain separated by saved currency", () => {
  const sources: IncomeSource[] = [
    { id: "i1", user_id: "user", name: "Salary", income_type: "salary", amount: 80000, currency: "PHP", frequency: "monthly", starting_amount_enabled: false, starting_amount: 0, starting_amount_month: "2026-06-01", notes: "", active: true, created_at: "", updated_at: "" },
    { id: "i2", user_id: "user", name: "Consulting", income_type: "freelance", amount: 500, currency: "USD", frequency: "monthly", starting_amount_enabled: false, starting_amount: 0, starting_amount_month: "2026-06-01", notes: "", active: true, created_at: "", updated_at: "" },
    { id: "i3", user_id: "user", name: "Inactive", income_type: "salary", amount: 10000, currency: "PHP", frequency: "monthly", starting_amount_enabled: false, starting_amount: 0, starting_amount_month: "2026-06-01", notes: "", active: false, created_at: "", updated_at: "" },
  ];

  assert.equal(totalMonthlyIncome(sources, "PHP"), 80000);
  assert.deepEqual(monthlyIncomeTotals(sources), [
    { currency: "PHP", amount: 80000 },
    { currency: "USD", amount: 500 },
  ]);
});

test("an income source loses only the loan payments made from it that month", () => {
  const source = { id: "salary", amount: 60000, frequency: "monthly" } as IncomeSource;
  const payment = (values: Partial<LoanInstallment>) => ({
    paid_income_source_id: "salary", status: "PAID", payment_amount: 14583,
    paid_date: "2026-12-15", due_date: "2026-11-12", ...values,
  }) as LoanInstallment;
  const installments = [
    payment({}),
    payment({ payment_amount: 1000.5, paid_date: null, due_date: "2026-12-01" }),
    payment({ paid_date: "2026-11-30" }),
    payment({ paid_income_source_id: "freelance" }),
    payment({ paid_income_source_id: null }),
    payment({ status: "SCHEDULED" }),
  ];
  assert.deepEqual(incomeSourceMonth(source, installments, "2026-12"), { monthlyAmount: 60000, loanPayments: 15583.5, remaining: 44416.5 });
  assert.deepEqual(incomeSourceMonth(source, installments, "2027-01"), { monthlyAmount: 60000, loanPayments: 0, remaining: 60000 });
  assert.equal(incomeSourceMonth({ ...source, amount: 120000, frequency: "yearly" }, installments, "2026-12").remaining, -5583.5);
});

test("starting amount totals use enabled amounts from active sources per currency", () => {
  const source = (values: Partial<IncomeSource>) => ({ active: true, starting_amount_enabled: true, currency: "PHP", starting_amount: 0, ...values }) as IncomeSource;
  assert.deepEqual(startingAmountTotals([
    source({ starting_amount: 5000 }),
    source({ starting_amount: 250.5 }),
    source({ starting_amount: 100, currency: "USD" }),
    source({ starting_amount: 900, active: false }),
    source({ starting_amount: 900, starting_amount_enabled: false }),
  ]), [{ currency: "PHP", amount: 5250.5 }, { currency: "USD", amount: 100 }]);
});

test("income history keeps the latest six budgets of one currency in month order", () => {
  const plan = (month: number, currency = "PHP") => ({
    plan_month: `2026-0${month}-01`,
    currency,
    recurring_income_snapshot: month * 1000,
    income_snapshot: 999999,
  }) as BudgetPlan;
  const plans = [plan(8), plan(3), plan(1), plan(2), plan(5), plan(4), plan(7), plan(6), plan(9, "USD")];
  assert.deepEqual(savedIncomeHistory(plans, "PHP"), [3, 4, 5, 6, 7, 8].map((month) => ({ month: `2026-0${month}`, amount: month * 1000 })));
  assert.equal(plans[0].plan_month, "2026-08-01");
  assert.deepEqual(savedIncomeHistory([], "PHP"), []);
});

test("projected plan income adds starting amounts once or resets them monthly", () => {
  const sources: IncomeSource[] = [{
    id: "i1",
    user_id: "user",
    name: "Salary",
    income_type: "salary",
    amount: 80000,
    currency: "PHP",
    frequency: "monthly",
    starting_amount_enabled: true,
    starting_amount: 5000,
    starting_amount_month: "2026-06-01",
    notes: "",
    active: true,
    created_at: "",
    updated_at: "",
  }];
  const plans: BudgetPlan[] = [{
    id: "june",
    user_id: "user",
    plan_month: "2026-06-01",
    currency: "PHP",
    income_snapshot: 85000,
    recurring_income_snapshot: 80000,
    starting_amount_snapshot: 5000,
    carry_forward_snapshot: 0,
    one_time_income_snapshot: 0,
    unallocated_snapshot: 12000,
    starting_amount_mode: "carry_forward",
    period_start_date: "2026-06-01",
    period_end_date: "2026-06-30",
    frequency: "monthly",
    income_source_mode: "existing",
    payday_cutoffs: defaultPaydayCutoffs(),
    closed_at: null,
    notes: "",
    created_at: "",
    updated_at: "",
  }];

  assert.deepEqual(projectedPlanIncome({
    month: "2026-06",
    currency: "PHP",
    mode: "carry_forward",
    plans: [],
    incomeSources: sources,
  }), {
    recurringIncome: 80000,
    startingAmount: 5000,
    carryForward: 0,
    oneTimeIncome: 0,
    available: 85000,
  });
  assert.deepEqual(projectedPlanIncome({
    month: "2026-07",
    currency: "PHP",
    mode: "carry_forward",
    plans,
    incomeSources: sources,
  }), {
    recurringIncome: 80000,
    startingAmount: 0,
    carryForward: 12000,
    oneTimeIncome: 0,
    available: 92000,
  });
  assert.deepEqual(projectedPlanIncome({
    month: "2026-07",
    currency: "PHP",
    mode: "reset_monthly",
    plans,
    incomeSources: sources,
  }), {
    recurringIncome: 80000,
    startingAmount: 5000,
    carryForward: 0,
    oneTimeIncome: 0,
    available: 85000,
  });
  assert.deepEqual(projectedPlanIncome({
    month: "2026-07",
    currency: "PHP",
    mode: "carry_forward",
    plans,
    incomeSources: sources.map((source) => ({ ...source, starting_amount_month: "2026-07-01" })),
  }), {
    recurringIncome: 80000,
    startingAmount: 5000,
    carryForward: 12000,
    oneTimeIncome: 0,
    available: 97000,
  });
});

test("budget actuals include completed same-currency groceries and manual card payments only", () => {
  const plans = [{
    id: "plan",
    user_id: "user",
    plan_month: "2026-06-01",
    currency: "PHP",
    income_snapshot: 10000,
    recurring_income_snapshot: 10000,
    starting_amount_snapshot: 0,
    carry_forward_snapshot: 0,
    one_time_income_snapshot: 0,
    unallocated_snapshot: 5000,
    starting_amount_mode: "carry_forward",
    period_start_date: "2026-06-01",
    period_end_date: "2026-06-30",
    frequency: "monthly",
    income_source_mode: "existing",
    payday_cutoffs: defaultPaydayCutoffs(),
    closed_at: null,
    notes: "",
    created_at: "",
    updated_at: "",
  }] satisfies BudgetPlan[];
  const carts: GroceryCart[] = [
    { id: "g1", user_id: "user", name: "June", frequency: "monthly", start_date: "2026-06-01", end_date: "2026-06-30", status: "completed", completed_at: "2026-06-03T10:00:00Z", currency: "PHP", total: 1200, created_at: "", updated_at: "" },
    { id: "g2", user_id: "user", name: "Later", frequency: "monthly", start_date: "2026-06-01", end_date: "2026-06-30", status: "in_progress", completed_at: null, currency: "PHP", total: 5000, created_at: "", updated_at: "" },
    { id: "g3", user_id: "user", name: "Foreign", frequency: "monthly", start_date: "2026-06-01", end_date: "2026-06-30", status: "completed", completed_at: "2026-06-04T10:00:00Z", currency: "USD", total: 20, created_at: "", updated_at: "" },
  ];
  const payments: CardPayment[] = [
    { id: "p1", user_id: "user", card_id: "card", card_name: "Card", paid_at: "2026-06-05", currency: "PHP", amount: 800, notes: "", created_at: "" },
    { id: "p2", user_id: "user", card_id: "card", card_name: "Card", paid_at: "2026-05-05", currency: "PHP", amount: 900, notes: "", created_at: "" },
    { id: "p3", user_id: "user", card_id: "foreign-card", card_name: "Foreign", paid_at: "2026-06-05", currency: "USD", amount: 4, notes: "", created_at: "" },
  ];
  const allocations: BudgetAllocation[] = [
    { id: "a1", plan_id: "plan", category_id: "groceries", category_key: "groceries", category_name: "Groceries", category_color: "#08a84f", category_icon: "shopping-basket", category_notes: "", amount: 3000, split_mode: "FULL_1ST", cutoff_1_amount: 3000, cutoff_2_amount: 0, created_at: "" },
    { id: "a2", plan_id: "plan", category_id: "cards", category_key: "credit_cards", category_name: "Credit Cards", category_color: "#8070c5", category_icon: "credit-card", category_notes: "", amount: 2000, split_mode: "FULL_1ST", cutoff_1_amount: 2000, cutoff_2_amount: 0, created_at: "" },
  ];

  const result = calculateBudgetActuals({
    month: "2026-06",
    currency: "PHP",
    plans,
    allocations,
    incomeSources: [],
    incomeSnapshots: [],
    cardAllocations: [],
    groceryCarts: carts,
    cardPayments: payments,
  });

  assert.equal(result.spent, 2000);
  assert.equal(result.grocerySpend, 1200);
  assert.equal(result.cardSpend, 800);
  assert.deepEqual(result.foreignSpending, [
    { currency: "USD", amount: 24 },
  ]);
  assert.equal(result.remaining, 8000);
});

test("budget summary and category remaining update from current drafts", () => {
  assert.deepEqual(budgetSummary(12000, {
    groceries: "3500.25",
    credit_cards: "2000",
    utilities: "",
  }), {
    availableIncome: 12000,
    allocated: 5500.25,
    unallocatedIncome: 6499.75,
  });
  assert.equal(categoryRemaining(3500.25, 1000.75), 2499.5);
});

test("payday allocation splits preserve exact item totals", () => {
  assert.deepEqual(allocationSplitFor(15750, "FULL_1ST"), {
    splitMode: "FULL_1ST",
    cutoff1Amount: "15750.00",
    cutoff2Amount: "0.00",
  });
  assert.deepEqual(allocationSplitFor(1000.01, "SPLIT_50_50"), {
    splitMode: "SPLIT_50_50",
    cutoff1Amount: "500.01",
    cutoff2Amount: "500.00",
  });
  assert.deepEqual(allocationSplitFor(12000, "SPLIT_50_50"), {
    splitMode: "SPLIT_50_50",
    cutoff1Amount: "6000.00",
    cutoff2Amount: "6000.00",
  });
  assert.deepEqual(normalizeCustomAllocationSplit(3600, "1800.25"), {
    splitMode: "CUSTOM",
    cutoff1Amount: "1800.25",
    cutoff2Amount: "1799.75",
  });
  assert.deepEqual(allocationSplitFromSaved(2000, "CUSTOM", 2500, 500), allocationSplitFor(2000, "FULL_1ST"));
});

test("cutoff income and allocations expose timing shortfalls", () => {
  const sources: IncomeSource[] = [
    { id: "salary-1", user_id: "user", name: "Salary 1", income_type: "salary", amount: 41817.79, currency: "PHP", frequency: "monthly", starting_amount_enabled: false, starting_amount: 0, starting_amount_month: "2026-06-01", notes: "", active: true, created_at: "", updated_at: "" },
    { id: "salary-2", user_id: "user", name: "Salary 2", income_type: "salary", amount: 49000, currency: "PHP", frequency: "monthly", starting_amount_enabled: false, starting_amount: 0, starting_amount_month: "2026-06-01", notes: "", active: true, created_at: "", updated_at: "" },
  ];
  const cutoffs = defaultPaydayCutoffs();
  cutoffs[0].incomeSourceIds = ["salary-1"];
  cutoffs[1].incomeSourceIds = ["salary-2"];
  assert.deepEqual(cutoffIncomeTotals(90817.79, sources, cutoffs), {
    cutoff1: 41817.79,
    cutoff2: 49000,
  });
  const totals = cutoffAllocationTotals({
    rent: allocationSplitFor(20000, "FULL_1ST"),
    utilities: allocationSplitFor(5000, "SPLIT_50_50"),
  });
  assert.deepEqual(totals, { cutoff1: 22500, cutoff2: 2500 });
  assert.equal(41817.79 - totals.cutoff1, 19317.79);
});

test("card sub-allocations validate without double-counting the parent total", () => {
  const categories = { groceries: "3500", credit_cards: "2000" };
  const cards = { card_one: "1200", card_two: "800" };

  assert.equal(categoryAllocationTotal(categories), 5500);
  assert.equal(cardAllocationsExceedParent(2000, cards), false);
  assert.equal(cardAllocationsExceedParent(1999.99, cards), true);
  assert.equal(budgetSummary(10000, categories).allocated, 5500);
  assert.equal(isValidAllocationInput("-1"), false);
  assert.equal(isValidAllocationInput("12.345"), false);
  assert.equal(isValidAllocationInput("12.34"), true);
  assert.equal(isValidAllocationInput(""), true);
  assert.deepEqual(subcategoryAllocationsByCategory(
    { rent: "800", repairs: "200", tuition: "500" },
    { rent: "housing", repairs: "housing", tuition: "education" },
  ), { housing: 1000, education: 500 });
  assert.equal(subcategoryAllocationsExceedParents(
    { housing: "1000", education: "400" },
    { rent: "800", repairs: "200", tuition: "500" },
    { rent: "housing", repairs: "housing", tuition: "education" },
  ), true);
});

test("subcategory CRUD validation and assignment calculations", () => {
  const rows: SubcategoryDraft[] = [
    { id: "electricity", categoryId: "utilities", name: "Electricity", allocation: "2500" },
    { id: "water", categoryId: "utilities", name: "Water", allocation: "700" },
  ];

  assert.deepEqual(subcategoryAssignment(5000, ["2500", "700"]), {
    assignedAmount: 3200,
    parentAllocation: 5000,
    leftToAssign: 1800,
  });

  test("actual allocation validation, category totals, and card payment periods", () => {
    assert.equal(validateActualAllocationInput(""), "Enter an actual spent amount.");
    assert.equal(validateActualAllocationInput("-1"), "Enter a valid non-negative amount.");
    assert.equal(validateActualAllocationInput("12.345"), "Enter a valid non-negative amount.");
    assert.equal(validateActualAllocationInput("12.34"), "");
    assert.equal(categoryActualAllocation([4000, 2500], 0), 6500);
    assert.equal(categoryActualAllocation([], 750), 750);

    const payments = [
      {
        id: "p1", user_id: "user", card_id: "card-1", card_name: "Card",
        paid_at: "2026-11-05", amount: 9000, currency: "PHP", notes: "", created_at: "",
      },
      {
        id: "p2", user_id: "user", card_id: "card-1", card_name: "Card",
        paid_at: "2026-11-20", amount: 1000, currency: "PHP", notes: "", created_at: "",
      },
      {
        id: "p3", user_id: "user", card_id: "card-1", card_name: "Card",
        paid_at: "2026-10-20", amount: 500, currency: "PHP", notes: "", created_at: "",
      },
      {
        id: "p4", user_id: "other", card_id: "card-1", card_name: "Card",
        paid_at: "2026-11-20", amount: 700, currency: "USD", notes: "", created_at: "",
      },
    ] satisfies CardPayment[];
    assert.equal(cardActualAllocation("card-1", "2026-11", "PHP", payments), 10000);
    assert.equal(cardActualAllocation("card-1", "2026-10", "PHP", payments), 500);
    assert.equal(cardActualAllocation("card-1", "2026-11", "USD", payments), 700);
  });
  assert.equal(validateSubcategoryDraft({
    name: "  electricity ",
    allocation: "100",
    rows,
    categoryId: "utilities",
  }), "A subcategory with this name already exists in this category.");
  assert.equal(validateSubcategoryDraft({
    name: "Internet",
    allocation: "1800",
    rows,
    categoryId: "utilities",
  }), "");
  assert.equal(validateSubcategoryDraft({
    name: "Internet",
    allocation: "1800",
    rows,
    categoryId: "utilities",
    excludeId: "internet",
  }), "");
  assert.deepEqual(rows.filter((row) => row.id !== "water"), [
    { id: "electricity", categoryId: "utilities", name: "Electricity", allocation: "2500" },
  ]);
  assert.equal(roundMoney(Number.NaN), 0);
  assert.equal(roundMoney(Number.POSITIVE_INFINITY), 0);
  assert.equal(Object.is(roundMoney(-0.001), -0), false);
  assert.match(createUuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("category amounts roll up subcategory values and preserve standalone amounts", () => {
  const subcategories: SubcategoryDraft[] = [
    { id: "electricity", categoryId: "utilities", name: "Electricity", allocation: "2500.10" },
    { id: "water", categoryId: "utilities", name: "Water", allocation: "700.20" },
  ];
  const actuals = { electricity: "2100.05", water: "800.25" };

  assert.deepEqual(categoryAmounts({
    allocation: "9999",
    actualAllocation: "999",
    subcategories,
    subcategoryActualAllocations: actuals,
  }), {
    allocation: 3200.30,
    actualAllocation: 2900.30,
    remaining: 300,
    status: "Near limit",
    calculatedFromSubcategories: true,
  });
  assert.deepEqual(categoryAmounts({
    allocation: "3500.25",
    actualAllocation: "1000.75",
    subcategories: [],
    subcategoryActualAllocations: actuals,
  }), {
    allocation: 3500.25,
    actualAllocation: 1000.75,
    remaining: 2499.5,
    status: "On track",
    calculatedFromSubcategories: false,
  });
});

test("credit card rows roll up into the main category", () => {
  assert.deepEqual(categoryAmounts({
    allocation: "9000",
    actualAllocation: "8000",
    subcategories: [],
    subcategoryActualAllocations: {},
    additionalChildAllocations: ["4000.10", "2500.20"],
    additionalChildActualAllocations: [3500.05, 2000.25],
  }), {
    allocation: 6500.30,
    actualAllocation: 5500.30,
    remaining: 1000,
    status: "Near limit",
    calculatedFromSubcategories: true,
  });
  assert.deepEqual(categoryAmounts({
    allocation: "9000",
    actualAllocation: "8000",
    subcategories: [],
    subcategoryActualAllocations: {},
  }), {
    allocation: 9000,
    actualAllocation: 8000,
    remaining: 1000,
    status: "Near limit",
    calculatedFromSubcategories: false,
  });
});

test("subcategory edits, additions, and deletions recalculate category rollups", () => {
  const initial: SubcategoryDraft[] = [
    { id: "electricity", categoryId: "utilities", name: "Electricity", allocation: "2500" },
  ];
  const input = {
    allocation: "5000",
    actualAllocation: "0",
    subcategoryActualAllocations: { electricity: "2000", internet: "300" },
  };

  assert.equal(categoryAmounts({ ...input, subcategories: initial }).allocation, 2500);
  assert.equal(categoryAmounts({
    ...input,
    subcategories: initial.map((row) => ({ ...row, allocation: "2750.50" })),
  }).remaining, 750.50);
  assert.deepEqual(categoryAmounts({
    ...input,
    subcategories: [
      ...initial,
      { id: "internet", categoryId: "utilities", name: "Internet", allocation: "1200" },
    ],
  }), {
    allocation: 3700,
    actualAllocation: 2300,
    remaining: 1400,
    status: "On track",
    calculatedFromSubcategories: true,
  });
  assert.deepEqual(categoryAmounts({ ...input, subcategories: [] }), {
    allocation: 5000,
    actualAllocation: 0,
    remaining: 5000,
    status: "On track",
    calculatedFromSubcategories: false,
  });
});

test("subcategory additions, edits, and removals participate in draft dirty state", () => {
  const saved: SubcategoryDraft[] = [
    { id: "electricity", categoryId: "utilities", name: "Electricity", allocation: "2500" },
  ];
  const base = {
    allocations: { utilities: "5000" },
    savedAllocations: { utilities: "5000" },
    cardAllocations: {},
    savedCardAllocations: {},
    notes: "",
    savedNotes: "",
    startingAmountMode: "carry_forward" as const,
    savedStartingAmountMode: "carry_forward" as const,
    subcategories: saved,
    savedSubcategories: saved,
  };
  assert.equal(budgetDraftHasChanges(base), false);
  assert.equal(budgetDraftHasChanges({
    ...base,
    subcategories: [{ ...saved[0], name: "Power" }],
  }), true);
  assert.equal(budgetDraftHasChanges({
    ...base,
    subcategories: [],
  }), true);
  assert.equal(budgetDraftHasChanges({
    ...base,
    subcategories: [...saved, { id: "internet", categoryId: "utilities", name: "Internet", allocation: "100" }],
  }), true);
  assert.equal(budgetDraftHasChanges({
    ...base,
    subcategories: [...saved],
  }), false);
});

test("budget drafts detect changes and return clean after discard", () => {
  const saved = {
    allocations: { groceries: "3000" },
    savedAllocations: { groceries: "3000" },
    cardAllocations: { card: "1000" },
    savedCardAllocations: { card: "1000" },
    notes: "Original",
    savedNotes: "Original",
    startingAmountMode: "carry_forward" as const,
    savedStartingAmountMode: "carry_forward" as const,
  };

  assert.equal(budgetDraftHasChanges(saved), false);
  assert.equal(budgetDraftHasChanges({ ...saved, allocations: { groceries: "3500" } }), true);
  assert.equal(budgetDraftHasChanges({
    ...saved,
    allocations: saved.savedAllocations,
    cardAllocations: saved.savedCardAllocations,
    notes: saved.savedNotes,
  }), false);
});

test("budget actuals remain isolated by month", () => {
  const base = {
    currency: "PHP",
    plans: [],
    allocations: [],
    incomeSources: [],
    incomeSnapshots: [],
    cardAllocations: [],
    groceryCarts: [{
      id: "g1",
      user_id: "user",
      name: "June",
      frequency: "monthly",
      start_date: "2026-06-01",
      end_date: "2026-06-30",
      status: "completed",
      completed_at: "2026-06-03T10:00:00Z",
      currency: "PHP",
      total: 1200,
      created_at: "",
      updated_at: "",
    }] satisfies GroceryCart[],
    cardPayments: [],
  };

  assert.equal(calculateBudgetActuals({ ...base, month: "2026-06" }).grocerySpend, 1200);
  assert.equal(calculateBudgetActuals({ ...base, month: "2026-07" }).grocerySpend, 0);
});

test("budget status and grocery preview flag thresholds and overspending", () => {
  assert.equal(budgetStatus(0, 0), "Not budgeted");
  assert.equal(budgetStatus(0, 10), "Not budgeted");
  assert.equal(budgetStatus(100, 79.99), "On track");
  assert.equal(budgetStatus(100, 80), "Near limit");
  assert.equal(budgetStatus(100, 100), "Limit reached");
  assert.equal(budgetStatus(100, 100.01), "Over limit");
  assert.equal(budgetStatus(10000, 7500, 20), "On track");
  assert.equal(budgetStatus(10000, 8000, 20), "Near limit");
  assert.equal(budgetStatus(10000, 9500, 20), "Near limit");
  assert.equal(budgetStatus(15750, 15750, 20), "Limit reached");
  assert.equal(budgetStatus(10000, 10500, 20), "Over limit");
  assert.deepEqual(groceryPurchasePreview(12000, 11500, 2000), {
    current: 11500,
    after: 13500,
    remaining: -1500,
    utilization: 112.5,
    overBy: 1500,
  });

  test("Near Limit percentage defaults and validation preserve exact status thresholds", () => {
    assert.equal(defaultNearLimitPercentage, 20);
    assert.equal(normalizeNearLimitPercentage(undefined), 20);
    assert.equal(normalizeNearLimitPercentage(null), 20);
    assert.equal(normalizeNearLimitPercentage(""), 20);
    assert.equal(normalizeNearLimitPercentage(-1), 20);
    assert.equal(normalizeNearLimitPercentage(101), 20);
    assert.equal(normalizeNearLimitPercentage(12.34), 12.34);
    assert.equal(validateNearLimitPercentage(""), "Enter a Near Limit percentage.");
    assert.equal(validateNearLimitPercentage("-1"), "Near Limit percentage must be between 0 and 100.");
    assert.equal(validateNearLimitPercentage("100.01"), "Near Limit percentage must be between 0 and 100.");
    assert.equal(validateNearLimitPercentage("20.123"), "Enter a percentage with up to two decimal places.");
    assert.equal(validateNearLimitPercentage("20.5"), "");
    assert.equal(validateNearLimitPercentage("0"), "");
    assert.equal(validateNearLimitPercentage("100"), "");
  });
});

test("budget period defaults, next range, and overlap validation are deterministic", () => {
  assert.deepEqual(budgetPeriodDefaults("2027-01"), {
    startDate: "2027-01-01",
    endDate: "2027-01-31",
    frequency: "monthly",
  });
  assert.deepEqual(nextBudgetPeriod("2026-12-31", "monthly"), {
    startDate: "2027-01-01",
    endDate: "2027-01-31",
    frequency: "monthly",
  });
  const plans = [{
    id: "closed",
    plan_month: "2026-12-01",
    period_start_date: "2026-12-01",
    period_end_date: "2026-12-31",
    closed_at: "2026-12-12T00:00:00Z",
  }, {
    id: "active",
    plan_month: "2027-01-01",
    period_start_date: "2027-01-01",
    period_end_date: "2027-01-31",
    closed_at: null,
  }];
  assert.equal(validateBudgetPeriod({
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    frequency: "monthly",
  }, plans), "");
  assert.match(validateBudgetPeriod({
    startDate: "2027-01-15",
    endDate: "2027-02-14",
    frequency: "monthly",
  }, plans), /overlaps/);
  assert.equal(validateBudgetPeriod({
    startDate: "",
    endDate: "2027-02-01",
    frequency: "monthly",
  }, plans), "Choose a start date.");
  assert.equal(validateBudgetPeriod({
    startDate: "2027-02-01",
    endDate: "2027-02-01",
    frequency: "monthly",
  }, plans), "End date must be after start date.");
});

test("manual setup income validates names and exact non-negative totals", () => {
  const entries = [
    { id: "one", name: "Salary", amount: "45000.00" },
    { id: "two", name: "Bonus", amount: "817.79" },
  ];
  assert.equal(setupIncomeTotal(entries), 45817.79);
  assert.equal(setupIncomeIsValid(entries), true);
  assert.equal(setupIncomeIsValid([{ id: "bad", name: "", amount: "100" }]), false);
  assert.equal(setupIncomeIsValid([{ id: "bad", name: "Refund", amount: "-1" }]), false);
});

function expense(values: Partial<BudgetExpense>): BudgetExpense {
  return { id: "e", user_id: "user", category_id: "food", subcategory_id: null, category_name: "Food", amount: 100, currency: "PHP", spent_at: "2026-06-10", payment_method: "cash", notes: "", import_key: null, created_at: "", updated_at: "", ...values };
}

test("expense totals stay within the month and currency and never drop an expense", () => {
  const totals = expenseTotals({
    month: "2026-06",
    currency: "PHP",
    categoryIds: ["food", "rent"],
    subcategoryIds: ["lunch"],
    expenses: [
      expense({ subcategory_id: "lunch", amount: 0.1 }),
      expense({ subcategory_id: "lunch", amount: 0.2 }),
      expense({ subcategory_id: "deleted-subcategory", amount: 40 }),
      expense({ amount: 60 }),
      expense({ category_id: "rent", spent_at: "2026-06-30", amount: 5000 }),
      expense({ category_id: "deleted-category", amount: 7 }),
      expense({ category_id: null, amount: 3 }),
      expense({ spent_at: "2026-05-31", amount: 900 }),
      expense({ spent_at: "2026-07-01", amount: 900 }),
      expense({ currency: "USD", amount: 900 }),
    ],
  });
  assert.deepEqual(totals, { direct: { food: 100, rent: 5000 }, bySubcategory: { lunch: 0.3 }, uncategorized: 10 });
});

test("budget actuals add logged expenses to automatic spending", () => {
  const plans = [{ id: "plan", plan_month: "2026-06-01", currency: "PHP", income_snapshot: 10000 }] as BudgetPlan[];
  const allocations = [
    { plan_id: "plan", category_id: "groceries", category_key: "groceries", amount: 3000 },
    { plan_id: "plan", category_id: "rent", category_key: null, amount: 5000 },
  ] as BudgetAllocation[];
  const carts = [{ id: "cart", status: "completed", completed_at: "2026-06-03T10:00:00Z", currency: "PHP", total: 1200 }] as GroceryCart[];
  const result = calculateBudgetActuals({
    month: "2026-06", currency: "PHP", plans, allocations, incomeSources: [], incomeSnapshots: [], cardAllocations: [], cardPayments: [],
    groceryCarts: carts,
    expenses: [
      expense({ category_id: "groceries", amount: 300 }),
      expense({ category_id: "rent", amount: 4500 }),
      expense({ category_id: null, amount: 50 }),
      expense({ category_id: "rent", currency: "USD", amount: 20 }),
    ],
  });
  assert.deepEqual(result.categories.map((category) => category.actual), [1500, 4500]);
  assert.equal(result.grocerySpend, 1200);
  assert.equal(result.spent, 6050);
  assert.deepEqual(result.foreignSpending, [{ currency: "USD", amount: 20 }]);
});

test("spending outside a subcategory still counts toward a category with subcategories", () => {
  const amounts = categoryAmounts({
    allocation: "0",
    actualAllocation: 1200,
    subcategories: [{ id: "rice", allocation: "2000" }],
    subcategoryActualAllocations: { rice: "300" },
    additionalChildActualAllocations: [1200],
  });
  assert.equal(amounts.actualAllocation, 1500);
  assert.equal(amounts.remaining, 500);
});

test("one-time income counts only in its own month, currency and cutoff", () => {
  const entry = (values: Partial<OneTimeIncome>) => ({
    id: "e", user_id: "user", name: "Gig", income_type: "freelance", amount: 3000, currency: "PHP",
    received_on: "2026-12-10", notes: "", created_at: "", updated_at: "", ...values,
  }) satisfies OneTimeIncome;
  const entries = [entry({}), entry({ amount: 500.5, received_on: "2026-12-20" }), entry({ amount: 40, currency: "USD" })];
  assert.equal(oneTimeIncomeTotal(entries, "2026-12", "PHP"), 3500.5);
  assert.equal(oneTimeIncomeTotal(entries, "2027-01", "PHP"), 0);

  const project = (month: string, plans: BudgetPlan[] = []) => projectedPlanIncome({
    month, currency: "PHP", mode: "carry_forward", plans, incomeSources: [], oneTimeIncome: entries,
  });
  assert.equal(project("2026-12").available, 3500.5);
  const december = { currency: "PHP", plan_month: "2026-12-01", unallocated_snapshot: 1000, recurring_income_snapshot: 20000 } as BudgetPlan;
  assert.deepEqual(project("2027-01", [december]), {
    recurringIncome: 0, startingAmount: 0, carryForward: 1000, oneTimeIncome: 0, available: 1000,
  });
  assert.deepEqual(savedIncomeHistory([december], "PHP", entries), [{ month: "2026-12", amount: 23500.5 }]);

  const december10kIncome = 13500.5;
  const php = entries.slice(0, 2);
  assert.deepEqual(cutoffIncomeTotals(december10kIncome, [], defaultPaydayCutoffs(), php), { cutoff1: 8000, cutoff2: 5500.5 });
  const custom = defaultPaydayCutoffs();
  custom[0].endDay = 5;
  assert.deepEqual(cutoffIncomeTotals(december10kIncome, [], custom, php), { cutoff1: 5000, cutoff2: 8500.5 });
});

test("one-time income must be named, positive and already received", () => {
  const draft = { name: "Gig", amount: "3000", receivedOn: "2026-12-17" };
  assert.equal(validateOneTimeIncome(draft, "2026-12-17"), "");
  assert.match(validateOneTimeIncome({ ...draft, receivedOn: "2026-12-18" }, "2026-12-17"), /future/);
  assert.match(validateOneTimeIncome({ ...draft, amount: "0" }, "2026-12-17"), /greater than zero/);
  assert.match(validateOneTimeIncome({ ...draft, amount: "1.234" }, "2026-12-17"), /two decimals/);
  assert.match(validateOneTimeIncome({ ...draft, name: " " }, "2026-12-17"), /name/);
});
