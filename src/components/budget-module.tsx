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
  RefreshCw,
  ClipboardList,
  ReceiptText,
  Scale,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  calculateBudgetActuals,
  cardActualAllocation,
  categoryAmounts,
  categoryActualAllocation,
  budgetDraftHasChanges,
  actualSpendingDraftHasChanges,
  budgetPeriodDefaults,
  budgetSummary,
  cardAllocationsExceedParent,
  categoryAllocationTotal,
  createUuid,
  subcategoryAllocationsExceedParents,
  subcategoryAssignment,
  validateSubcategoryDraft,
  nextBudgetPeriod,
  incomeFrequencies,
  incomeTypes,
  isValidAllocationInput,
  monthlyIncomeAmount,
  monthlyIncomeTotals,
  projectedPlanIncome,
  roundMoney,
  allocationSplitFor,
  allocationSplitFromSaved,
  normalizeCustomAllocationSplit,
  normalizePaydayCutoffs,
  cutoffIncomeTotals,
  cutoffAllocationTotals,
  validateActualAllocationInput,
  type AllocationSplit,
  type AllocationSplitMode,
  type CutoffView,
  type StartingAmountMode,
  type BudgetCategory,
  type BudgetPeriodRange,
  type IncomeSource,
  type SubcategoryDraft,
} from "@/lib/budget";
import type { BudgetData } from "@/lib/use-budget-data";
import type { Database } from "@/lib/database.types";
import { cardCycleSummary, cardStatementBreakdown, paymentsForStatement, phpMoney } from "@/lib/cards";
import { BudgetSetupWizard } from "@/components/budget-setup-wizard";
import { LoanManagement } from "@/components/loan-management";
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

type IncomeDraft = {
  id: string;
  name: string;
  income_type: string;
  amount: string;
  currency: string;
  frequency: string;
  starting_amount_enabled: boolean;
  starting_amount: string;
  starting_amount_month: string;
  notes: string;
  active: boolean;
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

const chartColors = ["#08a84f", "#3c82c4", "#d28a28", "#8070c5", "#24a69a", "#ce6d72", "#ae78bd"];

function money(amount: number, currency: string) {
  const safeAmount = Number.isFinite(amount) ? roundMoney(Object.is(amount, -0) ? 0 : amount) : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `${currency} ${safeAmount.toFixed(2)}`;
  }
}

function monthName(month: string) {
  if (!month) return "Selected month";
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T00:00:00`));
}

function parseSavedActualAllocations(ownerId: string, month: string) {
  const stored = window.localStorage.getItem(`budyetti:budget-actuals:${ownerId}:${month}`);
  const parsed: unknown = stored ? JSON.parse(stored) : {};
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] =>
        typeof entry[1] === "string" && !validateActualAllocationInput(entry[1]),
      ))
    : {};
}

function readSavedActualAllocations(ownerId: string, month: string) {
  try {
    return parseSavedActualAllocations(ownerId, month);
  } catch {
    return {};
  }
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

function createIncomeDraft(source?: IncomeSource, defaultCurrency = "PHP", currentMonth = ""): IncomeDraft {
  return source
    ? {
        id: source.id,
        name: source.name,
        income_type: source.income_type,
        amount: String(source.amount),
        currency: source.currency,
        frequency: source.frequency,
        starting_amount_enabled: source.starting_amount_enabled,
        starting_amount: String(source.starting_amount),
        starting_amount_month: source.starting_amount_month,
        notes: source.notes,
        active: source.active,
      }
    : {
        id: "",
        name: "",
        income_type: "salary",
        amount: "",
        currency: defaultCurrency,
        frequency: "monthly",
        starting_amount_enabled: false,
        starting_amount: "0",
        starting_amount_month: currentMonth,
        notes: "",
        active: true,
      };
}

function createCategoryDraft(category?: BudgetCategory): CategoryDraft {
  return category
    ? { id: category.id, name: category.name, color: category.color, icon: category.icon, notes: category.notes }
    : { id: "", name: "", color: "#08a84f", icon: "circle", notes: "" };
}

function gradient(values: { value: number; color: string }[]) {
  const total = values.reduce((sum, item) => sum + item.value, 0);
  if (!total) return "conic-gradient(#e9f1ec 0% 100%)";
  let position = 0;
  return `conic-gradient(${values.filter((item) => item.value > 0).map((item) => {
    const start = position;
    position += item.value / total * 100;
    return `${item.color} ${start}% ${position}%`;
  }).join(", ")})`;
}

export function BudgetModule({
  previewMode,
  currentDate,
  defaultCurrency,
  nearLimitPercentage,
  cards,
  data,
  loading,
  dataError,
  onRefresh,
}: {
  previewMode: boolean;
  currentDate: string;
  defaultCurrency: string;
  nearLimitPercentage: number;
  cards: Card[];
  data: BudgetData;
  loading: boolean;
  dataError: string;
  onRefresh: () => Promise<void>;
}) {
  const [selectedMonth, setSelectedMonth] = useState(currentDate.slice(0, 7));
  const [allocationDraftState, setAllocationDraftState] = useState<{ month: string; values: Record<string, string> }>({ month: "", values: {} });
  const [cardAllocationDraftState, setCardAllocationDraftState] = useState<{ month: string; values: Record<string, string> }>({ month: "", values: {} });
  const [subcategoryDraftState, setSubcategoryDraftState] = useState<{ month: string; values: SubcategoryDraft[] }>({ month: "", values: [] });
  const [planNotesState, setPlanNotesState] = useState({ month: "", value: "" });
  const [planModeDraftState, setPlanModeDraftState] = useState<{ month: string; value: StartingAmountMode }>({ month: "", value: "carry_forward" });
  const [splitDraftState, setSplitDraftState] = useState<{ month: string; values: Record<string, AllocationSplit> }>({ month: "", values: {} });
  const [paydayDraftState, setPaydayDraftState] = useState<{ month: string; values: ReturnType<typeof normalizePaydayCutoffs> }>({ month: "", values: [] });
  const [cutoffView, setCutoffView] = useState<CutoffView>("all");
  const [splitEditor, setSplitEditor] = useState<{ id: string; label: string; total: number; cutoff1Amount?: string } | null>(null);
  const [showPaydayManager, setShowPaydayManager] = useState(false);
  const [incomeDraft, setIncomeDraft] = useState<IncomeDraft>(createIncomeDraft());
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft>(createCategoryDraft());
  const [showIncomeForm, setShowIncomeForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [openSplitDetails, setOpenSplitDetails] = useState<Set<string>>(new Set());
  const [budgetTab, setBudgetTab] = useState<"plan" | "loans" | "analytics">(() => {
    if (typeof window === "undefined") return "plan";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "loan-management" || tab === "loans") return "loans";
    return tab === "analytics" ? "analytics" : "plan";
  });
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
  const [actualAllocationState, setActualAllocationState] = useState<{ month: string; values: Record<string, string> }>({ month: "", values: {} });
  const [savedActualAllocationState, setSavedActualAllocationState] = useState<{ month: string; values: Record<string, string> }>({ month: "", values: {} });
  const [actualFeedbackId, setActualFeedbackId] = useState("");
  const [actualErrors, setActualErrors] = useState<Record<string, string>>({});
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
  const planSaveInFlight = useRef(false);
  const categoryDeleteFocusRef = useRef<HTMLButtonElement | null>(null);
  const lastCategoryTapRef = useRef({ id: "", at: 0 });
  const budgetOwnerId = data.categories[0]?.user_id ?? "preview";

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const values = parseSavedActualAllocations(budgetOwnerId, selectedMonth);
        setActualAllocationState({ month: selectedMonth, values });
        setSavedActualAllocationState({ month: selectedMonth, values });
      } catch {
        setError("Saved actual spending values could not be loaded. Values entered before the refresh were not changed.");
      }
      setActualFeedbackId("");
      setActualErrors({});
    }, 0);
    return () => window.clearTimeout(timer);
  }, [budgetOwnerId, selectedMonth]);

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
  const draftIncomeSource = {
    id: incomeDraft.id || "__draft_income_source__",
    user_id: data.incomeSources.find((source) => source.id === incomeDraft.id)?.user_id ?? "",
    name: incomeDraft.name,
    income_type: incomeDraft.income_type,
    amount: Number(incomeDraft.amount) || 0,
    currency: incomeDraft.currency,
    frequency: incomeDraft.frequency,
    starting_amount_enabled: incomeDraft.starting_amount_enabled,
    starting_amount: Number(incomeDraft.starting_amount) || 0,
    starting_amount_month: incomeDraft.starting_amount_month,
    notes: incomeDraft.notes,
    active: incomeDraft.active,
    created_at: "",
    updated_at: "",
  } satisfies IncomeSource;
  const draftIncomeSources = incomeDraft.id
    ? data.incomeSources.map((source) => source.id === incomeDraft.id ? draftIncomeSource : source)
    : [...data.incomeSources, draftIncomeSource];
  const incomeDraftProjection = projectedPlanIncome({
    month: selectedMonth,
    currency: planCurrency,
    mode: startingAmountMode,
    plans: data.plans,
    incomeSources: draftIncomeSources,
  });
  const actuals = useMemo(
    () => calculateBudgetActuals({ month: selectedMonth, currency: defaultCurrency, ...data }),
    [data, defaultCurrency, selectedMonth],
  );
  const actualAllocationDraft = actualAllocationState.month === selectedMonth
    ? actualAllocationState.values
    : {};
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
        subcategoryActualAllocations: actualAllocationDraft,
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
  const cutoffIncomes = cutoffIncomeTotals(
    isHistorical ? actuals.income : currentIncome,
    currencyIncomeSources,
    paydayCutoffs,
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
  const hasUnsavedActualChanges = actualSpendingDraftHasChanges(
    actualAllocationDraft,
    savedActualAllocationState.month === selectedMonth ? savedActualAllocationState.values : {},
  );
  const hasUnsavedChanges = hasUnsavedPlanChanges || hasUnsavedActualChanges;
  const hasInvalidActualSpending =
    Object.values(actualErrors).some(Boolean) ||
    Object.values(actualAllocationDraft).some((value) =>
      Boolean(validateActualAllocationInput(value)),
    );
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

  async function saveIncome(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(incomeDraft.amount);
    if (!incomeDraft.name.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError("Enter an income name and an amount greater than zero.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Connect Supabase to save income sources.");
      return;
    }
    setSaving(true);
    setError("");
    const payload = {
      name: incomeDraft.name.trim(),
      income_type: incomeDraft.income_type,
      amount,
      currency: incomeDraft.currency,
      frequency: incomeDraft.frequency,
      starting_amount_enabled: incomeDraft.starting_amount_enabled,
      starting_amount: Number(incomeDraft.starting_amount) || 0,
      notes: incomeDraft.notes.trim(),
      active: incomeDraft.active,
    };
    const result = incomeDraft.id
      ? await supabase.from("budget_income_sources").update(payload).eq("id", incomeDraft.id)
      : await (async () => {
          const { data: { user }, error: userError } = await supabase.auth.getUser();
          if (userError || !user) return { error: userError ?? new Error("Sign in to save income sources.") };
          return supabase.from("budget_income_sources").insert({ ...payload, user_id: user.id });
        })();
    if (result.error) {
      setError(result.error.message);
    } else {
      setShowIncomeForm(false);
      setIncomeDraft(createIncomeDraft());
      await onRefresh();
      showMessage("Income source saved.");
    }
    setSaving(false);
  }

  async function deleteIncome(source: IncomeSource) {
    if (!window.confirm(`Remove "${source.name}" from your income sources?`)) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Connect Supabase to update income sources.");
      return;
    }
    setError("");
    const { error: deleteError } = await supabase.from("budget_income_sources").delete().eq("id", source.id);
    if (deleteError) setError(deleteError.message);
    else {
      await onRefresh();
      showMessage("Income source removed.");
    }
  }

  async function saveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!categoryDraft.name.trim()) {
      setError("Enter a category name.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Connect Supabase to save budget categories.");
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

  function updateCategoryActualSpent(categoryId: string, value: string) {
    const validationError = validateActualAllocationInput(value);
    setActualErrors((current) => ({
      ...current,
      [categoryId]: validationError,
    }));
    if (value !== "" && !isValidAllocationInput(value)) {
      return;
    }
    setActualAllocationState({
      month: selectedMonth,
      values: { ...actualAllocationDraft, [categoryId]: value },
    });
    setActualFeedbackId("");
  }

  function setActualFromAllocation(categoryId: string, allocation: number) {
    updateCategoryActualSpent(categoryId, String(roundMoney(allocation)));
    setActualErrors((current) => ({ ...current, [categoryId]: "" }));
    setActualFeedbackId(categoryId);
    window.setTimeout(() => setActualFeedbackId(""), 3000);
  }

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
      setCategoryDeleteError("Connect Supabase to delete budget categories.");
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
    if (hasInvalidActualSpending) {
      setError("Enter valid non-negative Actual Spent values before saving.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("Connect Supabase to save monthly budget plans.");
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
        let actualStorageFailed = false;
        try {
          window.localStorage.setItem(
            `budyetti:budget-actuals:${budgetOwnerId}:${selectedMonth}`,
            JSON.stringify(actualAllocationDraft),
          );
          setSavedActualAllocationState({ month: selectedMonth, values: actualAllocationDraft });
        } catch {
          actualStorageFailed = true;
          setError("The budget plan saved, but Actual Spent values could not be saved in browser storage. Your current values remain in this view.");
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
        if (!actualStorageFailed) showMessage(`${monthName(selectedMonth)} budget plan saved.`);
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
    setActualAllocationState({
      month: selectedMonth,
      values: savedActualAllocationState.month === selectedMonth ? savedActualAllocationState.values : {},
    });
    setActualFeedbackId("");
    setActualErrors({});
    setError("");
  }

  async function closeBudget() {
    if (closingBudget || !selectedPlan || selectedPlan.closed_at) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setCloseBudgetError("Connect Supabase to close this budget.");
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
    setSetup({
      sourcePlanId: selectedPlan.id,
      period: nextPeriod,
      carryForward: carryUnallocated,
    });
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
  const allocationPercentage = displayIncome > 0
    ? allocationTotal / displayIncome * 100
    : 0;
  const largestAllocationCategory = data.categories
    .map((category) => ({
      name: category.name,
      amount: Number(effectiveAllocationDraft[category.id]) || 0,
    }))
    .sort((left, right) => right.amount - left.amount)[0];
  const monthlySourceRows = data.incomeSources.map((source) => ({
    source,
    monthlyAmount: monthlyIncomeAmount(Number(source.amount), source.frequency),
  }));
  const incomeCurrencyTotals = monthlyIncomeTotals(data.incomeSources);
  const planIncomeDistribution = selectedPlan
    ? data.incomeSnapshots
        .filter((source) => source.plan_id === selectedPlan.id)
        .map((source) => ({ name: source.source_name, monthlyAmount: Number(source.monthly_amount) }))
    : monthlySourceRows
        .filter(({ source }) => source.active && source.currency === defaultCurrency)
        .map(({ source, monthlyAmount }) => ({ name: source.name, monthlyAmount }));
  const allocationRows = data.categories.map((category) => {
    const loanAllocation = loanAllocationForCategory(category.id, data.loans);
    const loanActual = loanActualForCategoryMonth(
      category.id,
      selectedMonth,
      data.loans,
      data.loanInstallments,
    );
    const categorySubcategories = subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id);
    const syncedCardActuals = category.system_key === "credit_cards"
      ? activeCards.map((card) => cardActualAllocation(card.id, selectedMonth, actuals.currency, data.cardPayments))
      : [];
    const fallbackActual = actualAllocationDraft[category.id] !== undefined
      ? Number(actualAllocationDraft[category.id]) || 0
      : category.system_key === "groceries"
        ? actuals.grocerySpend
        : category.system_key === "credit_cards"
          ? actuals.cardSpend
          : 0;
    const amounts = categoryAmounts({
      allocation: loanAllocation > 0 ? loanAllocation : allocationDraft[category.id] ?? "",
      actualAllocation: loanAllocation > 0 ? loanActual : fallbackActual,
      subcategories: categorySubcategories,
      subcategoryActualAllocations: actualAllocationDraft,
      additionalChildAllocations: category.system_key === "credit_cards"
        ? activeCards.map((card) => cardAllocationDraft[card.id] ?? "0")
        : [],
      additionalChildActualAllocations: syncedCardActuals,
      nearLimitPercentage,
    });
    return {
      category,
      amount: amounts.allocation,
      actual: amounts.actualAllocation,
      remaining: amounts.remaining,
      status: amounts.status,
      calculatedFromSubcategories: amounts.calculatedFromSubcategories,
      autoTracked: loanAllocation > 0 || category.system_key === "groceries" || category.system_key === "credit_cards",
      loanSynced: loanAllocation > 0,
    };
  });
  const actualSpendingTotal = categoryActualAllocation(
    allocationRows.map((row) => row.actual),
  );
  const displayRemaining = roundMoney(displayIncome - actualSpendingTotal);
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
        ...(Number(modalPeriodPlan?.carry_forward_snapshot ?? 0) > 0
          ? [{ name: "Unallocated funds carried forward", monthlyAmount: Number(modalPeriodPlan?.carry_forward_snapshot) }]
          : []),
      ];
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
        const modalActualValues = readSavedActualAllocations(budgetOwnerId, chartPeriod);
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
          actualAllocation: category.system_key === "groceries"
            ? modalPeriodActuals.grocerySpend
            : category.system_key === "credit_cards"
              ? modalPeriodActuals.cardSpend
              : Number(modalActualValues[category.id]) || 0,
          subcategories: categorySubcategories,
          subcategoryActualAllocations: modalActualValues,
          additionalChildAllocations: cardIds.map((id) =>
            data.cardAllocations.find(
              (row) => row.plan_id === modalPeriodPlan?.id && row.card_id === id,
            )?.amount ?? 0,
          ),
          additionalChildActualAllocations: cardIds.map((id) =>
            cardActualAllocation(id, chartPeriod, modalPeriodActuals.currency, data.cardPayments),
          ),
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
    modalAllocationRows.map((row) => row.actual),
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
    { name: "Income", amount: modalComparison.income, color: "#08a84f" },
    { name: "Allocated budget", amount: modalComparison.allocated, color: "#3c82c4" },
    { name: "Actual spending", amount: modalComparison.actual, color: "#d28a28" },
    { name: "Remaining funds", amount: modalComparison.remaining, color: "#24a69a" },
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

  return (
    <div className="page-content budget-content">
      {budgetTab !== "loans" && <div className="page-heading budget-heading">
        <div><h1>Budget Management</h1><p>Plan income and monitor spending across your connected modules.</p></div>
        {budgetTab === "plan" && <div className="budget-heading-actions">
          <label className="budget-month-control">Budget month
            <input required type="month" value={selectedMonth} onChange={(event) => { if (event.target.value) setSelectedMonth(event.target.value); }} />
          </label>
          {selectedPlan && selectedMonth === currentDate.slice(0, 7) && !selectedPlan.closed_at
            ? <button className="button primary" type="button" disabled={previewMode || loading || hasUnsavedChanges} onClick={() => {
                setCloseBudgetError("");
                setCarryUnallocated(true);
                setShowCloseBudget(true);
              }}><Archive size={15} /> Close &amp; start next budget</button>
            : !previewMode && (!selectedPlan || selectedPlan.closed_at)
              ? <button className="button primary" type="button" disabled={loading} onClick={openBudgetSetup}><Plus size={15} /> {selectedPlan ? "Set up next budget" : "Create budget"}</button>
              : null}
        </div>}
      </div>}
      <nav className="budget-tab-bar" aria-label="Budget sections">
        <button type="button" className={budgetTab === "plan" ? "active" : ""} onClick={() => { setBudgetTab("plan"); window.history.replaceState(null, "", window.location.pathname); }}><WalletCards size={14} /> Budget Plan</button>
        <button type="button" className={budgetTab === "loans" ? "active" : ""} onClick={() => { setBudgetTab("loans"); window.history.replaceState(null, "", `${window.location.pathname}?tab=loan-management`); }}><Circle size={14} /> Loan Management <span>NEW</span></button>
        <button type="button" className={budgetTab === "analytics" ? "active" : ""} onClick={() => { setBudgetTab("analytics"); window.history.replaceState(null, "", `${window.location.pathname}?tab=analytics`); }}><TrendingUp size={14} /> Debt Snowball / Analytics</button>
      </nav>
      {previewMode && <div className="budget-info" role="status">Sign in to save income sources and monthly budget plans.</div>}
      {loading && <section className="panel budget-loading"><span className="spinner" />Loading budget data…</section>}
      {dataError && <div className="budget-error" role="alert">{dataError}</div>}
      {error && <div className="toast toast-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}
      {notice && !error && <div className="toast" role="status"><Check size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14} /></button></div>}
      {isHistorical && selectedPlan && <div className="budget-info" role="status">{monthName(selectedMonth)} is {isClosed ? "closed" : "a saved historical plan"}. Its income and allocations cannot be changed.</div>}

      {budgetTab === "plan" && <>
      <div className="budget-cutoff-toolbar">
        <span className="budget-cutoff-enabled"><Check size={12} /> Cutoff Split Enabled</span>
        <div role="group" aria-label="Budget cutoff filter">
          <button type="button" className={cutoffView === "all" ? "active" : ""} onClick={() => setCutoffView("all")}>All Month</button>
          <button type="button" className={cutoffView === "cutoff_1" ? "active" : ""} onClick={() => setCutoffView("cutoff_1")}>1st Cutoff Only</button>
          <button type="button" className={cutoffView === "cutoff_2" ? "active" : ""} onClick={() => setCutoffView("cutoff_2")}>2nd Cutoff Only</button>
        </div>
        <button type="button" className="button secondary small" disabled={planLocked} onClick={() => setShowPaydayManager(true)}>Manage Paydays</button>
      </div>
      <section className="budget-summary-grid" aria-label="Monthly budget summary">
        <BudgetMetric
          theme="income"
          icon={WalletCards}
          label="Available Income"
          value={money(summary.availableIncome, actuals.currency)}
          badge="+100% total"
          subtitle={`Total monthly earnings • ${planIncomeDistribution.length} ${planIncomeDistribution.length === 1 ? "source" : "sources"}`}
        />
        <BudgetMetric
          theme="allocated"
          icon={ClipboardList}
          label="Allocated"
          value={money(summary.allocated, actuals.currency)}
          badge={`${allocationPercentage.toFixed(1)}% allocated`}
          subtitle={`Planned in budget • ${allocationPercentage.toFixed(1)}% of income`}
        />
        <BudgetMetric
          theme="unallocated"
          icon={Scale}
          label="Unallocated Income"
          value={money(summary.unallocatedIncome, actuals.currency)}
          badge={`${displayIncome > 0 ? Math.max(0, displayUnallocated / displayIncome * 100).toFixed(1) : "0.0"}% unallocated`}
          subtitle={`Unassigned funds • ${displayIncome > 0 ? Math.max(0, displayUnallocated / displayIncome * 100).toFixed(1) : "0.0"}% left to plan`}
          over={summary.unallocatedIncome < 0}
        />
        <BudgetMetric
          theme="spending"
          icon={ReceiptText}
          label="Actual spending"
          value={money(actualSpendingTotal, actuals.currency)}
          badge={`${allocationTotal > 0 ? actualSpendingTotal / allocationTotal * 100 > 999 ? "999+" : (actualSpendingTotal / allocationTotal * 100).toFixed(1) : "0.0"}% spent`}
          subtitle={`Recorded expenses • ${allocationTotal > 0 ? (actualSpendingTotal / allocationTotal * 100).toFixed(1) : "0.0"}% of allocated`}
        />
      </section>

      <section className="budget-charts-grid" aria-label="Budget charts">
        <ChartCard title="Income distribution" empty={!chartIncomeDistribution.length} onExpand={(trigger) => openExpandedChart("income-distribution", trigger)}>
          <div className="budget-chart-content"><div className="budget-pie" role="img" aria-label={`Income distribution totaling ${money(displayIncome, actuals.currency)}`} style={{ background: gradient(incomeValues) }} /><div className="budget-chart-legend"><strong className="budget-chart-total">{money(displayIncome, actuals.currency)}</strong>{chartIncomeDistribution.map((source, index) => <span key={`${source.name}-${index}`}><i style={{ background: chartColors[index % chartColors.length] }} />{source.name}<strong>{money(source.monthlyAmount, actuals.currency)}</strong></span>)}</div></div>
        </ChartCard>
        <ChartCard title="Budget allocation" empty={!allocationValues.length} onExpand={(trigger) => openExpandedChart("budget-allocation", trigger)}>
          <div className="budget-chart-content"><div className="budget-donut" style={{ background: gradient(allocationValues) }}><span>{money(allocationTotal, actuals.currency)}</span></div><div className="budget-chart-legend">{allocationRows.filter((row) => row.amount > 0).map(({ category, amount }) => <span key={category.id}><i style={{ background: category.color }} />{category.name}<strong>{money(amount, actuals.currency)}</strong></span>)}</div></div>
        </ChartCard>
        <ChartCard title="Income vs budget" empty={!displayIncome && !allocationTotal && !actualSpendingTotal} onExpand={(trigger) => openExpandedChart("income-vs-budget", trigger)}>
          <div className="budget-bar-chart">{[
            ["Income", displayIncome, "#08a84f"],
            ["Allocated budget", allocationTotal, "#3c82c4"],
            ["Actual spending", actualSpendingTotal, "#d28a28"],
            ["Remaining funds", Math.max(displayRemaining, 0), "#24a69a"],
          ].map(([label, amount, color]) => <div className="budget-bar-row" key={String(label)}><span>{label}</span><div><i style={{ width: `${Math.min(100, Number(amount) / chartMaximum * 100)}%`, background: String(color) }} /></div><strong>{money(Number(amount), actuals.currency)}</strong></div>)}</div>
        </ChartCard>
      </section>

      <div className="budget-main-grid">
        <div className="budget-left-column">
          <section className="panel budget-section budget-income-panel">
            <div className="panel-heading"><div className="section-title"><TrendingUp size={18} /><h2>Income sources</h2></div><button className="button secondary small" disabled={previewMode} onClick={() => { setIncomeDraft(createIncomeDraft(undefined, defaultCurrency, `${currentDate.slice(0, 7)}-01`)); setShowIncomeForm(true); }}><Plus size={14} /> Add income</button></div>
            <div className="budget-income-total"><span>Total recurring monthly income</span><strong>{incomeCurrencyTotals.length ? incomeCurrencyTotals.map((row) => money(row.amount, row.currency)).join(" · ") : money(0, defaultCurrency)}</strong></div>
            {selectedPlan && <div className="budget-income-snapshot"><strong>Saved income snapshot · {selectedPlan.currency}</strong>{planIncomeDistribution.map((source, index) => <span key={`${source.name}-${index}`}>{source.name}<b>{money(source.monthlyAmount, selectedPlan.currency)}</b></span>)}<span>Starting amounts<b>{money(Number(selectedPlan.starting_amount_snapshot), selectedPlan.currency)}</b></span><span>Carried forward<b>{money(Number(selectedPlan.carry_forward_snapshot), selectedPlan.currency)}</b></span></div>}
            {monthlySourceRows.length ? <div className="budget-source-list">{monthlySourceRows.map(({ source, monthlyAmount }) => <article className={!source.active ? "budget-source inactive" : "budget-source"} key={source.id}>
              <div className="budget-source-copy"><strong>{source.name}</strong><span>{incomeTypes.find(([value]) => value === source.income_type)?.[1] ?? source.income_type} · {source.frequency}</span>{source.starting_amount_enabled && <small>Starting amount · {money(Number(source.starting_amount), source.currency)}</small>}{source.notes && <small>{source.notes}</small>}</div>
              <div className="budget-source-value"><strong>{money(monthlyAmount, source.currency)}</strong><small>per month{!source.active ? " · inactive" : ""}</small></div>
              <div className="budget-source-actions"><button className="icon-button" disabled={previewMode} aria-label={`Edit ${source.name}`} onClick={() => { setIncomeDraft(createIncomeDraft(source)); setShowIncomeForm(true); }}><PencilLine size={15} /></button><button className="icon-button danger-text" disabled={previewMode} aria-label={`Remove ${source.name}`} title={`Remove ${source.name}`} onClick={() => void deleteIncome(source)}><Trash2 size={15} /></button></div>
            </article>)}</div> : <p className="budget-empty-copy">Add income sources to calculate monthly income.</p>}
          </section>

          <section className="panel budget-summary-insights" aria-label="Budget summary and insights">
            <div className="panel-heading"><div className="section-title"><WalletCards size={18} /><h2>Budget Summary &amp; Insights</h2></div></div>
            <div className="budget-summary-insights-grid">
              <article><span>Available Income</span><strong>{money(displayIncome, actuals.currency)}</strong></article>
              <article><span>Allocated</span><strong>{money(allocationTotal, actuals.currency)}</strong></article>
              <article><span>Unallocated Income</span><strong className={displayUnallocated < 0 ? "budget-over-limit" : ""}>{money(displayUnallocated, actuals.currency)}</strong></article>
              <article><span>Allocation Percentage</span><strong>{allocationPercentage.toFixed(1)}%</strong></article>
              <article><span>Total Budget Categories</span><strong>{data.categories.length}</strong></article>
              <article><span>Largest Allocation Category</span><strong>{largestAllocationCategory?.amount ? largestAllocationCategory.name : actuals.topCategory?.category_name ?? "—"}</strong></article>
            </div>
          </section>
        </div>

        <section className="panel budget-section budget-allocation-panel">
          <div className="panel-heading"><div><div className="section-title"><WalletCards size={18} /><h2>Category Budget</h2></div><p>Set allocations and see actual spending together for {monthName(selectedMonth)}.</p></div><div className="budget-category-header-actions"><button className="text-button danger-text" type="button" disabled={previewMode || !data.categories.some((category) => !category.system_key)} onClick={(event) => requestDeleteAllCustomCategories(event.currentTarget)}>Delete all custom</button><button id="add-budget-category" className="button secondary small" disabled={previewMode} onClick={() => { setCategoryDraft(createCategoryDraft()); setShowCategoryForm(true); }}><Plus size={14} /> Add category</button></div></div>
          <form onSubmit={(event) => void savePlan(event)}>
            <section className={`budget-cutoff-overview active-${cutoffView}`} aria-label="Payday cutoff cash flow">
              <CutoffOverviewCard
                title="All Month"
                subtitle="Full-month cash flow"
                view="all"
                activeView={cutoffView}
                currency={actuals.currency}
                income={displayIncome}
                allocated={allocationTotal}
              />
              <CutoffOverviewCard
                title={paydayCutoffs[0].label}
                subtitle={currencyIncomeSources.filter((source) => paydayCutoffs[0].incomeSourceIds.includes(source.id)).map((source) => source.name).join(" · ") || "50% of unassigned income"}
                view="cutoff_1"
                activeView={cutoffView}
                currency={actuals.currency}
                income={cutoffIncomes.cutoff1}
                allocated={cutoffTotals.cutoff1}
              />
              <CutoffOverviewCard
                title={paydayCutoffs[1].label}
                subtitle={currencyIncomeSources.filter((source) => paydayCutoffs[1].incomeSourceIds.includes(source.id)).map((source) => source.name).join(" · ") || "50% of unassigned income"}
                view="cutoff_2"
                activeView={cutoffView}
                currency={actuals.currency}
                income={cutoffIncomes.cutoff2}
                allocated={cutoffTotals.cutoff2}
              />
            </section>
            <label className="form-field budget-starting-mode">Starting amount behavior
              <select value={startingAmountMode} disabled={planLocked} onChange={(event) => setPlanModeDraftState({ month: selectedMonth, value: event.target.value as StartingAmountMode })}>
                <option value="carry_forward">Carry forward unallocated funds (default)</option>
                <option value="reset_monthly">Add starting amounts again every month</option>
              </select>
              <small>{startingAmountMode === "carry_forward" ? "The previous plan's unallocated balance is added to this month's recurring income." : "Each enabled source's starting amount is added again; no prior balance is carried forward."}</small>
            </label>
            <div className="budget-category-table-wrap">
              <table className={`budget-category-table cutoff-view-${cutoffView}`}>
                <caption className="sr-only">Editable category allocations for {monthName(selectedMonth)}</caption>
                <thead><tr><th scope="col">Category / Subcategory</th><th scope="col" className="budget-money-cell">Total Allocated</th><th scope="col" className="budget-money-cell cutoff-1-column">1st Cutoff Split</th><th scope="col" className="budget-money-cell cutoff-2-column">2nd Cutoff Split</th><th scope="col">Split Mode</th><th scope="col" className="budget-money-cell">Used / Actual</th><th scope="col" className="budget-money-cell">Remaining</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
                <tbody>
                  {allocationRows.map(({ category, amount, actual, remaining, status, calculatedFromSubcategories, autoTracked, loanSynced }) => {
                    const categoryHasCardChildren = category.system_key === "credit_cards";
                    const hasSubcategories = calculatedFromSubcategories || categoryHasCardChildren;
                    const canEditCategoryActual = !hasSubcategories && !loanSynced;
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
                              <input id={`allocation-${category.id}`} aria-describedby={hasInvalidSubcategoryAllocations ? "subcategory-allocation-error" : cardAllocationsExceedParent(creditCardAllocation, cardAllocationDraft) && category.system_key === "credit_cards" ? "card-allocation-error" : undefined} type="number" min="0" step="0.01" inputMode="decimal" value={allocationDraft[category.id] ?? ""} disabled={planLocked} placeholder="0.00" onChange={(event) => {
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
                        <td data-label="Actual Spent" className="budget-money-cell">{canEditCategoryActual
                          ? <div className="budget-actual-control">
                              <div>
                                <input
                                  aria-label={`Actual spent for ${category.name}`}
                                  aria-invalid={Boolean(actualErrors[category.id])}
                                  aria-describedby={actualErrors[category.id] ? `actual-error-${category.id}` : undefined}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  inputMode="decimal"
                                  disabled={planLocked}
                                  value={actualAllocationDraft[category.id] ?? String(roundMoney(actual))}
                                  onChange={(event) => updateCategoryActualSpent(category.id, event.target.value)}
                                />
                                <button
                                  className="button secondary small budget-use-allocation"
                                  type="button"
                                  disabled={planLocked || saving}
                                  aria-label={`Set actual spent equal to allocation for ${category.name}`}
                                  onClick={() => setActualFromAllocation(category.id, amount)}
                                ><RefreshCw size={12} /> Use allocation</button>
                              </div>
                              {actualFeedbackId === category.id && <small className="budget-actual-feedback" role="status"><Check size={11} /> Actual spent updated to allocation</small>}
                              {actualErrors[category.id] && <small id={`actual-error-${category.id}`} className="budget-inline-error" role="alert">{actualErrors[category.id]}</small>}
                            </div>
                          : <span className={calculatedFromSubcategories || loanSynced ? "budget-calculated-value budget-synced-actual-value" : undefined}>{money(actual, actuals.currency)}{loanSynced && <small><Check size={10} /> Synced from Loans</small>}</span>}</td>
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
                        {category.system_key === "credit_cards" && activeCards.map((card) => {
                          const cardAllocation = Number(cardAllocationDraft[card.id]) || 0;
                          const cardActual = cardActualAllocation(card.id, selectedMonth, actuals.currency, data.cardPayments);
                          const cardSplit = effectiveSplitDraft[`card:${card.id}`] ?? allocationSplitFor(cardAllocation);
                          return <tr className="budget-subcategory-row" key={`card-${card.id}`}><td data-label="Category / Subcategory"><span className="budget-subcategory-name">{card.name}<small>Credit card</small></span></td><td data-label="Allocation" className="budget-money-cell"><input aria-label={`${card.name} sub-allocation`} type="number" min="0" step="0.01" inputMode="decimal" disabled={planLocked} value={cardAllocationDraft[card.id] ?? ""} placeholder="0.00" onChange={(event) => { const value = event.target.value; if (isValidAllocationInput(value)) setCardAllocationDraftState({ month: selectedMonth, values: { ...cardAllocationDraft, [card.id]: value } }); }} /></td><td data-label="1st Cutoff Split" className="budget-money-cell cutoff-1-column"><button type="button" className="budget-split-amount" disabled={planLocked} onClick={() => setSplitEditor({ id: `card:${card.id}`, label: card.name, total: cardAllocation })}>{money(Number(cardSplit.cutoff1Amount), actuals.currency)}</button></td><td data-label="2nd Cutoff Split" className="budget-money-cell cutoff-2-column"><button type="button" className="budget-split-amount" disabled={planLocked} onClick={() => setSplitEditor({ id: `card:${card.id}`, label: card.name, total: cardAllocation })}>{money(Number(cardSplit.cutoff2Amount), actuals.currency)}</button></td><td data-label="Split Mode"><select className="budget-split-select" aria-label={`Split mode for ${card.name}`} disabled={planLocked} value={cardSplit.splitMode} onChange={(event) => { const mode = event.target.value as AllocationSplitMode; if (mode === "CUSTOM") setSplitEditor({ id: `card:${card.id}`, label: card.name, total: cardAllocation }); else setAllocationSplit(`card:${card.id}`, cardAllocation, mode); }}><option value="FULL_1ST">100% 1st</option><option value="FULL_2ND">100% 2nd</option><option value="SPLIT_50_50">50 / 50</option><option value="CUSTOM">Custom</option></select></td><td data-label="Actual Spent" className="budget-money-cell budget-synced-actual"><span>{money(cardActual, actuals.currency)}</span><small><Check size={11} /> Synced from Cards</small></td><td data-label="Remaining" className={`budget-money-cell${cardActual > cardAllocation ? " budget-over-limit" : ""}`}>{money(cardAllocation - cardActual, actuals.currency)}</td><td data-label="Status">—</td><td data-label="Actions" /></tr>;
                        })}
                        {subcategoryDrafts.filter((subcategory) => subcategory.categoryId === category.id).map((subcategory) => {
                          const isEditing = editingSubcategoryId === subcategory.id;
                          const editError = validateSubcategoryDraft({ name: editingSubcategoryDraft.name, allocation: editingSubcategoryDraft.allocation, rows: subcategoryDrafts, categoryId: category.id, excludeId: subcategory.id });
                          const editInvalid = Boolean(editError);
                          const subcategorySplit = effectiveSplitDraft[`subcategory:${subcategory.id}`] ?? allocationSplitFor(subcategory.allocation);
                          return <tr className={`budget-subcategory-row${isEditing ? " editing" : ""}`} key={subcategory.id}>
                            <td data-label="Category / Subcategory">{isEditing ? <label className="budget-subcategory-name-input"><span className="sr-only">Subcategory name</span><input aria-label={`Edit ${subcategory.name} name`} maxLength={80} value={editingSubcategoryDraft.name} onChange={(event) => setEditingSubcategoryDraft({ ...editingSubcategoryDraft, name: event.target.value })} /></label> : <span className="budget-subcategory-name">{subcategory.name}</span>}</td>
                            <td data-label="Allocation" className="budget-money-cell"><input aria-label={`Edit ${subcategory.name} allocation`} type="number" min="0" step="0.01" inputMode="decimal" disabled={planLocked} value={subcategory.allocation} onChange={(event) => {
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
                            <td data-label="Actual Spent" className="budget-money-cell"><div className="budget-actual-control">
                              <div>
                                <input
                                  aria-label={`Actual spent for ${subcategory.name}`}
                                  aria-invalid={Boolean(actualErrors[subcategory.id])}
                                  aria-describedby={actualErrors[subcategory.id] ? `actual-error-${subcategory.id}` : undefined}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  inputMode="decimal"
                                  disabled={planLocked}
                                  value={actualAllocationDraft[subcategory.id] ?? "0"}
                                  onChange={(event) => updateCategoryActualSpent(subcategory.id, event.target.value)}
                                />
                                <button
                                  className="button secondary small budget-use-allocation"
                                  type="button"
                                  disabled={planLocked || saving}
                                  aria-label={`Set actual spent equal to allocation for ${subcategory.name}`}
                                  onClick={() => setActualFromAllocation(subcategory.id, Number(subcategory.allocation) || 0)}
                                ><RefreshCw size={12} /> Use allocation</button>
                              </div>
                              {actualFeedbackId === subcategory.id && <small className="budget-actual-feedback" role="status"><Check size={11} /> Actual spent updated to allocation</small>}
                              {actualErrors[subcategory.id] && <small id={`actual-error-${subcategory.id}`} className="budget-inline-error" role="alert">{actualErrors[subcategory.id]}</small>}
                            </div></td><td data-label="Remaining" className={`budget-money-cell${(Number(subcategory.allocation) || 0) - (Number(actualAllocationDraft[subcategory.id]) || 0) < 0 ? " budget-over-limit" : ""}`}>{money((Number(subcategory.allocation) || 0) - (Number(actualAllocationDraft[subcategory.id]) || 0), actuals.currency)}</td><td data-label="Status">—</td>
                            <td data-label="Actions" className="budget-category-actions">{isEditing ? <><button className="text-button" type="button" onClick={() => setEditingSubcategoryId(null)}>Cancel</button><button className="button primary small" type="button" disabled={editInvalid} onClick={() => applySubcategoryEdit(category, subcategory)}>Apply Changes</button>{editInvalid && <small className="budget-inline-error" role="alert">{editError}</small>}</> : <><button className="icon-button" type="button" disabled={planLocked || editingSubcategoryId !== null || creatingSubcategoryFor !== null} aria-label={`Edit ${subcategory.name}`} onClick={() => beginEditingSubcategory(subcategory)}><PencilLine size={14} /></button>                            <button className="icon-button danger-text" type="button" disabled={planLocked} aria-label={`Delete ${subcategory.name}`} onClick={() => setDeleteSubcategoryTarget({ row: subcategory, parentCategoryId: category.id, parentName: category.name })}><Trash2 size={14} /></button></>}</td>
                          </tr>;
                        })}
                        {creatingSubcategoryFor === category.id && (() => {
                          const createError = validateSubcategoryDraft({ name: newSubcategoryDraft.name, allocation: newSubcategoryDraft.allocation, rows: subcategoryDrafts, categoryId: category.id });
                          const invalid = Boolean(createError);
                          return <tr className="budget-subcategory-row editing"><td data-label="Category / Subcategory"><label className="budget-subcategory-name-input"><span className="sr-only">New subcategory name</span><input autoFocus aria-label={`New subcategory name for ${category.name}`} maxLength={80} value={newSubcategoryDraft.name} onChange={(event) => setNewSubcategoryDraft({ ...newSubcategoryDraft, name: event.target.value })} placeholder="Subcategory name" /></label></td><td data-label="Allocation" className="budget-money-cell"><input aria-label={`New subcategory allocation for ${category.name}`} type="number" min="0" step="0.01" inputMode="decimal" value={newSubcategoryDraft.allocation} onChange={(event) => { if (isValidAllocationInput(event.target.value)) setNewSubcategoryDraft({ ...newSubcategoryDraft, allocation: event.target.value }); }} placeholder="0.00" /></td><td data-label="1st Cutoff Split">100% on save</td><td data-label="2nd Cutoff Split">₱0.00</td><td data-label="Split Mode">1st</td><td data-label="Actual Spent" className="budget-money-cell">—</td><td data-label="Remaining" className="budget-money-cell">—</td><td data-label="Status">—</td><td data-label="Actions" className="budget-category-actions"><button className="text-button" type="button" onClick={() => { setCreatingSubcategoryFor(null); setNewSubcategoryDraft({ name: "", allocation: "" }); }}>Cancel</button><button className="button primary small" type="button" disabled={invalid || addingSubcategory} onClick={() => addSubcategoryToDraft(category)}>Add Subcategory</button>{invalid && newSubcategoryDraft.name && <small className="budget-inline-error" role="alert">{createError}</small>}</td></tr>;
                        })()}
                      </Fragment>}
                    </Fragment>
                  );})}
                </tbody>
              </table>
            </div>
            <p className="budget-card-actual-note"><Circle size={13} aria-hidden="true" /> Credit card actuals update automatically from payments dated within the selected budget period.</p>
            <label className="form-field budget-plan-notes">Plan notes<textarea rows={2} maxLength={500} disabled={planLocked} value={planNotes} onChange={(event) => setPlanNotesState({ month: selectedMonth, value: event.target.value })} placeholder="Notes for this month" /></label>
            <div className="budget-validation-row"><span>Available Income</span><strong>{money(displayIncome, actuals.currency)}</strong><span>Allocated</span><strong>{money(allocationTotal, actuals.currency)}</strong><span>Unallocated Income</span><strong className={allocationTotal > displayIncome ? "budget-over-limit" : ""}>{money(displayIncome - allocationTotal, actuals.currency)}</strong></div>
            {allocationTotal > displayIncome && <p className="budget-validation-error" role="alert">Allocation exceeds available income.</p>}
            {cardAllocationTotal > creditCardAllocation && <p id="card-allocation-error" className="budget-validation-error" role="alert">Card sub-allocations exceed the Credit Cards category budget.</p>}
            {hasInvalidSubcategoryAllocations && <p id="subcategory-allocation-error" className="budget-validation-error" role="alert">Subcategory allocations exceed their parent category budget.</p>}
            <div className="budget-save-bar">
              <span className={hasUnsavedChanges ? "budget-unsaved" : "budget-saved"} role="status"><i aria-hidden="true" />{hasUnsavedChanges ? "Unsaved Changes" : "All changes saved"}</span>
              <span className="budget-cutoff-save-summary">Total Allocated: <strong>{money(cutoffView === "cutoff_1" ? cutoffTotals.cutoff1 : cutoffView === "cutoff_2" ? cutoffTotals.cutoff2 : allocationTotal, actuals.currency)}</strong> ({cutoffView === "cutoff_1" ? paydayCutoffs[0].label : cutoffView === "cutoff_2" ? paydayCutoffs[1].label : "All Month"})</span>
              <div><button type="button" className="button secondary" disabled={planLocked || saving || !hasUnsavedChanges} onClick={discardPlanChanges}>Discard Changes</button>              <button type="submit" className="button primary" disabled={planLocked || saving || loading || !hasUnsavedChanges || allocationTotal > displayIncome || cardAllocationTotal > creditCardAllocation || hasInvalidSubcategoryAllocations || hasInvalidActualSpending}>{saving ? "Saving…" : "Save Monthly Plan"}</button></div>
            </div>
          </form>
        </section>
      </div>

      {actuals.foreignSpending.length > 0 && <p className="budget-currency-note">Other-currency spending is not converted into this plan: {actuals.foreignSpending.map((item) => money(item.amount, item.currency)).join(" · ")}.</p>}

      </>}

      {budgetTab === "loans" && <LoanManagement
        previewMode={previewMode}
        currentDate={currentDate}
        currency={actuals.currency}
        selectedMonth={selectedMonth}
        data={data}
        onRefresh={onRefresh}
      />}

      {budgetTab === "analytics" && <section className="panel loan-analytics-placeholder">
        <TrendingUp size={30} />
        <h2>Debt Snowball / Analytics</h2>
        <p>Payoff strategy comparisons and debt analytics are coming soon.</p>
      </section>}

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
          <div className="modal-heading"><div><h2 id="budget-split-title">Payday Split</h2><p>{splitEditor.label} · {money(splitEditor.total, actuals.currency)}</p></div><button className="icon-button" type="button" onClick={() => setSplitEditor(null)} aria-label="Close"><X size={18} /></button></div>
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
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setSplitEditor(null)}>Cancel</button><button type="button" className="button primary" onClick={() => { setCustomAllocationSplit(splitEditor.id, splitEditor.total, cutoff1Amount); setSplitEditor(null); }}>Save Split</button></div>
        </section></div>;
      })()}

      {showPaydayManager && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowPaydayManager(false); }}><section className="modal-card budget-payday-modal" role="dialog" aria-modal="true" aria-labelledby="budget-payday-title">
        <div className="modal-heading"><div><h2 id="budget-payday-title">Manage Paydays</h2><p>Assign income sources to the cutoff that funds the allocation.</p></div><button className="icon-button" type="button" onClick={() => setShowPaydayManager(false)} aria-label="Close"><X size={18} /></button></div>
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
        <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setPaydayDraftState({ month: "", values: [] })}>Reset</button><button type="button" className="button primary" onClick={() => setShowPaydayManager(false)}>Done</button></div>
      </section></div>}

      {showIncomeForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowIncomeForm(false); }}><section className="modal-card budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-income-title">
        <div className="modal-heading"><div><h2 id="budget-income-title">{incomeDraft.id ? "Edit income source" : "Add income source"}</h2><p>{incomeDraft.id ? `This source is saved in ${incomeDraft.currency}.` : `New sources use your workspace default currency (${defaultCurrency}).`}</p></div><button className="icon-button" onClick={() => setShowIncomeForm(false)} aria-label="Close"><X size={18} /></button></div>
        <form className="form-stack" onSubmit={(event) => void saveIncome(event)}>
          <label className="form-field">Income name<input required maxLength={100} value={incomeDraft.name} onChange={(event) => setIncomeDraft({ ...incomeDraft, name: event.target.value })} placeholder="Primary salary" /></label>
          <div className="form-grid"><label className="form-field">Income type<select value={incomeDraft.income_type} onChange={(event) => setIncomeDraft({ ...incomeDraft, income_type: event.target.value })}>{incomeTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="form-field">Frequency<select value={incomeDraft.frequency} onChange={(event) => setIncomeDraft({ ...incomeDraft, frequency: event.target.value })}>{incomeFrequencies.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
          <label className="form-field">Amount ({incomeDraft.currency})<input required type="number" min="0.01" step="0.01" value={incomeDraft.amount} onChange={(event) => setIncomeDraft({ ...incomeDraft, amount: event.target.value })} /></label>
          <label className="budget-active-toggle"><input type="checkbox" checked={incomeDraft.starting_amount_enabled} onChange={(event) => setIncomeDraft({ ...incomeDraft, starting_amount_enabled: event.target.checked, starting_amount_month: event.target.checked ? `${currentDate.slice(0, 7)}-01` : incomeDraft.starting_amount_month })} /> Include a starting budget amount</label>
          {incomeDraft.starting_amount_enabled && <label className="form-field">Starting budget amount ({incomeDraft.currency})<input required type="number" min="0" step="0.01" value={incomeDraft.starting_amount} onChange={(event) => setIncomeDraft({ ...incomeDraft, starting_amount: event.target.value, starting_amount_month: `${currentDate.slice(0, 7)}-01` })} /><small>Available from {monthName(currentDate.slice(0, 7))}. Carry-forward adds it once; monthly reset adds it each month.</small></label>}
          <div className="budget-income-projection"><span>Recurring monthly amount</span><strong>{money(monthlyIncomeAmount(Number(incomeDraft.amount) || 0, incomeDraft.frequency), incomeDraft.currency)}</strong><span>Projected available funds · {monthName(selectedMonth)}</span><strong>{money(incomeDraftProjection.available, planCurrency)}</strong></div>
          <label className="form-field">Notes<input maxLength={500} value={incomeDraft.notes} onChange={(event) => setIncomeDraft({ ...incomeDraft, notes: event.target.value })} /></label>
          <label className="budget-active-toggle"><input type="checkbox" checked={incomeDraft.active} onChange={(event) => setIncomeDraft({ ...incomeDraft, active: event.target.checked })} /> Active income source</label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowIncomeForm(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save income"}</button></div>
        </form>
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
        <div className="modal-heading"><div><h2 id="budget-category-title">{categoryDraft.id ? "Edit budget category" : "Add budget category"}</h2><p>Category changes apply to the current and future plans.</p></div><button className="icon-button" onClick={() => setShowCategoryForm(false)} aria-label="Close"><X size={18} /></button></div>
        <form className="form-stack" onSubmit={(event) => void saveCategory(event)}>
          <label className="form-field">Category name<input required maxLength={80} value={categoryDraft.name} onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })} /></label>
          <label className="form-field">Color<input type="color" value={categoryDraft.color} onChange={(event) => setCategoryDraft({ ...categoryDraft, color: event.target.value })} /></label>
          <fieldset className="budget-icon-picker"><legend>Icon</legend><div>{iconOptions.map(([value, label]) => <button key={value} className={categoryDraft.icon === value ? "selected" : ""} type="button" aria-pressed={categoryDraft.icon === value} aria-label={`Use ${label} icon`} title={label} onClick={() => setCategoryDraft({ ...categoryDraft, icon: value })}><IconForCategory name={value} /><span>{label}</span></button>)}</div></fieldset>
          <label className="form-field">Notes<input maxLength={500} value={categoryDraft.notes} onChange={(event) => setCategoryDraft({ ...categoryDraft, notes: event.target.value })} /></label>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowCategoryForm(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save category"}</button></div>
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
        <input type="checkbox" checked={carryForward} onChange={(event) => onCarryForwardChange(event.target.checked)} />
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
    <section ref={dialogRef} className="modal-card delete-modal budget-category-delete" role="alertdialog" aria-modal="true" aria-labelledby="category-delete-title" aria-describedby="category-delete-description">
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

  return <div className="modal-backdrop" role="presentation"><section ref={dialogRef} className="modal-card delete-modal budget-subcategory-delete" role="alertdialog" aria-modal="true" aria-labelledby="subcategory-delete-title" aria-describedby="subcategory-delete-description">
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
      setError("Connect Supabase to record card payments.");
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
      setError("Connect Supabase to update card payments.");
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

function InteractiveDonut({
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
          key={item.name}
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
  theme: "income" | "allocated" | "unallocated" | "spending";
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
  activeView,
  currency,
  income,
  allocated,
}: {
  title: string;
  subtitle: string;
  view: CutoffView;
  activeView: CutoffView;
  currency: string;
  income: number;
  allocated: number;
}) {
  const remaining = roundMoney(income - allocated);
  const allocatedPercentage = income > 0 ? allocated / income * 100 : allocated > 0 ? 100 : 0;
  return <article className={`panel budget-cutoff-card ${activeView !== "all" && activeView === view ? "selected" : ""} ${remaining < 0 ? "over" : ""}`} data-cutoff-view={view}>
    <div className="budget-cutoff-card-heading"><div><span>{title}</span><small>{subtitle}</small></div><b>{allocatedPercentage.toFixed(1)}% allocated</b></div>
    <div><span><small>{view === "all" ? "Available Income" : "Income"}</small><strong>{money(income, currency)}</strong></span><span><small>Allocated</small><strong>{money(allocated, currency)}</strong></span><span><small>{remaining < 0 ? "Over-allocated" : "Unallocated / Remaining"}</small><strong className={remaining < 0 ? "budget-over-limit" : ""}>{money(remaining, currency)}</strong></span></div>
  </article>;
}

function ChartCard({ title, empty, children, onExpand }: { title: string; empty: boolean; children: React.ReactNode; onExpand: (trigger: HTMLButtonElement) => void }) {
  return <section className="panel budget-chart-card"><div className="panel-heading"><div className="section-title"><TrendingUp size={17} /><h2>{title}</h2></div><button className="icon-button budget-chart-expand" type="button" aria-label={`Expand ${title}`} onClick={(event) => onExpand(event.currentTarget)} disabled={empty}><Maximize2 size={14} /></button></div>{empty ? <p className="budget-empty-copy">Save income or a monthly plan to see this chart.</p> : children}</section>;
}
