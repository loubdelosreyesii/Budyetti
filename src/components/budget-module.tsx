"use client";

import {
  BookOpen,
  CarFront,
  Circle,
  HeartPulse,
  Home,
  LifeBuoy,
  PiggyBank,
  Shield,
  ShoppingBasket,
  Ticket,
  TrendingUp,
  WalletCards,
  Zap,
  Plus,
  PencilLine,
  ShieldCheck,
  X,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Maximize2,
  Trash2,
  Archive,
  ReceiptText,
  Scale,
  Wallet,
  ChartPie,
} from "lucide-react";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { CustomizeDashboardDrawer, CustomizeViewButton } from "@/components/customize-dashboard-drawer";
import { DebtAnalytics } from "@/components/debt-analytics";
import { GettingStarted, useInstalledToHomeScreen, useOnboardingHidden } from "@/components/getting-started";
import { HealthScoreCard } from "@/components/health-score";
import { InsightsCard, markRecapSeen, MonthRecapSheet, recapSeen } from "@/components/month-recap";
import { addMonths, debtsFromData } from "@/lib/debt-payoff";
import { debtPaidInMonth, healthScore, insightMessages, monthRecap, type MonthActuals } from "@/lib/insights";
import { onboardingSteps, type OnboardingAction } from "@/lib/onboarding";
import { defaultDashboardLayout, visibleDashboardTiles, type DashboardLayout, type DashboardTileId } from "@/lib/dashboard-layout";
import { useDashboardLayout } from "@/lib/use-dashboard-layout";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  calculateBudgetActuals,
  cardActualAllocation,
  categoryAmounts,
  categoryActualAllocation,
  expenseTotals,
  budgetDraftHasChanges,
  budgetPeriodDefaults,
  budgetSummary,
  cardAllocationsExceedParent,
  categoryAllocationTotal,
  createUuid,
  subcategoryAllocationsExceedParents,
  subcategoryAssignment,
  validateSubcategoryDraft,
  nextBudgetPeriod,
  isValidAllocationInput,
  monthlyIncomeAmount,
  projectedPlanIncome,
  roundMoney,
  allocationSplitFor,
  allocationSplitFromSaved,
  normalizeCustomAllocationSplit,
  normalizePaydayCutoffs,
  cutoffIncomeTotals,
  cutoffAllocationTotals,
  type AllocationSplit,
  type AllocationSplitMode,
  type CutoffView,
  type StartingAmountMode,
  type BudgetCategory,
  type BudgetPeriodRange,
  type SubcategoryDraft,
} from "@/lib/budget";
import { chartColors, gradient, money, monthName } from "@/lib/budget-format";
import type { BudgetData } from "@/lib/use-budget-data";
import type { Database } from "@/lib/database.types";
import { cardCycleSummary, cardStatementBreakdown, paymentsForStatement, phpMoney } from "@/lib/cards";
import { BudgetSetupWizard } from "@/components/budget-setup-wizard";
import { SheetHeader } from "@/components/sheet-header";
import {
  ExpenseFormDialog,
  ExpenseList,
  LegacyImportDialog,
  type ExpenseFormTarget,
} from "@/components/expense-log";
import {
  acceptsExpenses as categoryAcceptsExpenses,
  archiveLegacyActuals,
  defaultExpenseDate,
  lastDayOfMonth,
  localDate,
  planLegacyImport,
  readLegacyActuals,
} from "@/lib/expenses";
import { dashboardGreeting } from "@/lib/personalization";
import {
  loanActualForCategoryMonth,
  loanAllocationForCategory,
} from "@/lib/loans";

type Card = Database["public"]["Tables"]["credit_cards"]["Row"];

const splitModeLabels: Record<AllocationSplitMode, string> = {
  FULL_1ST: "100% 1st",
  FULL_2ND: "100% 2nd",
  SPLIT_50_50: "50 / 50",
  CUSTOM: "Custom",
};

type CategoryDraft = {
  id: string;
  name: string;
  color: string;
  icon: string;
  notes: string;
};

type BudgetChartKind = "income-distribution" | "budget-allocation" | "income-vs-budget";

const iconOptions = [
  ["home", "Housing"],
  ["zap", "Utilities"],
  ["shopping-basket", "Groceries"],
  ["car", "Transportation"],
  ["credit-card", "Credit cards"],
  ["piggy-bank", "Savings"],
  ["trending-up", "Investments"],
  ["shield", "Insurance"],
  ["heart-pulse", "Healthcare"],
  ["book-open", "Education"],
  ["life-buoy", "Emergency fund"],
  ["ticket", "Entertainment"],
  ["circle", "Other"],
];

// A number input cannot show a currency symbol or separators, so the formatted
// amount is laid over it until the field is focused.
function AllocationInput({ currency, value, ...inputProps }: Omit<ComponentProps<"input">, "type" | "value"> & { currency: string; value: string }) {
  return <span className={`budget-amount-input${value === "" ? "" : " has-value"}`}>
    <input {...inputProps} type="number" min="0" step="0.01" inputMode="decimal" value={value} />
    {value !== "" && <span className="budget-amount-display" aria-hidden="true">{money(Number(value), currency)}</span>}
  </span>;
}

function IconForCategory({ name }: { name: string }) {
  const iconProps = { size: 15, "aria-hidden": true as const };
  switch (name) {
    case "home": return <Home {...iconProps} />;
    case "zap": return <Zap {...iconProps} />;
    case "shopping-basket": return <ShoppingBasket {...iconProps} />;
    case "car": return <CarFront {...iconProps} />;
    case "credit-card": return <WalletCards {...iconProps} />;
    case "piggy-bank": return <PiggyBank {...iconProps} />;
    case "trending-up": return <TrendingUp {...iconProps} />;
    case "shield": return <Shield {...iconProps} />;
    case "heart-pulse": return <HeartPulse {...iconProps} />;
    case "book-open": return <BookOpen {...iconProps} />;
    case "life-buoy": return <LifeBuoy {...iconProps} />;
    case "ticket": return <Ticket {...iconProps} />;
    default: return <Circle {...iconProps} />;
  }
}

function createCategoryDraft(category?: BudgetCategory): CategoryDraft {
  return category
    ? { id: category.id, name: category.name, color: category.color, icon: category.icon, notes: category.notes }
    : { id: "", name: "", color: "#1f8a66", icon: "circle", notes: "" };
}

export function BudgetModule({
  previewMode,
  currentDate,
  defaultCurrency,
  nearLimitPercentage,
  username = "",
  cards,
  statements,
  data,
  loading,
  dataError,
  onRefresh,
  accountKey = "",
  onNavigate,
  onQuickAdd,
}: {
  previewMode: boolean;
  currentDate: string;
  defaultCurrency: string;
  nearLimitPercentage: number;
  username?: string;
  cards: Card[];
  statements: Database["public"]["Tables"]["statements"]["Row"][];
  data: BudgetData;
  loading: boolean;
  dataError: string;
  onRefresh: () => Promise<void>;
  /** Keeps per-account browser choices apart, such as hiding the checklist. */
  accountKey?: string;
  onNavigate?: (tab: "income" | "cards" | "groceries") => void;
  /** Opens the app-wide Quick-add expense sheet. */
  onQuickAdd?: () => void;
}) {
  const [selectedMonth, setSelectedMonth] = useState(currentDate.slice(0, 7));
  const [allocationDraftState, setAllocationDraftState] = useState<{ month: string; values: Record<string, string> }>({ month: "", values: {} });
  const [cardAllocationDraftState, setCardAllocationDraftState] = useState<{ month: string; values: Record<string, string> }>({ month: "", values: {} });
  const [subcategoryDraftState, setSubcategoryDraftState] = useState<{ month: string; values: SubcategoryDraft[] }>({ month: "", values: [] });
  const [planNotesState, setPlanNotesState] = useState({ month: "", value: "" });
  const [planModeDraftState, setPlanModeDraftState] = useState<{ month: string; value: StartingAmountMode }>({ month: "", value: "carry_forward" });
  const [splitDraftState, setSplitDraftState] = useState<{ month: string; values: Record<string, AllocationSplit> }>({ month: "", values: {} });
  const [paydayDraftState, setPaydayDraftState] = useState<{ month: string; values: ReturnType<typeof normalizePaydayCutoffs> }>({ month: "", values: [] });
  const [splitEditor, setSplitEditor] = useState<{ id: string; label: string; total: number; cutoff1Amount?: string } | null>(null);
  const [showPaydayManager, setShowPaydayManager] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft>(createCategoryDraft());
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [openSplitDetails, setOpenSplitDetails] = useState<Set<string>>(new Set());
  const [budgetTab, setBudgetTab] = useState<"plan" | "expenses" | "analytics">("plan");
  const [creatingSubcategoryFor, setCreatingSubcategoryFor] = useState<string | null>(null);
  const [newSubcategoryDraft, setNewSubcategoryDraft] = useState({ name: "", allocation: "" });
  const [editingSubcategoryId, setEditingSubcategoryId] = useState<string | null>(null);
  const [editingSubcategoryDraft, setEditingSubcategoryDraft] = useState({ name: "", allocation: "" });
  const [deleteSubcategoryTarget, setDeleteSubcategoryTarget] = useState<{ row: SubcategoryDraft; parentCategoryId: string; parentName: string } | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<BudgetCategory[] | null>(null);
  const [categoryDeleteError, setCategoryDeleteError] = useState("");
  const [deletingCategories, setDeletingCategories] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addingSubcategory, setAddingSubcategory] = useState(false);
  const [expenseTarget, setExpenseTarget] = useState<ExpenseFormTarget | null>(null);
  const [showLegacyImport, setShowLegacyImport] = useState(false);
  const [legacyVersion, setLegacyVersion] = useState(0);
  const [expandedChart, setExpandedChart] = useState<BudgetChartKind | null>(null);
  const [chartPeriod, setChartPeriod] = useState(selectedMonth);
  const [chartCategory, setChartCategory] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCloseBudget, setShowCloseBudget] = useState(false);
  const [closingBudget, setClosingBudget] = useState(false);
  const [closeBudgetError, setCloseBudgetError] = useState("");
  const [carryUnallocated, setCarryUnallocated] = useState(true);
  const [setup, setSetup] = useState<{
    sourcePlanId?: string;
    period: BudgetPeriodRange;
    carryForward: boolean;
  } | null>(null);
  // The month whose recap is open, and the next-period setup waiting for it to close.
  const [recapMonth, setRecapMonth] = useState<string | null>(null);
  const [pendingSetup, setPendingSetup] = useState<typeof setup>(null);
  const [onboardingHidden, hideOnboarding] = useOnboardingHidden(accountKey || "default");
  const installedToHomeScreen = useInstalledToHomeScreen();
  const [savedLayout, saveLayout] = useDashboardLayout();
  // Non-null while the Customize drawer is open; the dashboard previews it.
  const [layoutDraft, setLayoutDraft] = useState<DashboardLayout | null>(null);
  const dashboardLayout = layoutDraft ?? savedLayout;
  const planSaveInFlight = useRef(false);
  const categoryDeleteFocusRef = useRef<HTMLButtonElement | null>(null);
  const lastCategoryTapRef = useRef({ id: "", at: 0 });
  const budgetOwnerId = data.categories[0]?.user_id ?? "preview";

  useEffect(() => {
    // The server cannot see ?tab=, so it is applied after the first render to keep both in step.
    const timer = window.setTimeout(() => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "analytics" || tab === "expenses") setBudgetTab(tab);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const selectedPlan = data.plans.find((plan) => plan.plan_month.slice(0, 7) === selectedMonth);
  const isHistoricalMonth = selectedMonth < currentDate.slice(0, 7);
  const isClosed = Boolean(selectedPlan?.closed_at);
  const isHistorical = isHistoricalMonth || isClosed;
  const planCurrency = selectedPlan?.currency ?? defaultCurrency;
  const startingAmountMode: StartingAmountMode = planModeDraftState.month === selectedMonth
    ? planModeDraftState.value
    : selectedPlan?.starting_amount_mode === "reset_monthly"
      ? "reset_monthly"
      : "carry_forward";
  const incomeProjection = projectedPlanIncome({
    month: selectedMonth,
    currency: planCurrency,
    mode: startingAmountMode,
    plans: data.plans,
    incomeSources: data.incomeSources,
    oneTimeIncome: data.oneTimeIncome,
  });
  const currentIncome = selectedPlan?.income_source_mode === "manual"
    ? Number(selectedPlan.income_snapshot)
    : incomeProjection.available;
  const activeCards = useMemo(
    () => cards.filter((card) => !card.deleted_at && card.currency === (selectedPlan?.currency ?? defaultCurrency)),
    [cards, defaultCurrency, selectedPlan?.currency],
  );
  const selectedPlanAllocations = data.allocations.filter((row) => row.plan_id === selectedPlan?.id);
  const selectedCardAllocations = data.cardAllocations.filter((row) => row.plan_id === selectedPlan?.id);
  const selectedSubcategoryAllocations = data.subcategoryAllocations.filter((row) => row.plan_id === selectedPlan?.id);
  const savedAllocationDraft = Object.fromEntries(
    selectedPlanAllocations.map((row) => [row.category_id, String(row.amount)]),
  );
  const savedCardAllocationDraft = Object.fromEntries(
    selectedCardAllocations
      .filter((row) => row.card_id && activeCards.some((card) => card.id === row.card_id))
      .map((row) => [row.card_id as string, String(row.amount)]),
  );
  const savedSubcategoryAllocationDraft = Object.fromEntries(
    selectedSubcategoryAllocations
      .filter((row) => row.subcategory_id)
      .map((row) => [row.subcategory_id as string, String(row.amount)]),
  );
  const savedSubcategoryDrafts: SubcategoryDraft[] = data.subcategories.map((subcategory) => ({
    id: subcategory.id,
    categoryId: subcategory.category_id,
    name: subcategory.name,
    allocation: savedSubcategoryAllocationDraft[subcategory.id] ?? "0",
  }));
  const savedSplitDraft: Record<string, AllocationSplit> = {
    ...Object.fromEntries(selectedPlanAllocations.map((row) => [
      `category:${row.category_id}`,
      allocationSplitFromSaved(row.amount, row.split_mode, row.cutoff_1_amount, row.cutoff_2_amount),
    ])),
    ...Object.fromEntries(selectedCardAllocations
      .filter((row) => row.card_id)
      .map((row) => [
        `card:${row.card_id}`,
        allocationSplitFromSaved(row.amount, row.split_mode, row.cutoff_1_amount, row.cutoff_2_amount),
      ])),
    ...Object.fromEntries(selectedSubcategoryAllocations
      .filter((row) => row.subcategory_id)
      .map((row) => [
        `subcategory:${row.subcategory_id}`,
        allocationSplitFromSaved(row.amount, row.split_mode, row.cutoff_1_amount, row.cutoff_2_amount),
      ])),
  };
  const savedPaydayCutoffs = normalizePaydayCutoffs(selectedPlan?.payday_cutoffs);
  const allocationDraft = allocationDraftState.month === selectedMonth
    ? allocationDraftState.values
    : savedAllocationDraft;
  const cardAllocationDraft = cardAllocationDraftState.month === selectedMonth
    ? Object.fromEntries(Object.entries(cardAllocationDraftState.values).filter(([id]) => activeCards.some((card) => card.id === id)))
    : savedCardAllocationDraft;
  const subcategoryDrafts = subcategoryDraftState.month === selectedMonth
    ? subcategoryDraftState.values
    : savedSubcategoryDrafts;
  const subcategoryAllocationDraft = Object.fromEntries(
    subcategoryDrafts.map((subcategory) => [subcategory.id, subcategory.allocation]),
  );
  const splitDraft = splitDraftState.month === selectedMonth
    ? splitDraftState.values
    : savedSplitDraft;
  const paydayCutoffs = paydayDraftState.month === selectedMonth
    ? paydayDraftState.values
    : savedPaydayCutoffs;
  const savedPlanNotes = selectedPlan?.notes ?? "";
  const planNotes = planNotesState.month === selectedMonth ? planNotesState.value : savedPlanNotes;
  const actuals = useMemo(
    () => calculateBudgetActuals({ month: selectedMonth, currency: defaultCurrency, ...data }),
    [data, defaultCurrency, selectedMonth],
  );

  // Insights, health score and recap: all worked out from the data already loaded.
  const monthlyDebtPayments = useMemo(() => debtsFromData({
    loans: data.loans,
    installments: data.loanInstallments,
    cards,
    statements,
    cardPayments: data.cardPayments,
    currency: actuals.currency,
    today: currentDate,
  }).debts.reduce((total, debt) => total + debt.minimumPayment, 0), [actuals.currency, cards, currentDate, data.cardPayments, data.loanInstallments, data.loans, statements]);

  const monthInsights = useMemo(() => {
    function periodOf(month: string) {
      const plan = data.plans.find((row) => row.plan_month.slice(0, 7) === month);
      return { start: plan?.period_start_date || `${month}-01`, end: plan?.period_end_date || lastDayOfMonth(month) };
    }
    function actualsOf(month: string): MonthActuals & { currency: string } {
      return calculateBudgetActuals({ month, currency: defaultCurrency, nearLimitPercentage, ...data });
    }
    function healthOf(month: string, current: MonthActuals) {
      const period = periodOf(month);
      const asOf = currentDate < period.end ? currentDate : period.end;
      const lastExpenseDate = data.expenses
        .map((expense) => expense.spent_at)
        .filter((date) => date <= asOf)
        .sort()
        .at(-1) ?? "";
      return healthScore({ current, today: asOf, periodStart: period.start, periodEnd: period.end, monthlyDebtPayments, lastExpenseDate });
    }
    return { periodOf, actualsOf, healthOf };
  }, [currentDate, data, defaultCurrency, monthlyDebtPayments, nearLimitPercentage]);

  const highlights = useMemo(() => {
    const current = monthInsights.actualsOf(selectedMonth);
    const previousMonth = addMonths(selectedMonth, -1);
    const period = monthInsights.periodOf(selectedMonth);
    return {
      health: monthInsights.healthOf(selectedMonth, current),
      insights: insightMessages({
        current,
        previous: data.plans.some((plan) => plan.plan_month.slice(0, 7) === previousMonth) ? monthInsights.actualsOf(previousMonth) : null,
        previousLabel: new Intl.DateTimeFormat(undefined, { month: "long" }).format(new Date(`${previousMonth}-01T00:00:00`)),
        today: currentDate,
        periodStart: period.start,
        periodEnd: period.end,
        format: (amount) => money(amount, current.currency),
      }),
    };
  }, [currentDate, data.plans, monthInsights, selectedMonth]);

  const recap = useMemo(() => {
    if (!recapMonth) return null;
    const current = monthInsights.actualsOf(recapMonth);
    const previousMonth = addMonths(recapMonth, -1);
    const hasPrevious = data.plans.some((plan) => plan.plan_month.slice(0, 7) === previousMonth);
    return {
      currency: current.currency,
      health: monthInsights.healthOf(recapMonth, current),
      summary: monthRecap({
        current,
        previous: hasPrevious ? monthInsights.actualsOf(previousMonth) : null,
        debtPaid: debtPaidInMonth({ month: recapMonth, currency: current.currency, loanInstallments: data.loanInstallments, cardPayments: data.cardPayments }),
      }),
    };
  }, [data.cardPayments, data.loanInstallments, data.plans, monthInsights, recapMonth]);

  const lastMonth = addMonths(currentDate.slice(0, 7), -1);
  const hasLastMonthPlan = data.plans.some((plan) => plan.plan_month.slice(0, 7) === lastMonth);

  const recapAccount = accountKey || budgetOwnerId;

  function openRecap(month: string) {
    markRecapSeen(recapAccount, month);
    setRecapMonth(month);
  }

  function closeRecap() {
    setRecapMonth(null);
    if (pendingSetup) {
      setSetup(pendingSetup);
      setPendingSetup(null);
    }
  }

  // Once per month, the first visit offers last month's recap.
  useEffect(() => {
    if (previewMode || loading || !hasLastMonthPlan) return;
    if (recapSeen(recapAccount, lastMonth)) return;
    const timer = window.setTimeout(() => openRecap(lastMonth), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the data finishes loading, not on every render.
  }, [hasLastMonthPlan, lastMonth, loading, previewMode]);

  const gettingStartedSteps = onboardingSteps({
    incomeSources: data.incomeSources.length,
    plans: data.plans.length,
    expenses: data.expenses.length,
    cards: cards.filter((card) => !card.deleted_at).length,
    loans: data.loans.length,
    groceryCarts: data.groceryCarts.length,
    installedToHomeScreen,
  });

  function runOnboardingAction(action: OnboardingAction) {
    if (action === "income" || action === "cards" || action === "groceries") onNavigate?.(action);
    else if (action === "budget") openBudgetSetup();
    else if (action === "quick-add") {
      if (onQuickAdd) onQuickAdd();
      else openExpense();
    }
  }
  const selectedExpenseTotals = expenseTotals({
    expenses: data.expenses,
    month: selectedMonth,
    currency: actuals.currency,
    categoryIds: data.categories.map((category) => category.id),
    subcategoryIds: subcategoryDrafts.map((subcategory) => subcategory.id),
  });
  const effectiveAllocationDraft = Object.fromEntries(data.categories.map((category) => {
    const loanAllocation = loanAllocationForCategory(category.id, data.loans);
    if (loanAllocation > 0) return [category.id, String(loanAllocation)];
    const categorySubcategories = subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id);
    const additionalChildAllocations = category.system_key === "credit_cards"
      ? activeCards.map((card) => cardAllocationDraft[card.id] ?? "0")
      : [];
    return [
      category.id,
      String(categoryAmounts({
        allocation: allocationDraft[category.id] ?? "",
        actualAllocation: "0",
        subcategories: categorySubcategories,
        subcategoryActualAllocations: {},
        additionalChildAllocations,
      }).allocation),
    ];
  }));
  const normalizedSplit = (id: string, total: string | number): AllocationSplit => {
    const saved = splitDraft[id] ?? allocationSplitFor(total);
    return saved.splitMode === "CUSTOM"
      ? normalizeCustomAllocationSplit(total, saved.cutoff1Amount)
      : allocationSplitFor(total, saved.splitMode);
  };
  const effectiveSplitDraft: Record<string, AllocationSplit> = { ...splitDraft };
  for (const subcategory of subcategoryDrafts) {
    const id = `subcategory:${subcategory.id}`;
    effectiveSplitDraft[id] = normalizedSplit(id, subcategory.allocation);
  }
  for (const card of activeCards) {
    const id = `card:${card.id}`;
    effectiveSplitDraft[id] = normalizedSplit(id, cardAllocationDraft[card.id] ?? "0");
  }
  for (const category of data.categories) {
    const id = `category:${category.id}`;
    const children = [
      ...subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id)
        .map((subcategory) => effectiveSplitDraft[`subcategory:${subcategory.id}`]),
      ...(category.system_key === "credit_cards"
        ? activeCards.map((card) => effectiveSplitDraft[`card:${card.id}`])
        : []),
    ];
    if (children.length) {
      const totals = cutoffAllocationTotals(Object.fromEntries(children.map((split, index) => [String(index), split])));
      effectiveSplitDraft[id] = {
        splitMode: "CUSTOM",
        cutoff1Amount: totals.cutoff1.toFixed(2),
        cutoff2Amount: totals.cutoff2.toFixed(2),
      };
    } else {
      effectiveSplitDraft[id] = normalizedSplit(id, effectiveAllocationDraft[category.id] ?? "0");
    }
  }
  const cutoffTotals = cutoffAllocationTotals(
    effectiveSplitDraft,
    data.categories.map((category) => `category:${category.id}`),
  );
  const currencyIncomeSources = data.incomeSources.filter((source) =>
    source.active && source.currency === planCurrency,
  );
  const monthOneTimeIncome = data.oneTimeIncome.filter((entry) =>
    entry.currency === planCurrency && entry.received_on.slice(0, 7) === selectedMonth,
  );
  const displayOneTimeIncome = isHistorical && selectedPlan
    ? Number(selectedPlan.one_time_income_snapshot)
    : incomeProjection.oneTimeIncome;
  const cutoffIncomes = cutoffIncomeTotals(
    isHistorical ? actuals.income : currentIncome,
    currencyIncomeSources,
    paydayCutoffs,
    // A finished budget leaves out income that was recorded after it ended.
    displayOneTimeIncome === incomeProjection.oneTimeIncome ? monthOneTimeIncome : [],
  );
  const allocationTotal = categoryAllocationTotal(effectiveAllocationDraft);
  const cardAllocationTotal = categoryAllocationTotal(cardAllocationDraft);
  const creditCardCategory = data.categories.find((category) => category.system_key === "credit_cards");
  const creditCardAllocation = creditCardCategory ? Number(effectiveAllocationDraft[creditCardCategory.id]) || 0 : 0;
  const savedStartingAmountMode: StartingAmountMode =
    selectedPlan?.starting_amount_mode === "reset_monthly" ? "reset_monthly" : "carry_forward";
  const savedEffectiveSplitDraft: Record<string, AllocationSplit> = { ...savedSplitDraft };
  for (const subcategory of subcategoryDrafts) {
    const id = `subcategory:${subcategory.id}`;
    const split = savedSplitDraft[id] ?? allocationSplitFor(subcategory.allocation);
    savedEffectiveSplitDraft[id] = split.splitMode === "CUSTOM"
      ? normalizeCustomAllocationSplit(subcategory.allocation, split.cutoff1Amount)
      : allocationSplitFor(subcategory.allocation, split.splitMode);
  }
  for (const card of activeCards) {
    const id = `card:${card.id}`;
    const amount = cardAllocationDraft[card.id] ?? "0";
    const split = savedSplitDraft[id] ?? allocationSplitFor(amount);
    savedEffectiveSplitDraft[id] = split.splitMode === "CUSTOM"
      ? normalizeCustomAllocationSplit(amount, split.cutoff1Amount)
      : allocationSplitFor(amount, split.splitMode);
  }
  for (const category of data.categories) {
    const id = `category:${category.id}`;
    const childSplits = [
      ...subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id)
        .map((subcategory) => savedEffectiveSplitDraft[`subcategory:${subcategory.id}`]),
      ...(category.system_key === "credit_cards"
        ? activeCards.map((card) => savedEffectiveSplitDraft[`card:${card.id}`])
        : []),
    ];
    if (childSplits.length) {
      const totals = cutoffAllocationTotals(Object.fromEntries(childSplits.map((split, index) => [String(index), split])));
      savedEffectiveSplitDraft[id] = {
        splitMode: "CUSTOM",
        cutoff1Amount: totals.cutoff1.toFixed(2),
        cutoff2Amount: totals.cutoff2.toFixed(2),
      };
    } else {
      const amount = effectiveAllocationDraft[category.id] ?? "0";
      const split = savedSplitDraft[id] ?? allocationSplitFor(amount);
      savedEffectiveSplitDraft[id] = split.splitMode === "CUSTOM"
        ? normalizeCustomAllocationSplit(amount, split.cutoff1Amount)
        : allocationSplitFor(amount, split.splitMode);
    }
  }
  const hasUnsavedSplitChanges =
    JSON.stringify(Object.entries(effectiveSplitDraft).sort(([left], [right]) => left.localeCompare(right))) !==
    JSON.stringify(Object.entries(savedEffectiveSplitDraft).sort(([left], [right]) => left.localeCompare(right))) ||
    JSON.stringify(paydayCutoffs) !== JSON.stringify(savedPaydayCutoffs);
  const hasUnsavedPlanChanges = budgetDraftHasChanges({
    allocations: allocationDraft,
    savedAllocations: savedAllocationDraft,
    cardAllocations: cardAllocationDraft,
    savedCardAllocations: savedCardAllocationDraft,
    notes: planNotes,
    savedNotes: savedPlanNotes,
    startingAmountMode,
    savedStartingAmountMode,
    subcategoryAllocations: subcategoryAllocationDraft,
    savedSubcategoryAllocations: savedSubcategoryAllocationDraft,
    subcategories: subcategoryDrafts,
    savedSubcategories: savedSubcategoryDrafts,
  }) || hasUnsavedSplitChanges;
  const hasUnsavedChanges = hasUnsavedPlanChanges;
  const categoryIdsBySubcategory = Object.fromEntries(
    subcategoryDrafts.map((subcategory) => [subcategory.id, subcategory.categoryId]),
  );
  const hasInvalidCustomSubcategoryAllocations = subcategoryAllocationsExceedParents(
    effectiveAllocationDraft,
    subcategoryAllocationDraft,
    categoryIdsBySubcategory,
  );
  const creditCardCustomSubcategoryTotal = creditCardCategory
    ? subcategoryDrafts
        .filter((subcategory) => subcategory.categoryId === creditCardCategory.id)
        .reduce((total, subcategory) => total + (Number(subcategory.allocation) || 0), 0)
    : 0;
  const hasInvalidSubcategoryAllocations =
    hasInvalidCustomSubcategoryAllocations ||
    cardAllocationTotal + creditCardCustomSubcategoryTotal > creditCardAllocation;

  function showMessage(message: string) {
    setNotice(message);
  }

  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!categoryDraft.name.trim()) {
      setError("Enter a category name.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save budget categories right now. Please try again later.");
      return;
    }
    setSaving(true);
    setError("");
    const payload = {
      name: categoryDraft.name.trim(),
      color: categoryDraft.color,
      icon: categoryDraft.icon,
      notes: categoryDraft.notes.trim(),
    };
    let saveError;
    if (categoryDraft.id) {
      ({ error: saveError } = await supabase.from("budget_categories").update(payload).eq("id", categoryDraft.id));
    } else {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) saveError = userError ?? new Error("Sign in to create budget categories.");
      else ({ error: saveError } = await supabase.from("budget_categories").insert({ ...payload, user_id: user.id }));
    }
    if (saveError) {
      setError(saveError.message);
    } else {
      setShowCategoryForm(false);
      await onRefresh();
      showMessage("Budget category saved.");
    }
    setSaving(false);
  }

  function addSubcategoryToDraft(category: BudgetCategory) {
    if (addingSubcategory) return;
    setAddingSubcategory(true);
    const nameError = validateSubcategoryDraft({
      name: newSubcategoryDraft.name,
      allocation: newSubcategoryDraft.allocation,
      rows: subcategoryDrafts,
      categoryId: category.id,
    });
    if (nameError) {
      setAddingSubcategory(false);
      setError(nameError);
      return;
    }
    const nextAmount = Number(newSubcategoryDraft.allocation);
    const row: SubcategoryDraft = {
      id: createUuid(),
      categoryId: category.id,
      name: newSubcategoryDraft.name.trim(),
      allocation: String(nextAmount),
    };
    setSubcategoryDraftState({ month: selectedMonth, values: [...subcategoryDrafts, row] });
    setCreatingSubcategoryFor(null);
    setNewSubcategoryDraft({ name: "", allocation: "" });
    setError("");
    requestAnimationFrame(() => {
      setAddingSubcategory(false);
    });
  }

  function beginEditingSubcategory(row: SubcategoryDraft) {
    setEditingSubcategoryId(row.id);
    setEditingSubcategoryDraft({ name: row.name, allocation: row.allocation });
  }

  const loanCategoryIds = new Set(data.categories
    .filter((category) => loanAllocationForCategory(category.id, data.loans) > 0)
    .map((category) => category.id));

  /** Card and loan categories are counted from their own records, so they take no logged expenses. */
  function acceptsExpenses(category: BudgetCategory) {
    return categoryAcceptsExpenses(category, loanCategoryIds);
  }

  const expenseCategories = data.categories.filter((category) =>
    acceptsExpenses(category) || category.id === expenseTarget?.expense?.category_id,
  );

  function currencyForMonth(month: string) {
    return data.plans.find((plan) => plan.plan_month.slice(0, 7) === month)?.currency ?? defaultCurrency;
  }

  function openExpense(categoryId = "", subcategoryId = "") {
    setExpenseTarget({ categoryId, subcategoryId, spentAt: defaultExpenseDate(selectedMonth, localDate()) });
  }

  function editExpense(expense: BudgetData["expenses"][number]) {
    setExpenseTarget({
      expense,
      categoryId: data.categories.some((category) => category.id === expense.category_id) ? expense.category_id ?? "" : "",
      subcategoryId: data.subcategories.some((subcategory) => subcategory.id === expense.subcategory_id) ? expense.subcategory_id ?? "" : "",
      spentAt: expense.spent_at,
    });
  }

  /** Spending on a category that does not belong to one of its subcategories or cards. */
  function directActual(
    category: BudgetCategory,
    month: string,
    monthActuals: { grocerySpend: number; cardSpend: number },
    totals: ReturnType<typeof expenseTotals>,
  ) {
    const automatic = category.system_key === "groceries"
      ? monthActuals.grocerySpend
      : category.system_key === "credit_cards" && !activeCards.length
        ? monthActuals.cardSpend
        : 0;
    return roundMoney(
      automatic +
      loanActualForCategoryMonth(category.id, month, data.loans, data.loanInstallments) +
      (totals.direct[category.id] ?? 0),
    );
  }

  const legacyImport = useMemo(() => {
    // legacyVersion changes after an import, when the old browser values have been archived.
    if (legacyVersion < 0 || previewMode || typeof window === "undefined" || budgetOwnerId === "preview") return null;
    try {
      const today = localDate();
      const months = readLegacyActuals(window.localStorage, budgetOwnerId, today);
      if (!months.length) return null;
      return {
        months,
        ...planLegacyImport({
          months,
          categories: data.categories,
          subcategories: data.subcategories,
          loanCategoryIds: new Set(data.categories
            .filter((category) => loanAllocationForCategory(category.id, data.loans) > 0)
            .map((category) => category.id)),
          groceryCartTotal: (month) => calculateBudgetActuals({ month, currency: defaultCurrency, ...data }).grocerySpend,
          currencyForMonth: (month) =>
            data.plans.find((plan) => plan.plan_month.slice(0, 7) === month)?.currency ?? defaultCurrency,
          today,
        }),
      };
    } catch {
      return null;
    }
  }, [budgetOwnerId, data, defaultCurrency, legacyVersion, previewMode]);

  function applySubcategoryEdit(category: BudgetCategory, row: SubcategoryDraft) {
    const nameError = validateSubcategoryDraft({
      name: editingSubcategoryDraft.name,
      allocation: editingSubcategoryDraft.allocation,
      rows: subcategoryDrafts,
      categoryId: category.id,
      excludeId: row.id,
    });
    if (nameError) {
      setError(nameError);
      return;
    }
    setSubcategoryDraftState({
      month: selectedMonth,
      values: subcategoryDrafts.map((child) => child.id === row.id
        ? { ...child, name: editingSubcategoryDraft.name.trim(), allocation: editingSubcategoryDraft.allocation }
        : child),
    });
    setEditingSubcategoryId(null);
    setError("");
  }

  function removeSubcategoryFromDraft(row: SubcategoryDraft) {
    setSubcategoryDraftState({
      month: selectedMonth,
      values: subcategoryDrafts.filter((subcategory) => subcategory.id !== row.id),
    });
    setEditingSubcategoryId(null);
    setError("");
  }

  async function deleteCategories(categories: BudgetCategory[]) {
    if (deletingCategories || !categories.length) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setCategoryDeleteError("We can't delete budget categories right now. Please try again later.");
      return;
    }
    setDeletingCategories(true);
    setCategoryDeleteError("");
    const { error: deleteError } = await supabase.rpc("delete_budget_categories", {
      p_category_ids: categories.map((category) => category.id),
    });
    if (deleteError) {
      setCategoryDeleteError(deleteError.message);
      setDeletingCategories(false);
    }
    else {
      discardPlanChanges();
      await onRefresh();
      setDeleteCategoryTarget(null);
      setDeletingCategories(false);
      showMessage(categories.length === 1 ? "Budget category deleted." : "All custom budget categories deleted.");
      requestAnimationFrame(() => document.getElementById("add-budget-category")?.focus());
    }
  }

  function requestDeleteAllCustomCategories(trigger: HTMLButtonElement) {
    const customCategories = data.categories.filter((category) => !category.system_key);
    if (!customCategories.length) return;
    categoryDeleteFocusRef.current = trigger;
    setCategoryDeleteError("");
    setDeleteCategoryTarget(customCategories);
  }

  function setAllocationSplit(id: string, total: number, mode: AllocationSplitMode) {
    setSplitDraftState({
      month: selectedMonth,
      values: {
        ...splitDraft,
        [id]: allocationSplitFor(total, mode),
      },
    });
  }

  function setCustomAllocationSplit(id: string, total: number, cutoff1Amount: string) {
    setSplitDraftState({
      month: selectedMonth,
      values: {
        ...splitDraft,
        [id]: normalizeCustomAllocationSplit(total, cutoff1Amount),
      },
    });
  }

  function toggleCategoryExpansion(id: string) {
    setExpandedCategories((expanded) => {
      const next = new Set(expanded);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSplitDetails(id: string) {
    setOpenSplitDetails((open) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleCategoryDoubleTap(id: string, expandable: boolean, event: React.MouseEvent<HTMLTableCellElement>) {
    if (!expandable) return;
    const now = event.timeStamp;
    if (lastCategoryTapRef.current.id === id && now - lastCategoryTapRef.current.at <= 450) {
      lastCategoryTapRef.current = { id: "", at: 0 };
      toggleCategoryExpansion(id);
      return;
    }
    lastCategoryTapRef.current = { id, at: now };
  }

  function splitRowsForSave() {
    return [
      ...data.categories.map((category) => ({
        kind: "category",
        item_id: category.id,
        ...effectiveSplitDraft[`category:${category.id}`],
      })),
      ...activeCards
        .filter((card) => (Number(cardAllocationDraft[card.id]) || 0) > 0)
        .map((card) => ({
          kind: "card",
          item_id: card.id,
          ...effectiveSplitDraft[`card:${card.id}`],
        })),
      ...subcategoryDrafts
        .filter((subcategory) => (Number(subcategory.allocation) || 0) > 0)
        .map((subcategory) => ({
          kind: "subcategory",
          item_id: subcategory.id,
          ...effectiveSplitDraft[`subcategory:${subcategory.id}`],
        })),
    ].map((row) => ({
      ...row,
      split_mode: row.splitMode,
      cutoff_1_amount: Number(row.cutoff1Amount),
      cutoff_2_amount: Number(row.cutoff2Amount),
    }));
  }

  async function savePlan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (planSaveInFlight.current) return;
    if (isHistorical) {
      setError(isClosed ? "Closed budget plans are read-only." : "Historical budget plans are read-only.");
      return;
    }
    if (allocationTotal > currentIncome) {
      setError("Allocation exceeds available income.");
      return;
    }
    if (cardAllocationsExceedParent(creditCardAllocation, cardAllocationDraft)) {
      setError("Card sub-allocations cannot exceed the Credit Cards category budget.");
      return;
    }
    if (hasInvalidSubcategoryAllocations) {
      setError("Subcategory allocations cannot exceed their parent category budget.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save monthly budget plans right now. Please try again later.");
      return;
    }
    planSaveInFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const { error: saveError } = await supabase.rpc("save_budget_plan", {
        p_month: `${selectedMonth}-01`,
        p_currency: planCurrency,
        p_notes: planNotes.trim(),
        p_starting_amount_mode: startingAmountMode,
        p_allocations: data.categories.map((category) => ({
          category_id: category.id,
          amount: Number(effectiveAllocationDraft[category.id]) || 0,
        })),
        p_card_allocations: activeCards.map((card) => ({
          card_id: card.id,
          amount: Number(cardAllocationDraft[card.id]) || 0,
        })),
        p_subcategories: subcategoryDrafts.map((subcategory) => ({
          id: subcategory.id,
          category_id: subcategory.categoryId,
          name: subcategory.name,
        })),
        p_subcategory_allocations: subcategoryDrafts.map((subcategory) => ({
          category_id: subcategory.categoryId,
          subcategory_id: subcategory.id,
          amount: Number(subcategory.allocation) || 0,
        })),
      });
      if (saveError) {
        setError(saveError.message);
      } else {
        const { error: cutoffError } = await supabase.rpc("save_budget_cutoff_plan", {
          p_month: `${selectedMonth}-01`,
          p_cutoffs: normalizePaydayCutoffs(paydayCutoffs),
          p_splits: splitRowsForSave(),
        });
        if (cutoffError) {
          setError(cutoffError.message);
          return;
        }
        await onRefresh();
        setAllocationDraftState({ month: "", values: {} });
        setCardAllocationDraftState({ month: "", values: {} });
        setSubcategoryDraftState({ month: "", values: [] });
        setCreatingSubcategoryFor(null);
        setEditingSubcategoryId(null);
        setPlanNotesState({ month: "", value: "" });
        setPlanModeDraftState({ month: "", value: "carry_forward" });
        setSplitDraftState({ month: "", values: {} });
        setPaydayDraftState({ month: "", values: [] });
        showMessage(`${monthName(selectedMonth)} budget plan saved.`);
      }
    } catch {
      setError("The monthly budget plan could not be saved. Your changes are still here.");
    } finally {
      planSaveInFlight.current = false;
      setSaving(false);
    }
  }

  function discardPlanChanges() {
    setAllocationDraftState({ month: "", values: {} });
    setCardAllocationDraftState({ month: "", values: {} });
    setSubcategoryDraftState({ month: "", values: [] });
    setCreatingSubcategoryFor(null);
    setEditingSubcategoryId(null);
    setNewSubcategoryDraft({ name: "", allocation: "" });
    setPlanNotesState({ month: "", value: "" });
    setPlanModeDraftState({ month: "", value: "carry_forward" });
    setSplitDraftState({ month: "", values: {} });
    setPaydayDraftState({ month: "", values: [] });
    setError("");
  }

  async function closeBudget() {
    if (closingBudget || !selectedPlan || selectedPlan.closed_at) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setCloseBudgetError("We can't close this budget right now. Please try again later.");
      return;
    }
    setClosingBudget(true);
    setCloseBudgetError("");
    const { error: closeError } = await supabase.rpc("close_budget_period", {
      p_plan_id: selectedPlan.id,
    });
    if (closeError) {
      setCloseBudgetError(closeError.message);
      setClosingBudget(false);
      return;
    }
    const nextPeriod = nextBudgetPeriod(
      selectedPlan.period_end_date ?? selectedPlan.plan_month,
      (selectedPlan.frequency as "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly") ?? "monthly",
    );
    await onRefresh();
    setShowCloseBudget(false);
    setClosingBudget(false);
    // Show how the month went first; the next budget's setup opens when the recap closes.
    setPendingSetup({
      sourcePlanId: selectedPlan.id,
      period: nextPeriod,
      carryForward: carryUnallocated,
    });
    openRecap(selectedMonth);
  }

  function openBudgetSetup() {
    if (previewMode) return;
    const source = selectedPlan ?? [...data.plans]
      .filter((plan) => plan.plan_month.slice(0, 7) < selectedMonth)
      .sort((left, right) => right.plan_month.localeCompare(left.plan_month))[0];
    const nextPeriod = selectedPlan
      ? nextBudgetPeriod(
          selectedPlan.period_end_date ?? selectedPlan.plan_month,
          (selectedPlan.frequency as "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly") ?? "monthly",
        )
      : budgetPeriodDefaults(selectedMonth);
    setSetup({
      sourcePlanId: source?.id,
      period: nextPeriod,
      carryForward: Boolean(source && !source.closed_at ? false : carryUnallocated),
    });
  }

  const displayIncome = isHistorical ? actuals.income : currentIncome;
  const displayUnallocated = roundMoney(displayIncome - allocationTotal);
  const summary = budgetSummary(displayIncome, effectiveAllocationDraft);
  const monthlySourceRows = data.incomeSources.map((source) => ({
    source,
    monthlyAmount: monthlyIncomeAmount(Number(source.amount), source.frequency),
  }));
  const planIncomeDistribution = selectedPlan
    ? data.incomeSnapshots
        .filter((source) => source.plan_id === selectedPlan.id)
        .map((source) => ({ name: source.source_name, monthlyAmount: Number(source.monthly_amount) }))
    : monthlySourceRows
        .filter(({ source }) => source.active && source.currency === defaultCurrency)
        .map(({ source, monthlyAmount }) => ({ name: source.name, monthlyAmount }));
  const allocationRows = data.categories.map((category) => {
    const loanAllocation = loanAllocationForCategory(category.id, data.loans);
    const categorySubcategories = subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id);
    const syncedCardActuals = category.system_key === "credit_cards"
      ? activeCards.map((card) => cardActualAllocation(card.id, selectedMonth, actuals.currency, data.cardPayments))
      : [];
    const direct = directActual(category, selectedMonth, actuals, selectedExpenseTotals);
    const amounts = categoryAmounts({
      allocation: loanAllocation > 0 ? loanAllocation : allocationDraft[category.id] ?? "",
      actualAllocation: direct,
      subcategories: categorySubcategories,
      subcategoryActualAllocations: Object.fromEntries(
        Object.entries(selectedExpenseTotals.bySubcategory).map(([id, total]) => [id, String(total)]),
      ),
      additionalChildAllocations: category.system_key === "credit_cards"
        ? activeCards.map((card) => cardAllocationDraft[card.id] ?? "0")
        : [],
      additionalChildActualAllocations: [...syncedCardActuals, direct],
      nearLimitPercentage,
    });
    return {
      category,
      amount: amounts.allocation,
      actual: amounts.actualAllocation,
      direct,
      remaining: amounts.remaining,
      status: amounts.status,
      calculatedFromSubcategories: amounts.calculatedFromSubcategories,
      autoTracked: loanAllocation > 0 || category.system_key === "groceries" || category.system_key === "credit_cards",
      loanSynced: loanAllocation > 0,
    };
  });
  const actualSpendingTotal = categoryActualAllocation(
    allocationRows.map((row) => row.actual).concat(selectedExpenseTotals.uncategorized),
  );
  const displayRemaining = roundMoney(displayIncome - actualSpendingTotal);
  const remainingPercentage = displayIncome > 0 ? Math.max(0, displayRemaining / displayIncome * 100) : 0;
  const allocationValues = allocationRows.filter((row) => row.amount > 0).map((row) => ({
    value: row.amount,
    color: row.category.color,
  }));
  const chartStartingAmount = isHistorical && selectedPlan
    ? Number(selectedPlan.starting_amount_snapshot)
    : incomeProjection.startingAmount;
  const chartCarryForward = isHistorical && selectedPlan
    ? Number(selectedPlan.carry_forward_snapshot)
    : incomeProjection.carryForward;
  const chartIncomeDistribution = [
    ...planIncomeDistribution,
    ...(chartStartingAmount > 0
      ? [{ name: "Starting amounts", monthlyAmount: chartStartingAmount }]
      : []),
    ...(displayOneTimeIncome > 0
      ? [{ name: "One-time income", monthlyAmount: displayOneTimeIncome }]
      : []),
    ...(chartCarryForward > 0
      ? [{ name: "Unallocated funds carried forward", monthlyAmount: chartCarryForward }]
      : []),
  ];
  const incomeValues = chartIncomeDistribution.map((row, index) => ({
    value: row.monthlyAmount,
    color: chartColors[index % chartColors.length],
  }));
  const chartMaximum = Math.max(displayIncome, allocationTotal, actualSpendingTotal, Math.max(displayRemaining, 0), 1);
  const planLocked = previewMode || isHistorical;
  const chartTriggerRef = useRef<HTMLButtonElement | null>(null);
  const chartPeriods = [...new Set([selectedMonth, ...data.plans.map((plan) => plan.plan_month.slice(0, 7))])]
    .sort((left, right) => right.localeCompare(left));
  const modalPeriodActuals = chartPeriod === selectedMonth
    ? actuals
    : calculateBudgetActuals({ month: chartPeriod, currency: defaultCurrency, ...data });
  const modalPeriodPlan = data.plans.find((plan) => plan.plan_month.slice(0, 7) === chartPeriod);
  const modalIncomeProjection = projectedPlanIncome({
    month: chartPeriod,
    currency: modalPeriodActuals.currency,
    mode: startingAmountMode,
    plans: data.plans,
    incomeSources: data.incomeSources,
    oneTimeIncome: data.oneTimeIncome,
  });
  const modalDisplayIncome = chartPeriod === selectedMonth
    ? displayIncome
    : modalPeriodPlan
      ? Number(modalPeriodPlan.income_snapshot)
      : modalIncomeProjection.available;
  const modalIncomeDistribution = chartPeriod === selectedMonth
    ? chartIncomeDistribution
    : [
        ...(modalPeriodPlan
          ? data.incomeSnapshots
              .filter((source) => source.plan_id === modalPeriodPlan.id)
              .map((source) => ({ name: source.source_name, monthlyAmount: Number(source.monthly_amount) }))
          : data.incomeSources
              .filter((source) => source.active && source.currency === modalPeriodActuals.currency)
              .map((source) => ({ name: source.name, monthlyAmount: monthlyIncomeAmount(Number(source.amount), source.frequency) }))),
        ...(Number(modalPeriodPlan?.starting_amount_snapshot ?? 0) > 0
          ? [{ name: "Starting amounts", monthlyAmount: Number(modalPeriodPlan?.starting_amount_snapshot) }]
          : []),
        ...(Number(modalPeriodPlan?.one_time_income_snapshot ?? 0) > 0
          ? [{ name: "One-time income", monthlyAmount: Number(modalPeriodPlan?.one_time_income_snapshot) }]
          : []),
        ...(Number(modalPeriodPlan?.carry_forward_snapshot ?? 0) > 0
          ? [{ name: "Unallocated funds carried forward", monthlyAmount: Number(modalPeriodPlan?.carry_forward_snapshot) }]
          : []),
      ];
  const modalExpenseTotals = chartPeriod === selectedMonth
    ? selectedExpenseTotals
    : expenseTotals({
        expenses: data.expenses,
        month: chartPeriod,
        currency: modalPeriodActuals.currency,
        categoryIds: data.categories.map((category) => category.id),
        subcategoryIds: data.subcategories.map((subcategory) => subcategory.id),
      });
  const modalAllocationRows = chartPeriod === selectedMonth
    ? allocationRows.map(({ category, amount, actual }) => ({
        id: category.id,
        name: category.name,
        color: category.color,
        amount,
        actual,
      }))
    : data.categories.map((category) => {
        const savedAllocation = data.allocations.find(
          (row) => row.plan_id === modalPeriodPlan?.id && row.category_id === category.id,
        );
        const modalDirect = directActual(category, chartPeriod, modalPeriodActuals, modalExpenseTotals);
        const categorySubcategories = data.subcategories
          .filter((subcategory) => subcategory.category_id === category.id)
          .map((subcategory) => ({
            id: subcategory.id,
            categoryId: subcategory.category_id,
            name: subcategory.name,
            allocation: String(
              data.subcategoryAllocations.find(
                (row) => row.plan_id === modalPeriodPlan?.id &&
                  row.subcategory_id === subcategory.id,
              )?.amount ?? 0,
            ),
          }));
        const cardIds = category.system_key === "credit_cards"
          ? activeCards.map((card) => card.id)
          : [];
        const amounts = categoryAmounts({
          allocation: Number(savedAllocation?.amount ?? 0),
          actualAllocation: modalDirect,
          subcategories: categorySubcategories,
          subcategoryActualAllocations: Object.fromEntries(
            Object.entries(modalExpenseTotals.bySubcategory).map(([id, total]) => [id, String(total)]),
          ),
          additionalChildAllocations: cardIds.map((id) =>
            data.cardAllocations.find(
              (row) => row.plan_id === modalPeriodPlan?.id && row.card_id === id,
            )?.amount ?? 0,
          ),
          additionalChildActualAllocations: [
            ...cardIds.map((id) =>
              cardActualAllocation(id, chartPeriod, modalPeriodActuals.currency, data.cardPayments),
            ),
            modalDirect,
          ],
          nearLimitPercentage,
        });
        return {
          id: category.id,
          name: category.name,
          color: category.color,
          amount: amounts.allocation,
          actual: amounts.actualAllocation,
        };
      });
  const modalVisibleAllocationRows = modalAllocationRows.filter((row) => row.amount > 0);
  const modalAllocationTotal = roundMoney(modalVisibleAllocationRows.reduce((total, row) => total + row.amount, 0));
  const modalActualSpendingTotal = categoryActualAllocation(
    modalAllocationRows.map((row) => row.actual).concat(modalExpenseTotals.uncategorized),
  );
  const modalCategoryRow = chartCategory === "all"
    ? null
    : modalAllocationRows.find((row) => row.id === chartCategory);
  const modalComparison = {
    income: modalDisplayIncome,
    allocated: modalCategoryRow?.amount ?? modalAllocationTotal,
    actual: modalCategoryRow?.actual ?? modalActualSpendingTotal,
    remaining: 0,
  };
  modalComparison.remaining = roundMoney(
    chartCategory === "all"
      ? modalDisplayIncome - modalActualSpendingTotal
      : modalComparison.allocated - modalComparison.actual,
  );
  const comparisonRows = [
    { name: "Income", amount: modalComparison.income, color: "#1f8a66" },
    { name: "Allocated budget", amount: modalComparison.allocated, color: "#9333ea" },
    { name: "Actual spending", amount: modalComparison.actual, color: "#d97706" },
    { name: "Remaining funds", amount: modalComparison.remaining, color: "#2563eb" },
  ];

  function openExpandedChart(kind: BudgetChartKind, trigger: HTMLButtonElement) {
    chartTriggerRef.current = trigger;
    setChartPeriod(selectedMonth);
    setChartCategory("all");
    setExpandedChart(kind);
  }

  function closeExpandedChart() {
    setExpandedChart(null);
    requestAnimationFrame(() => chartTriggerRef.current?.focus());
  }

  const breakdownTiles = visibleDashboardTiles(dashboardLayout, "breakdown");

  return (
    <div className="page-content budget-content" data-density={dashboardLayout.density}>
      <div className="page-heading budget-heading">
        <div className="budget-heading-copy"><h1>{dashboardGreeting(username)}</h1><p>Your budget plan, income and spending across every module, at a glance.</p></div>
        {budgetTab !== "analytics" && <div className="budget-heading-actions">
          <label className="budget-month-control">Budget month
            <input required type="month" value={selectedMonth} onChange={(event) => { if (event.target.value) setSelectedMonth(event.target.value); }} />
          </label>
          {budgetTab === "expenses" && <button className="button primary" type="button" disabled={previewMode || !expenseCategories.length} onClick={() => openExpense()}><Plus size={15} /> Add expense</button>}
          {budgetTab === "plan" && selectedPlan && isHistorical && <button className="button secondary" type="button" onClick={() => openRecap(selectedMonth)}>View recap</button>}
          {budgetTab === "plan" && (selectedPlan && selectedMonth === currentDate.slice(0, 7) && !selectedPlan.closed_at
            ? <button className="button primary" type="button" disabled={previewMode || loading || hasUnsavedChanges} onClick={() => {
                setCloseBudgetError("");
                setCarryUnallocated(true);
                setShowCloseBudget(true);
              }}><Archive size={15} /> Close &amp; start next budget</button>
            : !previewMode && (!selectedPlan || selectedPlan.closed_at)
              ? <button className="button primary" type="button" disabled={loading} onClick={openBudgetSetup}><Plus size={15} /> {selectedPlan ? "Set up next budget" : "Create budget"}</button>
              : null)}
        </div>}
      </div>
      <nav className="budget-tab-bar" aria-label="Budget sections">
        <button type="button" className={budgetTab === "plan" ? "active" : ""} onClick={() => { setBudgetTab("plan"); window.history.replaceState(null, "", window.location.pathname); }}><WalletCards size={14} /> Budget Plan</button>
        <button type="button" className={budgetTab === "expenses" ? "active" : ""} onClick={() => { setBudgetTab("expenses"); window.history.replaceState(null, "", `${window.location.pathname}?tab=expenses`); }}><ReceiptText size={14} /> Expenses</button>
        <button type="button" className={budgetTab === "analytics" ? "active" : ""} onClick={() => { setBudgetTab("analytics"); window.history.replaceState(null, "", `${window.location.pathname}?tab=analytics`); }}><TrendingUp size={14} /> Debt Snowball / Analytics</button>
      </nav>
      {previewMode && <div className="budget-info" role="status">Sign in to save monthly budget plans.</div>}
      {loading && <section className="panel budget-loading"><span className="spinner" />Loading budget data…</section>}
      {dataError && <div className="budget-error" role="alert">{dataError}</div>}
      {error && <div className="toast toast-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}
      {notice && !error && <div className="toast" role="status"><Check size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14} /></button></div>}
      {isHistorical && selectedPlan && <div className="budget-info" role="status">{monthName(selectedMonth)} is {isClosed ? "closed" : "a saved historical plan"}. Its income and allocations cannot be changed.</div>}

      {legacyImport && legacyImport.rows.length > 0 && !loading && !dataError && <div className="budget-info legacy-import-banner"><span><strong>Move your saved spending to your account.</strong> Actual Spent amounts you typed before are only in this browser and are not counted until you move them.</span><button className="button secondary small" type="button" onClick={() => setShowLegacyImport(true)}>Review and move</button></div>}

      {budgetTab === "expenses" && <ExpenseList
        month={selectedMonth}
        expenses={data.expenses}
        categories={data.categories}
        subcategories={data.subcategories}
        disabled={previewMode}
        onEdit={editExpense}
        onDeleted={async (message) => {
          await onRefresh();
          showMessage(message);
        }}
      />}

      {budgetTab === "plan" && <>
      {(() => {
        const showChecklist = !previewMode && !loading && !onboardingHidden;
        const tiles: Record<string, ReactNode> = {
          "getting-started": <GettingStarted key="getting-started" steps={gettingStartedSteps} onHide={hideOnboarding} onAction={runOnboardingAction} />,
          "health-score": <HealthScoreCard key="health-score" health={highlights.health} />,
          insights: <InsightsCard key="insights" insights={highlights.insights} hasPlan={Boolean(selectedPlan)} onShowRecap={!previewMode && hasLastMonthPlan ? () => openRecap(lastMonth) : undefined} />,
        };
        const order = visibleDashboardTiles(dashboardLayout, "highlights").filter((id) => id !== "getting-started" || showChecklist);
        return <DashboardTileGrid className="budget-highlights-grid" label="Highlights" order={order} tiles={tiles} />;
      })()}
      {(() => {
        const tiles: Record<string, ReactNode> = {
          "available-income": <BudgetMetric
          key="available-income"
          theme="income"
          icon={WalletCards}
          label="Available Income"
          value={money(summary.availableIncome, actuals.currency)}
          badge="+100% total"
          subtitle={`Total monthly earnings • ${planIncomeDistribution.length} ${planIncomeDistribution.length === 1 ? "source" : "sources"}`}
        />,
          "remaining-funds": <BudgetMetric
          key="remaining-funds"
          theme="remaining"
          icon={PiggyBank}
          label="Remaining Funds"
          value={money(displayRemaining, actuals.currency)}
          badge={displayRemaining < 0 ? "Overspent" : `${remainingPercentage.toFixed(1)}% left`}
          subtitle={`After spending • ${remainingPercentage.toFixed(1)}% of income`}
          over={displayRemaining < 0}
        />,
          "unallocated-income": <BudgetMetric
          key="unallocated-income"
          theme="unallocated"
          icon={Scale}
          label="Unallocated Income"
          value={money(summary.unallocatedIncome, actuals.currency)}
          badge={`${displayIncome > 0 ? Math.max(0, displayUnallocated / displayIncome * 100).toFixed(1) : "0.0"}% unallocated`}
          subtitle={`Unassigned funds • ${displayIncome > 0 ? Math.max(0, displayUnallocated / displayIncome * 100).toFixed(1) : "0.0"}% left to plan`}
          over={summary.unallocatedIncome < 0}
        />,
          "actual-spending": <BudgetMetric
          key="actual-spending"
          theme="spending"
          icon={ReceiptText}
          label="Actual Spending"
          value={money(actualSpendingTotal, actuals.currency)}
          badge={`${allocationTotal > 0 ? actualSpendingTotal / allocationTotal * 100 > 999 ? "999+" : (actualSpendingTotal / allocationTotal * 100).toFixed(1) : "0.0"}% spent`}
          subtitle={`Recorded expenses • ${allocationTotal > 0 ? (actualSpendingTotal / allocationTotal * 100).toFixed(1) : "0.0"}% of allocated`}
        />,
        };
        return <DashboardTileGrid className="budget-summary-grid" label="Monthly budget summary" order={visibleDashboardTiles(dashboardLayout, "summary")} tiles={tiles} />;
      })()}

      {(() => {
        const tiles: Record<string, ReactNode> = {
          "income-distribution": <ChartCard key="income-distribution" title="Income distribution" empty={!chartIncomeDistribution.length} onExpand={(trigger) => openExpandedChart("income-distribution", trigger)}>
          <div className="budget-chart-content"><div className="budget-pie" role="img" aria-label={`Income distribution totaling ${money(displayIncome, actuals.currency)}`} style={{ background: gradient(incomeValues) }} /><div className="budget-chart-legend"><strong className="budget-chart-total">{money(displayIncome, actuals.currency)}</strong>{chartIncomeDistribution.map((source, index) => <span key={`${source.name}-${index}`}><i style={{ background: chartColors[index % chartColors.length] }} />{source.name}<strong>{money(source.monthlyAmount, actuals.currency)}</strong></span>)}</div></div>
        </ChartCard>,
          "budget-allocation": <ChartCard key="budget-allocation" title="Budget allocation" empty={!allocationValues.length} onExpand={(trigger) => openExpandedChart("budget-allocation", trigger)}>
          <div className="budget-chart-content"><div className="budget-donut" style={{ background: gradient(allocationValues) }}><span>{money(allocationTotal, actuals.currency)}</span></div><div className="budget-chart-legend">{allocationRows.filter((row) => row.amount > 0).map(({ category, amount }) => <span key={category.id}><i style={{ background: category.color }} />{category.name}<strong>{money(amount, actuals.currency)}</strong></span>)}</div></div>
        </ChartCard>,
          "income-vs-budget": <ChartCard key="income-vs-budget" title="Income vs budget" empty={!displayIncome && !allocationTotal && !actualSpendingTotal} onExpand={(trigger) => openExpandedChart("income-vs-budget", trigger)}>
          <div className="budget-bar-chart">{[
            ["Income", displayIncome, "#1f8a66"],
            ["Allocated budget", allocationTotal, "#9333ea"],
            ["Actual spending", actualSpendingTotal, "#d97706"],
            ["Remaining funds", Math.max(displayRemaining, 0), "#2563eb"],
          ].map(([label, amount, color]) => <div className="budget-bar-row" key={String(label)}><span>{label}</span><div><i style={{ width: `${Math.min(100, Number(amount) / chartMaximum * 100)}%`, background: String(color) }} /></div><strong>{money(Number(amount), actuals.currency)}</strong></div>)}</div>
        </ChartCard>,
        };
        return <DashboardTileGrid className="budget-charts-grid" label="Budget charts" order={visibleDashboardTiles(dashboardLayout, "charts")} tiles={tiles} />;
      })()}

      {breakdownTiles.length === 0 && <div className="budget-plan-actions"><button type="button" className="button secondary small" disabled={planLocked} onClick={() => setShowPaydayManager(true)}>Manage Paydays</button><CustomizeViewButton open={layoutDraft !== null} onClick={() => setLayoutDraft(layoutDraft ? null : savedLayout)} /></div>}
      {breakdownTiles.length > 0 && <div className="budget-main-grid">
        <section className="panel budget-section budget-allocation-panel">
          <div className="panel-heading"><div><div className="section-title"><WalletCards size={18} /><h2>Category Budget</h2></div><p>Set allocations and see logged spending together for {monthName(selectedMonth)}.</p></div><div className="budget-category-header-actions"><button type="button" className="button secondary small budget-toolbar-add-expense" disabled={previewMode || !expenseCategories.length} onClick={() => openExpense()}><Plus size={14} /> Add expense</button><button id="add-budget-category" className="button secondary small" disabled={previewMode} onClick={() => { setCategoryDraft(createCategoryDraft()); setShowCategoryForm(true); }}><Plus size={14} /> Add category</button><button type="button" className="button secondary small" disabled={planLocked} onClick={() => setShowPaydayManager(true)}>Manage Paydays</button><CustomizeViewButton open={layoutDraft !== null} onClick={() => setLayoutDraft(layoutDraft ? null : savedLayout)} /><button className="button secondary small danger-text" type="button" disabled={previewMode || !data.categories.some((category) => !category.system_key)} onClick={(event) => requestDeleteAllCustomCategories(event.currentTarget)}><Trash2 size={14} /> Delete all custom</button></div></div>
          <form onSubmit={(event) => void savePlan(event)}>
            {(() => {
              const tiles: Record<string, ReactNode> = {
            "cutoff-split": <section key="cutoff-split" className="budget-cutoff-overview" aria-label="Payday cutoff cash flow">
              <CutoffOverviewCard
                title="All Month"
                subtitle="Full-month cash flow"
                view="all"
                currency={actuals.currency}
                income={displayIncome}
                allocated={allocationTotal}
              />
              <CutoffOverviewCard
                title={paydayCutoffs[0].label}
                subtitle={currencyIncomeSources.filter((source) => paydayCutoffs[0].incomeSourceIds.includes(source.id)).map((source) => source.name).join(" · ") || "50% of unassigned income"}
                view="cutoff_1"
                currency={actuals.currency}
                income={cutoffIncomes.cutoff1}
                allocated={cutoffTotals.cutoff1}
              />
              <CutoffOverviewCard
                title={paydayCutoffs[1].label}
                subtitle={currencyIncomeSources.filter((source) => paydayCutoffs[1].incomeSourceIds.includes(source.id)).map((source) => source.name).join(" · ") || "50% of unassigned income"}
                view="cutoff_2"
                currency={actuals.currency}
                income={cutoffIncomes.cutoff2}
                allocated={cutoffTotals.cutoff2}
              />
            </section>,
            "starting-amount": <label key="starting-amount" className="form-field budget-starting-mode">Starting amount behavior
              <select value={startingAmountMode} disabled={planLocked} onChange={(event) => setPlanModeDraftState({ month: selectedMonth, value: event.target.value as StartingAmountMode })}>
                <option value="carry_forward">Carry forward unallocated funds (default)</option>
                <option value="reset_monthly">Add starting amounts again every month</option>
              </select>
              <small>{startingAmountMode === "carry_forward" ? "The previous plan's unallocated balance is added to this month's recurring income." : "Each enabled source's starting amount is added again; no prior balance is carried forward."}</small>
            </label>,
            "category-budget": <Fragment key="category-budget">
            <div className="budget-category-table-wrap">
              <table className="budget-category-table">
                <caption className="sr-only">Editable category allocations for {monthName(selectedMonth)}</caption>
                <thead><tr><th scope="col">Category / Subcategory</th><th scope="col" className="budget-money-cell">Total Allocated</th><th scope="col" className="budget-money-cell cutoff-1-column">1st Cutoff Split</th><th scope="col" className="budget-money-cell cutoff-2-column">2nd Cutoff Split</th><th scope="col">Split Mode</th><th scope="col" className="budget-money-cell">Used / Actual</th><th scope="col" className="budget-money-cell">Remaining</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
                <tbody>
                  {allocationRows.map(({ category, amount, actual, direct, remaining, status, calculatedFromSubcategories, autoTracked, loanSynced }) => {
                    const categoryHasCardChildren = category.system_key === "credit_cards";
                    const hasSubcategories = calculatedFromSubcategories || categoryHasCardChildren;
                    const showDirectActual = calculatedFromSubcategories && direct > 0;
                    const categorySplit = effectiveSplitDraft[`category:${category.id}`] ?? allocationSplitFor(amount);
                    return (
                    <Fragment key={category.id}>
                      <tr className={`budget-category-row-card${expandedCategories.has(category.id) ? " is-expanded" : ""}${openSplitDetails.has(category.id) ? " splits-open" : ""}`}>
                        <td data-label="Category" className={`budget-category-cell${hasSubcategories ? " expandable" : ""}`} onClick={(event) => handleCategoryDoubleTap(category.id, hasSubcategories, event)}>
                          <div className="budget-health-category">
                            <span className="budget-category-mark" style={{ color: category.color, backgroundColor: `${category.color}18` }}><IconForCategory name={category.icon} /></span>
                            <span className="budget-category-copy">
                              <span className="budget-category-title">{category.name}</span>
                              <span className={`budget-status budget-status-inline ${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span>
                              <span className="budget-category-badges">
                                {calculatedFromSubcategories && <span className="budget-subcategory-badge">From subcategories</span>}
                                {autoTracked && <span className="budget-auto-badge">Auto-tracked</span>}
                                {loanSynced && <span className="budget-loan-badge"><Check size={10} /> Synced from Loans</span>}
                              </span>
                              {category.notes && <small>{category.notes}</small>}
                            </span>
                          </div>
                        </td>
                        <td data-label="Allocated" className="budget-money-cell">
                          {calculatedFromSubcategories && !loanSynced
                            ? <span className="budget-calculated-value">{money(amount, actuals.currency)}</span>
                            : loanSynced
                              ? <span className="budget-synced-loan-value">{money(amount, actuals.currency)}</span>
                            : <><label className="sr-only" htmlFor={`allocation-${category.id}`}>{category.name} allocated</label>
                              <AllocationInput currency={actuals.currency} id={`allocation-${category.id}`} aria-describedby={hasInvalidSubcategoryAllocations ? "subcategory-allocation-error" : cardAllocationsExceedParent(creditCardAllocation, cardAllocationDraft) && category.system_key === "credit_cards" ? "card-allocation-error" : undefined} value={allocationDraft[category.id] ?? ""} disabled={planLocked} placeholder="0.00" onChange={(event) => {
                                const value = event.target.value;
                                if (isValidAllocationInput(value)) {
                                  setAllocationDraftState({ month: selectedMonth, values: { ...allocationDraft, [category.id]: value } });
                                }
                              }} /></>}
                        </td>
                        <td data-label="1st Cutoff Split" className="budget-money-cell cutoff-1-column"><button type="button" className="budget-split-amount" disabled={planLocked || hasSubcategories} onClick={() => setSplitEditor({ id: `category:${category.id}`, label: category.name, total: amount })}>{money(Number(categorySplit.cutoff1Amount), actuals.currency)}</button></td>
                        <td data-label="2nd Cutoff Split" className="budget-money-cell cutoff-2-column"><button type="button" className="budget-split-amount" disabled={planLocked || hasSubcategories} onClick={() => setSplitEditor({ id: `category:${category.id}`, label: category.name, total: amount })}>{money(Number(categorySplit.cutoff2Amount), actuals.currency)}</button></td>
                        <td data-label="Split Mode">{hasSubcategories ? <span className="budget-calculated-value">From items</span> : <select
                          className="budget-split-select"
                          aria-label={`Split mode for ${category.name}`}
                          disabled={planLocked}
                          value={categorySplit.splitMode}
                          onChange={(event) => {
                            const mode = event.target.value as AllocationSplitMode;
                            if (mode === "CUSTOM") setSplitEditor({ id: `category:${category.id}`, label: category.name, total: amount });
                            else setAllocationSplit(`category:${category.id}`, amount, mode);
                          }}
                        ><option value="FULL_1ST">100% 1st</option><option value="FULL_2ND">100% 2nd</option><option value="SPLIT_50_50">50 / 50</option><option value="CUSTOM">Custom</option></select>}</td>
                        <td data-label="Actual Spent" className="budget-money-cell"><span className="budget-actual-value">
                          <span className={calculatedFromSubcategories || loanSynced ? "budget-calculated-value budget-synced-actual-value" : undefined}>{money(actual, actuals.currency)}{loanSynced && <small><Check size={10} /> Synced from Loans</small>}</span>
                          {acceptsExpenses(category) && <button className="icon-button" type="button" disabled={previewMode} aria-label={`Add expense for ${category.name}`} title="Add expense" onClick={() => openExpense(category.id)}><Plus size={14} /></button>}
                        </span></td>
                        <td data-label="Remaining" className={`budget-money-cell${remaining < 0 ? " budget-over-limit" : ""}${calculatedFromSubcategories ? " budget-calculated-money" : ""}`}>{money(remaining, actuals.currency)}</td>
                        <td data-label="Status"><span className={`budget-status ${status.toLowerCase().replaceAll(" ", "-")}`}>{status}</span></td>
                        <td data-label="Actions" className="budget-category-actions">
                          <button className="icon-button" type="button" aria-label={`${expandedCategories.has(category.id) ? "Collapse" : "Expand"} ${category.name} allocations`} aria-expanded={expandedCategories.has(category.id)} aria-controls={`category-allocations-${category.id}`} onClick={() => toggleCategoryExpansion(category.id)}>{expandedCategories.has(category.id) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
                          <button className="icon-button budget-category-edit" disabled={previewMode} type="button" aria-label={`Edit ${category.name}`} onClick={() => { setCategoryDraft(createCategoryDraft(category)); setShowCategoryForm(true); }}><PencilLine size={14} /></button>
                          <button className="icon-button danger-text" disabled={previewMode} type="button" aria-label={`Delete ${category.name}`} title={`Delete ${category.name}`} onClick={(event) => { categoryDeleteFocusRef.current = event.currentTarget; setCategoryDeleteError(""); setDeleteCategoryTarget([category]); }}><Trash2 size={14} /></button>
                        </td>
                        <td className="budget-split-toggle-cell">
                          <button type="button" className="budget-split-toggle" aria-expanded={openSplitDetails.has(category.id)} onClick={() => toggleSplitDetails(category.id)}>{openSplitDetails.has(category.id) ? "Hide cutoff splits" : `Cutoff splits (${hasSubcategories ? "From items" : splitModeLabels[categorySplit.splitMode]})`}{openSplitDetails.has(category.id) ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}</button>
                          <span>{money(Number(categorySplit.cutoff1Amount), actuals.currency)} / {money(Number(categorySplit.cutoff2Amount), actuals.currency)}</span>
                        </td>
                      </tr>
                      {expandedCategories.has(category.id) && <Fragment>
                        {(() => {
                          const categoryChildren = subcategoryDrafts.filter((row) => row.categoryId === category.id);
                          const childAmounts = categoryChildren.map((row) => row.allocation);
                          if (category.system_key === "credit_cards") childAmounts.push(...activeCards.map((card) => cardAllocationDraft[card.id] ?? "0"));
                          const assignment = subcategoryAssignment(amount, childAmounts);
                          const invalid = assignment.leftToAssign < 0;
                          return <tr id={`category-allocations-${category.id}`} className={`budget-subcategory-summary${invalid ? " invalid" : ""}`}>
                            <td colSpan={9}>{calculatedFromSubcategories
                              ? <div className="budget-subcategory-rollup-copy"><strong>{category.name} subcategories</strong><span>Edit subcategory amounts to update the {category.name} totals.</span></div>
                              : <><div><strong>{category.name} subcategories</strong><span>Assigned {money(assignment.assignedAmount, actuals.currency)} of {money(assignment.parentAllocation, actuals.currency)}</span><span className={invalid ? "budget-over-limit" : ""}>{money(Math.max(0, assignment.leftToAssign), actuals.currency)} left to assign</span></div>{invalid && <p role="alert">Subcategories total {money(assignment.assignedAmount, actuals.currency)}, which exceeds the {category.name} allocation by {money(-assignment.leftToAssign, actuals.currency)}.</p>}</>}<button id={`add-subcategory-${category.id}`} className="text-button" type="button" disabled={planLocked || creatingSubcategoryFor !== null} onClick={() => { setCreatingSubcategoryFor(category.id); setNewSubcategoryDraft({ name: "", allocation: "" }); setError(""); }}><Plus size={13} /> Add subcategory</button></td>
                          </tr>;
                        })()}
                        {showDirectActual && <tr className="budget-subcategory-summary budget-direct-actual"><td colSpan={9}><div><strong>Not in a subcategory</strong><span>{money(direct, actuals.currency)} spent{category.system_key === "groceries" && actuals.grocerySpend > 0 ? `, including ${money(actuals.grocerySpend, actuals.currency)} from grocery carts` : ""}</span></div></td></tr>}
                        {category.system_key === "credit_cards" && activeCards.map((card) => {
                          const cardAllocation = Number(cardAllocationDraft[card.id]) || 0;
                          const cardActual = cardActualAllocation(card.id, selectedMonth, actuals.currency, data.cardPayments);
                          const cardSplit = effectiveSplitDraft[`card:${card.id}`] ?? allocationSplitFor(cardAllocation);
                          return <tr className="budget-subcategory-row" key={`card-${card.id}`}><td data-label="Category / Subcategory"><span className="budget-subcategory-name">{card.name}<small>Credit card</small></span></td><td data-label="Allocation" className="budget-money-cell"><AllocationInput currency={actuals.currency} aria-label={`${card.name} sub-allocation`} disabled={planLocked} value={cardAllocationDraft[card.id] ?? ""} placeholder="0.00" onChange={(event) => { const value = event.target.value; if (isValidAllocationInput(value)) setCardAllocationDraftState({ month: selectedMonth, values: { ...cardAllocationDraft, [card.id]: value } }); }} /></td><td data-label="1st Cutoff Split" className="budget-money-cell cutoff-1-column"><button type="button" className="budget-split-amount" disabled={planLocked} onClick={() => setSplitEditor({ id: `card:${card.id}`, label: card.name, total: cardAllocation })}>{money(Number(cardSplit.cutoff1Amount), actuals.currency)}</button></td><td data-label="2nd Cutoff Split" className="budget-money-cell cutoff-2-column"><button type="button" className="budget-split-amount" disabled={planLocked} onClick={() => setSplitEditor({ id: `card:${card.id}`, label: card.name, total: cardAllocation })}>{money(Number(cardSplit.cutoff2Amount), actuals.currency)}</button></td><td data-label="Split Mode"><select className="budget-split-select" aria-label={`Split mode for ${card.name}`} disabled={planLocked} value={cardSplit.splitMode} onChange={(event) => { const mode = event.target.value as AllocationSplitMode; if (mode === "CUSTOM") setSplitEditor({ id: `card:${card.id}`, label: card.name, total: cardAllocation }); else setAllocationSplit(`card:${card.id}`, cardAllocation, mode); }}><option value="FULL_1ST">100% 1st</option><option value="FULL_2ND">100% 2nd</option><option value="SPLIT_50_50">50 / 50</option><option value="CUSTOM">Custom</option></select></td><td data-label="Actual Spent" className="budget-money-cell budget-synced-actual"><span>{money(cardActual, actuals.currency)}</span><small><Check size={11} /> Synced from Cards</small></td><td data-label="Remaining" className={`budget-money-cell${cardActual > cardAllocation ? " budget-over-limit" : ""}`}>{money(cardAllocation - cardActual, actuals.currency)}</td><td data-label="Status">—</td><td data-label="Actions" /></tr>;
                        })}
                        {subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id).map((subcategory) => {
                          const isEditing = editingSubcategoryId === subcategory.id;
                          const editError = validateSubcategoryDraft({ name: editingSubcategoryDraft.name, allocation: editingSubcategoryDraft.allocation, rows: subcategoryDrafts, categoryId: category.id, excludeId: subcategory.id });
                          const editInvalid = Boolean(editError);
                          const subcategorySplit = effectiveSplitDraft[`subcategory:${subcategory.id}`] ?? allocationSplitFor(subcategory.allocation);
                          const subcategoryActual = selectedExpenseTotals.bySubcategory[subcategory.id] ?? 0;
                          const subcategoryRemaining = roundMoney((Number(subcategory.allocation) || 0) - subcategoryActual);
                          const isSavedSubcategory = data.subcategories.some((row) => row.id === subcategory.id);
                          return <tr className={`budget-subcategory-row${isEditing ? " editing" : ""}`} key={subcategory.id}>
                            <td data-label="Category / Subcategory">{isEditing ? <label className="budget-subcategory-name-input"><span className="sr-only">Subcategory name</span><input aria-label={`Edit ${subcategory.name} name`} maxLength={80} value={editingSubcategoryDraft.name} onChange={(event) => setEditingSubcategoryDraft({ ...editingSubcategoryDraft, name: event.target.value })} /></label> : <span className="budget-subcategory-name">{subcategory.name}</span>}</td>
                            <td data-label="Allocation" className="budget-money-cell"><AllocationInput currency={actuals.currency} aria-label={`Edit ${subcategory.name} allocation`} disabled={planLocked} value={subcategory.allocation} onChange={(event) => {
                              const value = event.target.value;
                              if (isValidAllocationInput(value)) {
                                setSubcategoryDraftState({
                                  month: selectedMonth,
                                  values: subcategoryDrafts.map((row) => row.id === subcategory.id ? { ...row, allocation: value } : row),
                                });
                                if (isEditing) setEditingSubcategoryDraft((draft) => ({ ...draft, allocation: value }));
                              }
                            }} /></td>
                            <td data-label="1st Cutoff Split" className="budget-money-cell cutoff-1-column"><button type="button" className="budget-split-amount" disabled={planLocked} onClick={() => setSplitEditor({ id: `subcategory:${subcategory.id}`, label: subcategory.name, total: Number(subcategory.allocation) || 0 })}>{money(Number(subcategorySplit.cutoff1Amount), actuals.currency)}</button></td>
                            <td data-label="2nd Cutoff Split" className="budget-money-cell cutoff-2-column"><button type="button" className="budget-split-amount" disabled={planLocked} onClick={() => setSplitEditor({ id: `subcategory:${subcategory.id}`, label: subcategory.name, total: Number(subcategory.allocation) || 0 })}>{money(Number(subcategorySplit.cutoff2Amount), actuals.currency)}</button></td>
                            <td data-label="Split Mode"><select className="budget-split-select" aria-label={`Split mode for ${subcategory.name}`} disabled={planLocked} value={subcategorySplit.splitMode} onChange={(event) => { const mode = event.target.value as AllocationSplitMode; if (mode === "CUSTOM") setSplitEditor({ id: `subcategory:${subcategory.id}`, label: subcategory.name, total: Number(subcategory.allocation) || 0 }); else setAllocationSplit(`subcategory:${subcategory.id}`, Number(subcategory.allocation) || 0, mode); }}><option value="FULL_1ST">100% 1st</option><option value="FULL_2ND">100% 2nd</option><option value="SPLIT_50_50">50 / 50</option><option value="CUSTOM">Custom</option></select></td>
                            <td data-label="Actual Spent" className="budget-money-cell"><span className="budget-actual-value">
                              <span>{money(subcategoryActual, actuals.currency)}</span>
                              {acceptsExpenses(category) && <button className="icon-button" type="button" disabled={previewMode || !isSavedSubcategory} aria-label={`Add expense for ${subcategory.name}`} title={isSavedSubcategory ? "Add expense" : "Save the plan before adding expenses here"} onClick={() => openExpense(category.id, subcategory.id)}><Plus size={14} /></button>}
                            </span></td><td data-label="Remaining" className={`budget-money-cell${subcategoryRemaining < 0 ? " budget-over-limit" : ""}`}>{money(subcategoryRemaining, actuals.currency)}</td><td data-label="Status" hidden={isEditing}>—</td>
                            <td data-label="Actions" className="budget-category-actions" colSpan={isEditing ? 2 : undefined}>{isEditing ? <><div className="budget-row-buttons"><button className="button secondary small" type="button" onClick={() => setEditingSubcategoryId(null)}>Cancel</button><button className="button primary small" type="button" disabled={editInvalid} onClick={() => applySubcategoryEdit(category, subcategory)}>Apply Changes</button></div>{editInvalid && <small className="budget-inline-error" role="alert">{editError}</small>}</> : <><button className="icon-button" type="button" disabled={planLocked || editingSubcategoryId !== null || creatingSubcategoryFor !== null} aria-label={`Edit ${subcategory.name}`} onClick={() => beginEditingSubcategory(subcategory)}><PencilLine size={14} /></button>                            <button className="icon-button danger-text" type="button" disabled={planLocked} aria-label={`Delete ${subcategory.name}`} onClick={() => setDeleteSubcategoryTarget({ row: subcategory, parentCategoryId: category.id, parentName: category.name })}><Trash2 size={14} /></button></>}</td>
                          </tr>;
                        })}
                        {creatingSubcategoryFor === category.id && (() => {
                          const createError = validateSubcategoryDraft({ name: newSubcategoryDraft.name, allocation: newSubcategoryDraft.allocation, rows: subcategoryDrafts, categoryId: category.id });
                          const invalid = Boolean(createError);
                          return <tr className="budget-subcategory-row editing"><td data-label="Category / Subcategory"><label className="budget-subcategory-name-input"><span className="sr-only">New subcategory name</span><input autoFocus aria-label={`New subcategory name for ${category.name}`} maxLength={80} value={newSubcategoryDraft.name} onChange={(event) => setNewSubcategoryDraft({ ...newSubcategoryDraft, name: event.target.value })} placeholder="Subcategory name" /></label></td><td data-label="Allocation" className="budget-money-cell"><AllocationInput currency={actuals.currency} aria-label={`New subcategory allocation for ${category.name}`} value={newSubcategoryDraft.allocation} onChange={(event) => { if (isValidAllocationInput(event.target.value)) setNewSubcategoryDraft({ ...newSubcategoryDraft, allocation: event.target.value }); }} placeholder="0.00" /></td><td data-label="1st Cutoff Split">100% on save</td><td data-label="2nd Cutoff Split">₱0.00</td><td data-label="Split Mode">1st</td><td data-label="Actual Spent" className="budget-money-cell">—</td><td data-label="Remaining" className="budget-money-cell">—</td><td data-label="Status" hidden>—</td><td data-label="Actions" className="budget-category-actions" colSpan={2}><div className="budget-row-buttons"><button className="button secondary small" type="button" onClick={() => { setCreatingSubcategoryFor(null); setNewSubcategoryDraft({ name: "", allocation: "" }); }}>Cancel</button><button className="button primary small" type="button" disabled={invalid || addingSubcategory} aria-label="Add Subcategory" onClick={() => addSubcategoryToDraft(category)}>Add</button></div>{invalid && newSubcategoryDraft.name && <small className="budget-inline-error" role="alert">{createError}</small>}</td></tr>;
                        })()}
                      </Fragment>}
                    </Fragment>
                  );})}
                </tbody>
              </table>
            </div>
            <p className="budget-card-actual-note"><Circle size={13} aria-hidden="true" /> Credit card actuals update automatically from payments dated within the selected budget period.</p>
            </Fragment>,
              };
              return breakdownTiles.map((tileId) => tiles[tileId]);
            })()}
            <label className="form-field budget-plan-notes">Plan notes<textarea rows={2} maxLength={500} disabled={planLocked} value={planNotes} onChange={(event) => setPlanNotesState({ month: selectedMonth, value: event.target.value })} placeholder="Notes for this month" /></label>
            <div className="budget-validation-row"><span>Available Income</span><strong>{money(displayIncome, actuals.currency)}</strong><span>Allocated</span><strong>{money(allocationTotal, actuals.currency)}</strong><span>Unallocated Income</span><strong className={allocationTotal > displayIncome ? "budget-over-limit" : ""}>{money(displayIncome - allocationTotal, actuals.currency)}</strong></div>
            {allocationTotal > displayIncome && <p className="budget-validation-error" role="alert">Allocation exceeds available income.</p>}
            {cardAllocationTotal > creditCardAllocation && <p id="card-allocation-error" className="budget-validation-error" role="alert">Card sub-allocations exceed the Credit Cards category budget.</p>}
            {hasInvalidSubcategoryAllocations && <p id="subcategory-allocation-error" className="budget-validation-error" role="alert">Subcategory allocations exceed their parent category budget.</p>}
            <div className="budget-save-bar">
              <span className={hasUnsavedChanges ? "budget-unsaved" : "budget-saved"} role="status"><i aria-hidden="true" />{hasUnsavedChanges ? "Unsaved Changes" : "All changes saved"}</span>
              <span className="budget-cutoff-save-summary">Total Allocated: <strong>{money(allocationTotal, actuals.currency)}</strong></span>
              <div><button type="button" className="button secondary" disabled={planLocked || saving || !hasUnsavedChanges} onClick={discardPlanChanges}>Discard Changes</button>              <button type="submit" className="button primary" disabled={planLocked || saving || loading || !hasUnsavedChanges || allocationTotal > displayIncome || cardAllocationTotal > creditCardAllocation || hasInvalidSubcategoryAllocations}>{saving ? "Saving…" : "Save Monthly Plan"}</button></div>
            </div>
          </form>
        </section>
      </div>}

      {selectedExpenseTotals.uncategorized > 0 && <p className="budget-currency-note">Actual spending includes {money(selectedExpenseTotals.uncategorized, actuals.currency)} from deleted categories. Open Expenses to move it to another category.</p>}
      {actuals.foreignSpending.length > 0 && <p className="budget-currency-note">Other-currency spending is not converted into this plan: {actuals.foreignSpending.map((item) => money(item.amount, item.currency)).join(" · ")}.</p>}

      </>}


      {budgetTab === "analytics" && <DebtAnalytics
        loans={data.loans}
        installments={data.loanInstallments}
        cards={cards}
        statements={statements}
        cardPayments={data.cardPayments}
        currency={planCurrency}
        monthlyIncome={displayIncome}
        remainingFunds={displayRemaining}
        currentDate={currentDate}
      />}

      <CustomizeDashboardDrawer
        open={layoutDraft !== null}
        layout={dashboardLayout}
        onChange={setLayoutDraft}
        onReset={() => setLayoutDraft(defaultDashboardLayout())}
        onSave={() => {
          if (layoutDraft) saveLayout(layoutDraft);
          setLayoutDraft(null);
          showMessage("Dashboard layout saved.");
        }}
        onClose={() => setLayoutDraft(null)}
      />

      {expandedChart && <ExpandedBudgetChartDialog
        key={`${expandedChart}-${chartPeriod}-${chartCategory}`}
        kind={expandedChart}
        currency={modalPeriodActuals.currency}
        period={chartPeriod}
        periods={chartPeriods}
        onPeriodChange={setChartPeriod}
        category={chartCategory}
        categories={modalAllocationRows}
        onCategoryChange={setChartCategory}
        incomeDistribution={modalIncomeDistribution}
        incomeTotal={modalDisplayIncome}
        allocations={modalVisibleAllocationRows}
        allocationTotal={modalAllocationTotal}
        comparisonRows={comparisonRows}
        onClose={closeExpandedChart}
      />}

      {splitEditor && (() => {
        const currentSplit = effectiveSplitDraft[splitEditor.id] ?? allocationSplitFor(splitEditor.total);
        const cutoff1Amount = splitEditor.cutoff1Amount ?? currentSplit.cutoff1Amount;
        const draftSplit = normalizeCustomAllocationSplit(splitEditor.total, cutoff1Amount);
        const firstPercent = splitEditor.total > 0 ? Number(draftSplit.cutoff1Amount) / splitEditor.total * 100 : 0;
        const secondPercent = splitEditor.total > 0 ? Number(draftSplit.cutoff2Amount) / splitEditor.total * 100 : 0;
        return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSplitEditor(null); }}><section className="modal-card budget-split-modal" role="dialog" aria-modal="true" aria-labelledby="budget-split-title">
          <SheetHeader titleId="budget-split-title" title="Payday Split" description={<>{splitEditor.label} · {money(splitEditor.total, actuals.currency)}</>} onCancel={() => setSplitEditor(null)} done={{ label: "Save", onClick: () => { setCustomAllocationSplit(splitEditor.id, splitEditor.total, cutoff1Amount); setSplitEditor(null); } }} />
          <div className="budget-split-presets" role="group" aria-label="Split presets">
            <button type="button" onClick={() => setSplitEditor({ ...splitEditor, cutoff1Amount: splitEditor.total.toFixed(2) })}>100% 1st</button>
            <button type="button" onClick={() => setSplitEditor({ ...splitEditor, cutoff1Amount: "0" })}>100% 2nd</button>
            <button type="button" onClick={() => setSplitEditor({ ...splitEditor, cutoff1Amount: (splitEditor.total / 2).toFixed(2) })}>50 / 50</button>
            <button type="button" className="active">Custom</button>
          </div>
          <div className="budget-split-inputs">
            <label className="form-field">1st Cutoff ({firstPercent.toFixed(1)}%)<input autoFocus type="number" min="0" max={splitEditor.total} step="0.01" inputMode="decimal" value={cutoff1Amount} onChange={(event) => { if (isValidAllocationInput(event.target.value)) setSplitEditor({ ...splitEditor, cutoff1Amount: event.target.value }); }} /></label>
            <label className="form-field">2nd Cutoff ({secondPercent.toFixed(1)}%)<input type="number" min="0" step="0.01" readOnly value={draftSplit.cutoff2Amount} /></label>
          </div>
          <p className="budget-split-total">Total remains <strong>{money(splitEditor.total, actuals.currency)}</strong></p>
          <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" onClick={() => setSplitEditor(null)}>Cancel</button><button type="button" className="button primary" onClick={() => { setCustomAllocationSplit(splitEditor.id, splitEditor.total, cutoff1Amount); setSplitEditor(null); }}>Save Split</button></div>
        </section></div>;
      })()}

      {showPaydayManager && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowPaydayManager(false); }}><section className="modal-card budget-payday-modal" role="dialog" aria-modal="true" aria-labelledby="budget-payday-title">
        <SheetHeader titleId="budget-payday-title" title="Manage Paydays" description="Assign income sources to the cutoff that funds the allocation." onCancel={() => setShowPaydayManager(false)} cancelLabel="Close" done={{ label: "Done", onClick: () => setShowPaydayManager(false) }} />
        <div className="budget-payday-editors">{paydayCutoffs.map((cutoff, index) => <section key={cutoff.key}>
          <label className="form-field">Cutoff label<input maxLength={40} value={cutoff.label} onChange={(event) => setPaydayDraftState({ month: selectedMonth, values: paydayCutoffs.map((row) => row.key === cutoff.key ? { ...row, label: event.target.value } : row) })} /></label>
          <div className="form-grid">
            <label className="form-field">Window starts day<input type="number" min="1" max="31" value={cutoff.startDay} onChange={(event) => setPaydayDraftState({ month: selectedMonth, values: paydayCutoffs.map((row) => row.key === cutoff.key ? { ...row, startDay: Math.min(31, Math.max(1, Number(event.target.value) || 1)) } : row) })} /></label>
            <label className="form-field">Window ends day<input type="number" min={cutoff.startDay} max="31" value={cutoff.endDay} onChange={(event) => setPaydayDraftState({ month: selectedMonth, values: paydayCutoffs.map((row) => row.key === cutoff.key ? { ...row, endDay: Math.min(31, Math.max(row.startDay, Number(event.target.value) || row.startDay)) } : row) })} /></label>
          </div>
          <fieldset className="budget-payday-sources"><legend>Assigned income sources</legend>{currencyIncomeSources.length ? currencyIncomeSources.map((source) => <label key={source.id}><input type="checkbox" checked={cutoff.incomeSourceIds.includes(source.id)} onChange={(event) => setPaydayDraftState({ month: selectedMonth, values: paydayCutoffs.map((row) => row.key === cutoff.key ? { ...row, incomeSourceIds: event.target.checked ? [...row.incomeSourceIds.filter((id) => id !== source.id), source.id] : row.incomeSourceIds.filter((id) => id !== source.id) } : event.target.checked ? { ...row, incomeSourceIds: row.incomeSourceIds.filter((id) => id !== source.id) } : row) })} />{source.name}<small>{money(monthlyIncomeAmount(Number(source.amount), source.frequency), source.currency)}</small></label>) : <p>No active income sources use {planCurrency}.</p>}</fieldset>
          <span className="budget-payday-total">Estimated income <strong>{money(index === 0 ? cutoffIncomes.cutoff1 : cutoffIncomes.cutoff2, actuals.currency)}</strong></span>
        </section>)}</div>
        <p className="budget-reference-note">Unassigned income and carry-forward funds are divided evenly between cutoffs.</p>
        <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setPaydayDraftState({ month: "", values: [] })}>Reset</button><button type="button" className="button primary sheet-desktop-only" onClick={() => setShowPaydayManager(false)}>Done</button></div>
      </section></div>}

      {deleteSubcategoryTarget && <SubcategoryDeleteDialog
        name={deleteSubcategoryTarget.row.name}
        allocation={Number(deleteSubcategoryTarget.row.allocation) || 0}
        parentName={deleteSubcategoryTarget.parentName}
        currency={actuals.currency}
        onCancel={() => {
          setDeleteSubcategoryTarget(null);
          requestAnimationFrame(() => document.getElementById(`add-subcategory-${deleteSubcategoryTarget.parentCategoryId}`)?.focus());
        }}
        onConfirm={() => {
          removeSubcategoryFromDraft(deleteSubcategoryTarget.row);
          setDeleteSubcategoryTarget(null);
          requestAnimationFrame(() => document.getElementById(`add-subcategory-${deleteSubcategoryTarget.parentCategoryId}`)?.focus());
          showMessage("Subcategory removed from the monthly plan draft.");
        }}
      />}

      {deleteCategoryTarget && <CategoryDeleteDialog
        categories={deleteCategoryTarget}
        processing={deletingCategories}
        error={categoryDeleteError}
        onCancel={() => {
          if (deletingCategories) return;
          setDeleteCategoryTarget(null);
          setCategoryDeleteError("");
          requestAnimationFrame(() => categoryDeleteFocusRef.current?.focus());
        }}
        onConfirm={() => void deleteCategories(deleteCategoryTarget)}
      />}

      {showCategoryForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCategoryForm(false); }}><section className="modal-card budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-category-title">
        <SheetHeader titleId="budget-category-title" title={categoryDraft.id ? "Edit budget category" : "Add budget category"} description="Category changes apply to the current and future plans." onCancel={() => setShowCategoryForm(false)} done={{ label: saving ? "Saving…" : "Save", form: "budget-category-form", disabled: saving }} />
        <form id="budget-category-form" className="form-stack" onSubmit={(event) => void saveCategory(event)}>
          <label className="form-field">Category name<input required maxLength={80} value={categoryDraft.name} onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })} /></label>
          <label className="form-field">Color<input type="color" value={categoryDraft.color} onChange={(event) => setCategoryDraft({ ...categoryDraft, color: event.target.value })} /></label>
          <fieldset className="budget-icon-picker"><legend>Icon</legend><div>{iconOptions.map(([value, label]) => <button key={value} className={categoryDraft.icon === value ? "selected" : ""} type="button" aria-pressed={categoryDraft.icon === value} aria-label={`Use ${label} icon`} title={label} onClick={() => setCategoryDraft({ ...categoryDraft, icon: value })}><IconForCategory name={value} /><span>{label}</span></button>)}</div></fieldset>
          <label className="form-field">Notes<input maxLength={500} value={categoryDraft.notes} onChange={(event) => setCategoryDraft({ ...categoryDraft, notes: event.target.value })} /></label>
          <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" onClick={() => setShowCategoryForm(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save category"}</button></div>
        </form>
      </section></div>}

      {showCloseBudget && selectedPlan && <CloseBudgetDialog
        period={monthName(selectedMonth)}
        nextPeriod={monthName(nextBudgetPeriod(
          selectedPlan.period_end_date ?? selectedPlan.plan_month,
          (selectedPlan.frequency as "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly") ?? "monthly",
        ).startDate.slice(0, 7))}
        availableIncome={displayIncome}
        allocated={allocationTotal}
        unallocated={displayUnallocated}
        actualSpending={actualSpendingTotal}
        currency={actuals.currency}
        carryForward={carryUnallocated}
        processing={closingBudget}
        error={closeBudgetError}
        onCarryForwardChange={setCarryUnallocated}
        onCancel={() => {
          if (!closingBudget) setShowCloseBudget(false);
        }}
        onConfirm={() => void closeBudget()}
      />}

      {recapMonth && recap && <MonthRecapSheet
        month={recapMonth}
        recap={recap.summary}
        health={recap.health}
        currency={recap.currency}
        doneLabel={pendingSetup ? "Set up next budget" : "Done"}
        onClose={closeRecap}
      />}

      {expenseTarget && <ExpenseFormDialog
        target={expenseTarget}
        categories={expenseCategories}
        subcategories={data.subcategories}
        currencyForMonth={currencyForMonth}
        remainingFor={(categoryId, subcategoryId, month) => {
          if (month !== selectedMonth) return null;
          if (!subcategoryId) return allocationRows.find((row) => row.category.id === categoryId)?.remaining ?? null;
          const subcategory = subcategoryDrafts.find((row) => row.id === subcategoryId);
          return subcategory
            ? roundMoney((Number(subcategory.allocation) || 0) - (selectedExpenseTotals.bySubcategory[subcategoryId] ?? 0))
            : null;
        }}
        onClose={() => setExpenseTarget(null)}
        onSaved={async (message) => {
          setExpenseTarget(null);
          await onRefresh();
          showMessage(message);
        }}
      />}

      {showLegacyImport && legacyImport && <LegacyImportDialog
        rows={legacyImport.rows}
        skipped={legacyImport.skipped}
        onClose={() => setShowLegacyImport(false)}
        onImported={async (message) => {
          try {
            archiveLegacyActuals(window.localStorage, legacyImport.months);
          } catch {
            // The values are saved. If they are offered again, importing them adds nothing.
          }
          setShowLegacyImport(false);
          setLegacyVersion((version) => version + 1);
          await onRefresh();
          showMessage(message);
        }}
      />}

      {setup && <BudgetSetupWizard
        sourcePlan={data.plans.find((plan) => plan.id === setup.sourcePlanId)}
        initialPeriod={setup.period}
        carryForward={setup.carryForward}
        defaultCurrency={defaultCurrency}
        cards={cards}
        data={data}
        onRefresh={onRefresh}
        onCancel={() => setSetup(null)}
        onOpenBudget={(month) => {
          setSelectedMonth(month);
          setSetup(null);
        }}
      />}
    </div>
  );
}

function CloseBudgetDialog({
  period,
  nextPeriod,
  availableIncome,
  allocated,
  unallocated,
  actualSpending,
  currency,
  carryForward,
  processing,
  error,
  onCarryForwardChange,
  onCancel,
  onConfirm,
}: {
  period: string;
  nextPeriod: string;
  availableIncome: number;
  allocated: number;
  unallocated: number;
  actualSpending: number;
  currency: string;
  carryForward: boolean;
  processing: boolean;
  error: string;
  onCarryForwardChange: (value: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !processing) {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, processing]);

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !processing) onCancel();
  }}>
    <section ref={dialogRef} className="modal-card budget-close-modal" role="alertdialog" aria-modal="true" aria-labelledby="close-budget-title" aria-describedby="close-budget-description">
      <div className="modal-heading">
        <div><h2 id="close-budget-title">Close {period} budget?</h2><p id="close-budget-description">Closing will archive this budget and start {nextPeriod}.</p></div>
        <button className="icon-button" disabled={processing} onClick={onCancel} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="budget-close-summary" aria-label="Budget closing summary">
        <div><span>Available income</span><strong>{money(availableIncome, currency)}</strong></div>
        <div><span>Allocated</span><strong>{money(allocated, currency)}</strong></div>
        <div><span>Unallocated income</span><strong>{money(unallocated, currency)}</strong></div>
        <div><span>Actual spending</span><strong>{money(actualSpending, currency)}</strong></div>
      </div>
      <label className="budget-active-toggle">
        <input className="ios-switch" type="checkbox" checked={carryForward} onChange={(event) => onCarryForwardChange(event.target.checked)} />
        Carry forward unallocated funds
      </label>
      {error && <p className="budget-category-delete-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button ref={cancelRef} className="button secondary" type="button" disabled={processing} onClick={onCancel}>Cancel</button>
        <button className="button primary" type="button" disabled={processing} onClick={onConfirm}>{processing ? "Closing…" : "Close & start next budget"}</button>
      </div>
    </section>
  </div>;
}

function CategoryDeleteDialog({
  categories,
  processing,
  error,
  onCancel,
  onConfirm,
}: {
  categories: BudgetCategory[];
  processing: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const singleCategory = categories.length === 1 ? categories[0] : null;

  useEffect(() => {
    cancelRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!processing) onCancel();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, processing]);

  const title = singleCategory
    ? `Remove “${singleCategory.name}”?`
    : `Remove ${categories.length} custom categories?`;

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !processing) onCancel(); }}>
    <section ref={dialogRef} className="modal-card delete-modal budget-category-delete ios-alert" role="alertdialog" aria-modal="true" aria-labelledby="category-delete-title" aria-describedby="category-delete-description">
      <div className="budget-category-delete-heading">
        <span aria-hidden="true"><Trash2 size={18} /></span>
        <div><h2 id="category-delete-title">{title}</h2><p id="category-delete-description">{singleCategory
          ? `This will remove the ${singleCategory.name} category and all its subcategories from the current budget setup.`
          : `This will remove all ${categories.length} custom categories and their subcategories from the current budget setup.`}<br /><br />Historical monthly plans will keep their saved snapshots.</p></div>
        <button className="icon-button" disabled={processing} onClick={onCancel} aria-label="Close"><X size={18} /></button>
      </div>
      {error && <p className="budget-category-delete-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button ref={cancelRef} className="button secondary" type="button" disabled={processing} onClick={onCancel}>Cancel</button>
        <button className="button danger-button" type="button" disabled={processing} onClick={onConfirm}>{processing ? "Removing…" : singleCategory ? "Remove category" : "Remove categories"}</button>
      </div>
    </section>
  </div>;
}

function SubcategoryDeleteDialog({
  name,
  allocation,
  parentName,
  currency,
  onCancel,
  onConfirm,
}: {
  name: string;
  allocation: number;
  parentName: string;
  currency: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  return <div className="modal-backdrop" role="presentation"><section ref={dialogRef} className="modal-card delete-modal budget-subcategory-delete ios-alert" role="alertdialog" aria-modal="true" aria-labelledby="subcategory-delete-title" aria-describedby="subcategory-delete-description">
    <div className="modal-heading"><div><h2 id="subcategory-delete-title">Remove {name}?</h2><p id="subcategory-delete-description">Its {money(allocation, currency)} allocation will be removed, and the {parentName} totals will be recalculated from the remaining subcategories.</p></div><button className="icon-button" onClick={onCancel} aria-label="Close"><X size={18} /></button></div>
    <div className="modal-actions"><button ref={cancelRef} className="button secondary" type="button" onClick={onCancel}>Cancel</button><button className="button danger-button" type="button" onClick={onConfirm}>Remove Subcategory</button></div>
  </section></div>;
}

export function CardPaymentsPanel({
  previewMode,
  currentDate,
  defaultCurrency,
  cards,
  payments,
  statements,
  selectedCardIds,
  cycle,
  data,
  dataError,
  onPaymentsChange,
}: {
  previewMode: boolean;
  currentDate: string;
  defaultCurrency: string;
  cards: Card[];
  payments: BudgetData["cardPayments"];
  statements: Database["public"]["Tables"]["statements"]["Row"][];
  selectedCardIds: string[];
  cycle: string;
  data: BudgetData;
  dataError: string;
  onPaymentsChange: (update: (current: BudgetData["cardPayments"]) => BudgetData["cardPayments"]) => Promise<void>;
}) {
  const [showForm, setShowForm] = useState(false);
  const [cardId, setCardId] = useState("");
  const [paidAt, setPaidAt] = useState(currentDate);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const activeCards = cards.filter((card) => !card.deleted_at);
  const selectedCard = activeCards.find((card) => card.id === cardId) ?? activeCards[0];
  const paymentMonth = paidAt.slice(0, 7);
  const plan = data.plans.find((row) => row.plan_month.slice(0, 7) === paymentMonth);
  const actuals = calculateBudgetActuals({
    month: paymentMonth,
    currency: defaultCurrency,
    ...data,
  });
  const paymentAmount = Number(amount) || 0;
  const currencyMatches = Boolean(selectedCard && selectedCard.currency === actuals.currency);
  const currentUsed = currencyMatches ? actuals.cardSpend : 0;
  const allocated = currencyMatches ? actuals.allocatedForCards : 0;
  const projectedUsed = currentUsed + paymentAmount;
  const remaining = allocated - projectedUsed;

  async function savePayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCard || !paidAt || !Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      setError("Choose a card, payment date, and amount greater than zero.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't record card payments right now. Please try again later.");
      return;
    }
    setSaving(true);
    setError("");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setError(userError?.message ?? "Sign in to record card payments.");
      setSaving(false);
      return;
    }
    const { data: savedPayment, error: saveError } = await supabase.from("card_payments").insert({
      user_id: user.id,
      card_id: selectedCard.id,
      card_name: selectedCard.name,
      amount: paymentAmount,
      currency: selectedCard.currency,
      paid_at: paidAt,
      notes: notes.trim(),
    }).select("*").single();
    if (saveError) {
      setError(saveError.message);
    } else {
      setAmount("");
      setNotes("");
      setShowForm(false);
      await onPaymentsChange((current) => savedPayment ? [savedPayment, ...current] : current);
    }
    setSaving(false);
  }

  async function deletePayment(payment: BudgetData["cardPayments"][number]) {
    if (!window.confirm(`Remove the ${money(Number(payment.amount), payment.currency)} payment to ${payment.card_name}?`)) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't update card payments right now. Please try again later.");
      return;
    }
    const { error: deleteError } = await supabase.from("card_payments").delete().eq("id", payment.id);
    if (deleteError) setError(deleteError.message);
    else await onPaymentsChange((current) => current.filter((row) => row.id !== payment.id));
  }

  const selectedStatementIds = statements
    .filter((statement) =>
      selectedCardIds.includes(statement.card_id) &&
      statement.statement_end_date.slice(0, 7) === cycle,
    );
  const visiblePayments = payments.filter((payment) =>
    selectedStatementIds.some((statement) =>
      paymentsForStatement(statement, [payment], statements).length > 0,
    ),
  );
  const selectedSummary = cardCycleSummary(selectedStatementIds, payments);

  return (
    <section className="panel budget-payment-panel">
      <div className="panel-heading"><div><div className="section-title"><WalletCards size={18} /><h2>Credit card payments</h2></div><p>Recorded payments count toward the Credit Cards budget; statement purchases are not counted again.</p></div><button className="button primary small" disabled={previewMode || !activeCards.length} onClick={() => { setError(""); setShowForm((open) => !open); }}><Plus size={14} /> Record payment</button></div>
      {previewMode && <p className="budget-info">Sign in to record and save card payments.</p>}
      {(error || dataError) && <div className="budget-error" role="alert">{error || dataError}</div>}
      <div className="cards-payment-summary"><span>Statement amount <strong>{phpMoney(selectedSummary.statementAmount)}</strong></span><span>Payments applied <strong>{phpMoney(selectedSummary.paymentsApplied)}</strong></span><span>Remaining due <strong>{phpMoney(selectedSummary.remainingDue)}</strong></span></div>
      {visiblePayments.length ? <div className="budget-payment-list">
        {visiblePayments.map((payment) => {
          const statement = selectedStatementIds.find((row) => paymentsForStatement(row, [payment], statements).length > 0);
          const breakdown = statement ? cardStatementBreakdown(statement, payments, statements) : null;
          return <div className="budget-payment-row cards-payment-row" key={payment.id}><div><strong>{payment.card_name}</strong><small>{new Date(`${payment.paid_at}T00:00:00`).toLocaleDateString()} {payment.notes && `· ${payment.notes}`}</small>{breakdown && <span className="card-payment-badge"><Check size={11} /> Payment applied</span>}</div><strong>{phpMoney(Number(payment.amount))}</strong><button className="text-button" disabled={previewMode || saving} onClick={() => void deletePayment(payment)}>Remove</button></div>;
        })}
      </div> : !activeCards.length ? <p className="budget-empty-copy">Add an active credit card before recording a payment.</p> : <p className="budget-empty-copy">Recorded card payments will appear here.</p>}
      {showForm && !previewMode && <form className="budget-payment-form" onSubmit={(event) => void savePayment(event)}>
        <label className="form-field">Credit card<select required value={selectedCard?.id ?? ""} onChange={(event) => setCardId(event.target.value)}><option value="">Choose a card</option>{activeCards.map((card) => <option key={card.id} value={card.id}>{card.name} · {card.currency}</option>)}</select></label>
        <label className="form-field">Payment date<input required type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} /></label>
        <label className="form-field">Payment amount{selectedCard && ` (${selectedCard.currency})`}<input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
        <label className="form-field">Notes<input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" /></label>
        {selectedCard && currencyMatches && <div className="budget-payment-preview">
          <strong>Payment impact preview · {monthName(paymentMonth)}</strong>
          <span>Current budget utilization <b>{money(currentUsed, actuals.currency)} used</b></span>
          <span>Payment amount <b>{money(paymentAmount, selectedCard.currency)}</b></span>
          <span>Post-payment utilization <b>{money(projectedUsed, actuals.currency)} used</b></span>
          <span>Remaining budget <b className={remaining < 0 ? "budget-over-limit" : ""}>{money(remaining, actuals.currency)}</b></span>
          {!plan && <small>No saved plan exists for this month; this payment is still recorded and can be included in a later plan.</small>}
        </div>}
        {selectedCard && !currencyMatches && <p className="budget-currency-note">This {selectedCard.currency} payment will be reported separately and will not be converted into the {actuals.currency} budget.</p>}
        <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save payment"}</button></div>
      </form>}
    </section>
  );
}

export function InteractiveDonut({
  items,
  total,
  currency,
  centerLabel,
  description,
  selectedIndex,
  onSelect,
}: {
  items: { name: string; amount: number; color: string }[];
  total: number;
  currency: string;
  centerLabel: string;
  description: string;
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  return <div className="budget-expanded-donut-wrap">
    <svg className="budget-expanded-donut" viewBox="0 0 180 180" role="group" aria-label={`${description}. ${items.map((item) =>
      `${item.name}: ${money(item.amount, currency)}, ${total > 0 ? (item.amount / total * 100).toFixed(1) : "0.0"} percent`,
    ).join(". ")}`}>
      <circle className="budget-expanded-donut-track" cx="90" cy="90" r={radius} fill="none" />
      {items.map((item, index) => {
        const segmentLength = total > 0 ? item.amount / total * circumference : 0;
        const precedingLength = items.slice(0, index).reduce(
          (sum, preceding) => sum + (total > 0 ? preceding.amount / total * circumference : 0),
          0,
        );
        return <circle
          key={`${item.name}-${index}`}
          className={index === selectedIndex ? "selected" : ""}
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke={item.color}
          strokeWidth={index === selectedIndex ? 30 : 26}
          strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
          strokeDashoffset={-precedingLength}
          transform="rotate(-90 90 90)"
          tabIndex={0}
          role="button"
          aria-label={`${item.name}, ${money(item.amount, currency)}, ${total > 0 ? (item.amount / total * 100).toFixed(1) : "0.0"} percent`}
          onMouseEnter={() => onSelect(index)}
          onFocus={() => onSelect(index)}
          onClick={() => onSelect(index)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onSelect(index);
            }
          }}
        />;
      })}
    </svg>
    <div className="budget-expanded-donut-center"><span>{centerLabel}</span><strong>{money(total, currency)}</strong></div>
  </div>;
}

function ExpandedBudgetChartDialog({
  kind,
  currency,
  period,
  periods,
  onPeriodChange,
  category,
  categories,
  onCategoryChange,
  incomeDistribution,
  incomeTotal,
  allocations,
  allocationTotal,
  comparisonRows,
  onClose,
}: {
  kind: BudgetChartKind;
  currency: string;
  period: string;
  periods: string[];
  onPeriodChange: (period: string) => void;
  category: string;
  categories: { id: string; name: string; amount: number; color: string; actual: number }[];
  onCategoryChange: (category: string) => void;
  incomeDistribution: { name: string; monthlyAmount: number }[];
  incomeTotal: number;
  allocations: { id: string; name: string; amount: number; color: string; actual: number }[];
  allocationTotal: number;
  comparisonRows: { name: string; amount: number; color: string }[];
  onClose: () => void;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const title = kind === "income-distribution"
    ? "Income distribution"
    : kind === "budget-allocation"
      ? "Budget allocation"
      : "Income vs budget";
  const visibleIncomeDistribution = kind === "income-distribution" && category !== "all"
    ? incomeDistribution.filter((row) => `income:${row.name}` === category)
    : incomeDistribution;
  const donutItems = kind === "income-distribution"
    ? visibleIncomeDistribution.map((row, index) => ({
        name: row.name,
        amount: row.monthlyAmount,
        color: chartColors[index % chartColors.length],
      }))
    : allocations.map((row) => ({ name: row.name, amount: row.amount, color: row.color }));
  const chartTotal = kind === "income-distribution"
    ? category === "all"
      ? incomeTotal
      : roundMoney(donutItems.reduce((total, item) => total + item.amount, 0))
    : allocationTotal;
  const selectedItem = donutItems[selectedIndex] ?? donutItems[0];
  const selectedAllocation = allocations[selectedIndex] ?? allocations[0];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const showCategoryFilter = kind !== "budget-allocation";
  return <div className="modal-backdrop budget-chart-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section ref={dialogRef} className="modal-card budget-chart-modal" role="dialog" aria-modal="true" aria-labelledby="expanded-budget-chart-title">
      <div className="budget-chart-modal-heading">
        <span className="budget-chart-modal-number">{kind === "income-distribution" ? "01" : kind === "budget-allocation" ? "02" : "03"}</span>
        <h2 id="expanded-budget-chart-title">{title}</h2>
        <div className="budget-chart-modal-filters">
          <label>Period<select value={period} onChange={(event) => onPeriodChange(event.target.value)}>{periods.map((month) => <option key={month} value={month}>{monthName(month)}</option>)}</select></label>
          {showCategoryFilter && <label>Category<select value={category} onChange={(event) => onCategoryChange(event.target.value)}><option value="all">All categories</option>{kind === "income-distribution"
            ? incomeDistribution.map((row) => <option key={row.name} value={`income:${row.name}`}>{row.name}</option>)
            : categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
        </div>
        <button ref={closeRef} className="icon-button" type="button" aria-label={`Close ${title}`} onClick={onClose}><X size={18} /></button>
      </div>

      {kind !== "income-vs-budget" && <div className="budget-chart-modal-layout">
        <InteractiveDonut
          items={donutItems}
          total={chartTotal}
          currency={currency}
          centerLabel={kind === "income-distribution" ? "Total income" : "Total allocated"}
          description={`${title} chart`}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
        />
        <div className="budget-expanded-breakdown">
          {donutItems.map((item, index) => <button
            type="button"
            key={item.name}
            className={index === selectedIndex ? "selected" : ""}
            onMouseEnter={() => setSelectedIndex(index)}
            onFocus={() => setSelectedIndex(index)}
            onClick={() => setSelectedIndex(index)}
          >
            <i style={{ background: item.color }} />
            <span>{item.name}<small>{chartTotal > 0 ? (item.amount / chartTotal * 100).toFixed(1) : "0.0"}%</small></span>
            <strong>{money(item.amount, currency)}</strong>
          </button>)}
          {!donutItems.length && <p className="budget-empty-copy">No chart values are available for this period.</p>}
          {kind === "budget-allocation" && selectedAllocation && <div className="budget-expanded-selection">
            <span className="budget-category-mark" style={{ color: selectedAllocation.color, backgroundColor: `${selectedAllocation.color}18` }}><WalletCards size={16} /></span>
            <span><small>Selected category</small><strong>{selectedAllocation.name}</strong></span>
            <b>{money(selectedAllocation.amount, currency)} allocated</b>
          </div>}
          {kind === "income-distribution" && selectedItem && <div className="budget-expanded-selection">
            <span><small>Selected income source</small><strong>{selectedItem.name}</strong></span>
            <b>{money(selectedItem.amount, currency)} · {chartTotal > 0 ? (selectedItem.amount / chartTotal * 100).toFixed(1) : "0.0"}%</b>
          </div>}
        </div>
      </div>}

      {kind === "income-vs-budget" && <div className="budget-expanded-comparison">
        <div className="budget-expanded-summary">
          {comparisonRows.map((row) => <article key={row.name}><span>{row.name}</span><strong>{money(row.amount, currency)}</strong></article>)}
        </div>
        <div className="budget-expanded-bars" role="img" aria-label={comparisonRows.map((row) => `${row.name}: ${money(row.amount, currency)}`).join(". ")}>
          {comparisonRows.map((row) => <button
            type="button"
            key={row.name}
            className={row.name === comparisonRows[selectedIndex]?.name ? "selected" : ""}
            onMouseEnter={() => setSelectedIndex(comparisonRows.indexOf(row))}
            onFocus={() => setSelectedIndex(comparisonRows.indexOf(row))}
            onClick={() => setSelectedIndex(comparisonRows.indexOf(row))}
            title={`${row.name}: ${money(row.amount, currency)}`}
          >
            <span>{row.name}</span>
            <i><b style={{ width: `${Math.max(0, row.amount) / Math.max(...comparisonRows.map((item) => Math.max(0, item.amount)), 1) * 100}%`, background: row.color }} /></i>
            <strong>{money(row.amount, currency)}</strong>
          </button>)}
        </div>
        <p className="budget-expanded-insight"><ShieldCheck size={18} />{money(comparisonRows[3]?.amount ?? 0, currency)} remains after actual spending.</p>
      </div>}
    </section>
  </div>;
}

function BudgetMetric({
  theme,
  icon: Icon,
  label,
  value,
  badge,
  subtitle,
  over = false,
}: {
  theme: "income" | "remaining" | "unallocated" | "spending";
  icon: typeof WalletCards;
  label: string;
  value: string;
  badge: string;
  subtitle: string;
  over?: boolean;
}) {
  return <article className={`panel budget-metric ${theme}`}>
    <div className="budget-metric-heading">
      <span className="budget-metric-label"><i><Icon size={18} /></i>{label}</span>
      <span className="budget-metric-badge">{badge}</span>
    </div>
    <strong className={over ? "budget-over-limit" : undefined}>{value}</strong>
    <small>{subtitle}</small>
  </article>;
}

function CutoffOverviewCard({
  title,
  subtitle,
  view,
  currency,
  income,
  allocated,
}: {
  title: string;
  subtitle: string;
  view: CutoffView;
  currency: string;
  income: number;
  allocated: number;
}) {
  const remaining = roundMoney(income - allocated);
  const allocatedPercentage = income > 0 ? allocated / income * 100 : allocated > 0 ? 100 : 0;
  return <article className={`panel budget-cutoff-card ${remaining < 0 ? "over" : ""}`} data-cutoff-view={view}>
    <div className="budget-cutoff-card-heading"><div><span>{title}</span><small>{subtitle}</small></div><b>{allocatedPercentage.toFixed(1)}% allocated</b></div>
    <div className="budget-cutoff-rows">
      <CutoffRow kind="income" icon={Wallet} label={view === "all" ? "Available Income" : "Income"} hint={view === "all" ? "All income for the month." : "Income that arrives in this cutoff."} value={money(income, currency)} />
      <CutoffRow kind="allocated" icon={ChartPie} label="Allocated" hint={`Planned in your categories${view === "all" ? " this month" : " for this cutoff"} — ${allocatedPercentage.toFixed(1)}% of income.`} value={money(allocated, currency)} />
      <CutoffRow kind="remaining" icon={PiggyBank} label={remaining < 0 ? "Over-allocated" : "Unallocated / Remaining"} hint={remaining < 0 ? "You planned more than this income. Lower an allocation to balance it." : "Income not yet assigned to a category."} value={money(remaining, currency)} over={remaining < 0} />
    </div>
  </article>;
}

/** One icon row of a cutoff card; the label is for hover and screen readers, the icon shows it on screen. */
/**
 * One icon row of a cutoff card. The icon is a small button: hovering, focusing or tapping it
 * shows what the amount means. Screen readers get the label with the amount.
 */
function CutoffRow({ kind, icon: Icon, label, hint, value, over = false }: {
  kind: "income" | "allocated" | "remaining";
  icon: typeof Wallet;
  label: string;
  hint: string;
  value: string;
  over?: boolean;
}) {
  const tipId = useId();
  return <div className={`budget-cutoff-row ${kind}${over ? " over" : ""}`}>
    <button type="button" className="budget-cutoff-icon" aria-label={label} aria-describedby={tipId}>
      <Icon size={18} aria-hidden="true" />
      <span className="budget-cutoff-tip" id={tipId} role="tooltip"><strong>{label}</strong><span>{hint}</span><span className="budget-cutoff-tip-value">{value}</span></span>
    </button>
    <strong className={over ? "budget-over-limit" : undefined}>{value}</strong>
  </div>;
}

/**
 * Renders a section's visible tiles in the chosen order. A section with no
 * visible tiles is left out entirely, so it leaves no empty grid behind.
 */
function DashboardTileGrid({ className, label, order, tiles }: { className: string; label: string; order: DashboardTileId[]; tiles: Record<string, ReactNode> }) {
  if (!order.length) return null;
  return <section className={className} aria-label={label} data-count={order.length} style={{ "--tile-count": order.length } as CSSProperties}>
    {order.map((id) => tiles[id])}
  </section>;
}

function ChartCard({ title, empty, children, onExpand }: { title: string; empty: boolean; children: React.ReactNode; onExpand: (trigger: HTMLButtonElement) => void }) {
  return <section className="panel budget-chart-card"><div className="panel-heading"><div className="section-title"><TrendingUp size={17} /><h2>{title}</h2></div><button className="icon-button budget-chart-expand" type="button" aria-label={`Expand ${title}`} onClick={(event) => onExpand(event.currentTarget)} disabled={empty}><Maximize2 size={14} /></button></div>{empty ? <p className="budget-empty-copy">Save income or a monthly plan to see this chart.</p> : children}</section>;
}
