"use client";

import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CreditCard,
  FileText,
  Landmark,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Plus,
  PiggyBank,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { dashboardGreeting, normalizeUsername, USERNAME_MAX_LENGTH } from "@/lib/personalization";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { GroceryModule } from "@/components/grocery-module";
import { BudgetModule, CardPaymentsPanel } from "@/components/budget-module";
import { IncomeManagement } from "@/components/income-management";
import { SheetHeader } from "@/components/sheet-header";
import { LoanManagement } from "@/components/loan-management";
import { expenseCategoriesFor, QuickAddExpense } from "@/components/quick-add-expense";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  calculateBudgetActuals,
  defaultNearLimitPercentage,
  normalizeNearLimitPercentage,
  normalizePaydayCutoffs,
  validateNearLimitPercentage,
} from "@/lib/budget";
import { cardCycleSummary, cardStatementBreakdown, phpMoney } from "@/lib/cards";
import { useBudgetData } from "@/lib/use-budget-data";
import type { Database } from "@/lib/database.types";
import {
  extractStatement,
  type ExtractedStatement,
  type ExtractedTransaction,
} from "@/lib/statement-extraction";
import { BrandMark } from "@/components/brand-mark";

type Card = Database["public"]["Tables"]["credit_cards"]["Row"];
type Statement = Database["public"]["Tables"]["statements"]["Row"];
type Transaction = Database["public"]["Tables"]["transactions"]["Row"];
export type DashboardTab = "overview" | "income" | "cards" | "loans" | "groceries" | "settings";
type Tab = DashboardTab;

// Tabs with their own address; every other tab lives at /dashboard.
const tabPaths: Partial<Record<Tab, string>> = { income: "/income", loans: "/loans" };
function tabForPath(pathname: string) {
  return (Object.keys(tabPaths) as Tab[]).find((tab) => tabPaths[tab] === pathname);
}

type Draft = {
  name: string;
  issuer: string;
  network: string;
  credit_limit: string;
  currency: string;
  apr: string;
  billing_cycle_start_day: string;
  payment_due_day: string;
};

const currencies = [
  ["PHP", "Philippine peso (₱)"],
  ["USD", "US dollar ($)"],
  ["EUR", "Euro (€)"],
  ["GBP", "British pound (£)"],
  ["JPY", "Japanese yen (¥)"],
  ["INR", "Indian rupee (₹)"],
  ["AUD", "Australian dollar (A$)"],
  ["CAD", "Canadian dollar (C$)"],
  ["SGD", "Singapore dollar (S$)"],
  ["MYR", "Malaysian ringgit (RM)"],
  ["AED", "UAE dirham (د.إ)"],
  ["CNY", "Chinese yuan (¥)"],
];

const emptyDraft: Draft = {
  name: "",
  issuer: "",
  network: "Visa",
  credit_limit: "",
  currency: "PHP",
  apr: "",
  billing_cycle_start_day: "",
  payment_due_day: "",
};

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function monthKey(date: string) {
  return date.slice(0, 7);
}

function monthLabel(key: string) {
  if (!key) return "No cycle selected";
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    new Date(`${key}-01T00:00:00`),
  );
}

function dateLabel(date: string) {
  if (!date) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00`));
}

function shortDate(date: string) {
  if (!date) return "—";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(
    new Date(`${date}T00:00:00`),
  );
}

function makeDraft(card?: Card): Draft {
  if (!card) return { ...emptyDraft };
  return {
    name: card.name,
    issuer: card.issuer,
    network: card.network,
    credit_limit: card.credit_limit?.toString() ?? "",
    currency: card.currency,
    apr: card.apr?.toString() ?? "",
    billing_cycle_start_day: card.billing_cycle_start_day?.toString() ?? "",
    payment_due_day: card.payment_due_day?.toString() ?? "",
  };
}

export function Dashboard({
  previewMode = false,
  userEmail = "",
  currentDate,
  initialTab = "overview",
}: {
  previewMode?: boolean;
  userEmail?: string;
  currentDate: string;
  initialTab?: Tab;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const lastWorkspaceTab = useRef<Tab>(tabPaths[initialTab] ? "overview" : initialTab);
  const [cards, setCards] = useState<Card[]>([]);
  const [statements, setStatements] = useState<Statement[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cardPayments, setCardPayments] = useState<Database["public"]["Tables"]["card_payments"]["Row"][]>([]);
  const [defaultCurrency, setDefaultCurrency] = useState("PHP");
  const [nearLimitPercentageInput, setNearLimitPercentageInput] = useState(String(defaultNearLimitPercentage));
  const [nearLimitPercentage, setNearLimitPercentage] = useState(defaultNearLimitPercentage);
  const [nearLimitPercentageError, setNearLimitPercentageError] = useState("");
  const [username, setUsername] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [cycle, setCycle] = useState("");
  const [selectedCardIds, setSelectedCardIds] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");
  const [expandedStatement, setExpandedStatement] = useState("");
  const [loading, setLoading] = useState(!previewMode);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showCardForm, setShowCardForm] = useState(false);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [cardDraft, setCardDraft] = useState<Draft>(makeDraft());
  const [savingCard, setSavingCard] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Card | null>(null);
  const [deleteMode, setDeleteMode] = useState<"recoverable" | "permanent">("recoverable");
  const [typedCardName, setTypedCardName] = useState("");
  const [selectedImportCard, setSelectedImportCard] = useState("");
  const [statementPassword, setStatementPassword] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractionProgress, setExtractionProgress] = useState("");
  const [review, setReview] = useState<ExtractedStatement | null>(null);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [savingStatement, setSavingStatement] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const importRun = useRef(0);
  const budget = useBudgetData(previewMode);
  const budgetData = useMemo(() => ({
    incomeSources: budget.incomeSources,
    oneTimeIncome: budget.oneTimeIncome,
    categories: budget.categories,
    plans: budget.plans,
    incomeSnapshots: budget.incomeSnapshots,
    allocations: budget.allocations,
    cardAllocations: budget.cardAllocations,
    subcategories: budget.subcategories,
    subcategoryAllocations: budget.subcategoryAllocations,
    cardPayments: budget.cardPayments,
    groceryCarts: budget.groceryCarts,
    loans: budget.loans,
    loanInstallments: budget.loanInstallments,
    expenses: budget.expenses,
  }), [
    budget.allocations,
    budget.cardAllocations,
    budget.cardPayments,
    budget.categories,
    budget.subcategories,
    budget.subcategoryAllocations,
    budget.expenses,
    budget.groceryCarts,
    budget.loanInstallments,
    budget.loans,
    budget.incomeSnapshots,
    budget.incomeSources,
    budget.oneTimeIncome,
    budget.plans,
  ]);
  const currentBudget = useMemo(
    () => calculateBudgetActuals({
      month: currentDate.slice(0, 7),
      currency: defaultCurrency,
      nearLimitPercentage,
      ...budgetData,
    }),
    [budgetData, currentDate, defaultCurrency, nearLimitPercentage],
  );
  const activeLoanCount = budget.loans.filter((loan) => loan.status === "ACTIVE").length;
  const loanCutoffs = useMemo(() => normalizePaydayCutoffs(currentBudget.plan?.payday_cutoffs), [currentBudget.plan?.payday_cutoffs]);

  useEffect(() => {
    const path = tabPaths[tab];
    if (!path) lastWorkspaceTab.current = tab;
    const locationTab = tabForPath(window.location.pathname);
    if (path && locationTab !== tab) window.history.pushState(null, "", path);
    if (!path && locationTab) window.history.pushState(null, "", "/dashboard");
  }, [tab]);

  // The Home Screen shortcut "Add expense" opens /dashboard?quick=expense.
  useEffect(() => {
    if (previewMode || budget.loading) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("quick") !== "expense") return;
    params.delete("quick");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    const timer = window.setTimeout(() => setQuickAddOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [budget.loading, previewMode]);

  useEffect(() => {
    function syncTabWithLocation() {
      setTab(tabForPath(window.location.pathname) ?? lastWorkspaceTab.current);
    }
    window.addEventListener("popstate", syncTabWithLocation);
    return () => window.removeEventListener("popstate", syncTabWithLocation);
  }, []);
  const groceryCategoryBudget = currentBudget.categories.find((category) => category.category_key === "groceries");

  async function updateGroceryBudget(amount: number) {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      throw new Error("We can't update the grocery budget right now. Please try again later.");
    }
    const groceryCategory = budget.categories.find((category) => category.system_key === "groceries");
    if (!groceryCategory) {
      throw new Error("The Groceries budget category is unavailable.");
    }
    const planId = currentBudget.plan?.id;
    const currentAllocations = budget.allocations.filter((allocation) => allocation.plan_id === planId);
    const activeBudgetCardIds = new Set(
      cards
        .filter((card) => !card.deleted_at && card.currency === currentBudget.currency)
        .map((card) => card.id),
    );
    const currentCardAllocations = budget.cardAllocations
      .filter((allocation) =>
        allocation.plan_id === planId &&
        allocation.card_id !== null &&
        activeBudgetCardIds.has(allocation.card_id),
      )
      .flatMap((allocation) => allocation.card_id
        ? [{ card_id: allocation.card_id, amount: Number(allocation.amount) }]
        : []);
    const currentSubcategoryAllocations = budget.subcategoryAllocations
      .filter((allocation) => allocation.plan_id === planId && allocation.subcategory_id)
      .flatMap((allocation) => allocation.subcategory_id
        ? [{
            category_id: allocation.category_id,
            subcategory_id: allocation.subcategory_id,
            amount: Number(allocation.amount),
          }]
        : []);
    const { error: saveError } = await supabase.rpc("save_budget_plan", {
      p_month: `${currentDate.slice(0, 7)}-01`,
      p_currency: currentBudget.currency,
      p_notes: currentBudget.plan?.notes ?? "",
      p_starting_amount_mode: currentBudget.plan?.starting_amount_mode ?? "carry_forward",
      p_allocations: budget.categories.map((category) => ({
        category_id: category.id,
        amount: category.id === groceryCategory.id
          ? amount
          : Number(currentAllocations.find((allocation) => allocation.category_id === category.id)?.amount ?? 0),
      })),
      p_card_allocations: currentCardAllocations,
      p_subcategories: budget.subcategories
        .filter((subcategory) => !subcategory.deleted_at)
        .map((subcategory) => ({
          id: subcategory.id,
          category_id: subcategory.category_id,
          name: subcategory.name,
        })),
      p_subcategory_allocations: currentSubcategoryAllocations,
    });
    if (saveError) {
      throw new Error(saveError.message);
    }
    await budget.refresh();
  }

  const activeCards = useMemo(() => cards.filter((card) => !card.deleted_at), [cards]);
  const deletedCards = useMemo(() => cards.filter((card) => card.deleted_at), [cards]);
  const selectedIds = selectedCardIds ?? activeCards.map((card) => card.id);
  const cardMap = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  const cycles = useMemo(
    () => [...new Set(statements.map((statement) => monthKey(statement.statement_end_date)))].sort().reverse(),
    [statements],
  );
  const effectiveCycle = cycle || cycles[0] || currentDate.slice(0, 7);
  const showFirstCardWelcome =
    (previewMode || (!loading && !error)) &&
    cards.length === 0 &&
    statements.length === 0;

  const loadData = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const [cardResult, statementResult, transactionResult, paymentResult, settingsResult] = await Promise.all([
      supabase.from("credit_cards").select("*").order("name"),
      supabase.from("statements").select("*").order("statement_end_date", { ascending: false }),
      supabase.from("transactions").select("*").order("transaction_date", { ascending: false }),
      supabase.from("card_payments").select("*").order("paid_at", { ascending: false }),
      supabase.from("user_settings").select("default_currency,near_limit_percentage,username").maybeSingle(),
    ]);
    const failure =
      cardResult.error ?? statementResult.error ?? transactionResult.error ?? settingsResult.error;
    const loadFailure = failure ?? paymentResult.error;
    if (loadFailure) {
      setError(loadFailure.message);
    } else {
      setCards(cardResult.data ?? []);
      setStatements(statementResult.data ?? []);
      setTransactions(transactionResult.data ?? []);
      setCardPayments(paymentResult.data ?? []);
      setDefaultCurrency(settingsResult.data?.default_currency ?? "PHP");
      const savedThreshold = normalizeNearLimitPercentage(settingsResult.data?.near_limit_percentage);
      setNearLimitPercentage(savedThreshold);
      setNearLimitPercentageInput(String(savedThreshold));
      setNearLimitPercentageError("");
      const savedUsername = normalizeUsername(settingsResult.data?.username);
      setUsername(savedUsername);
      setUsernameInput(savedUsername);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (previewMode) return;
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData, previewMode]);

  const cycleStatements = statements.filter(
    (statement) =>
      monthKey(statement.statement_end_date) === effectiveCycle &&
      selectedIds.includes(statement.card_id),
  );
  const visibleStatementIds = new Set(cycleStatements.map((statement) => statement.id));
  const cycleTransactions = transactions.filter((transaction) =>
    visibleStatementIds.has(transaction.statement_id),
  );
  const cardsCycleSummary = cardCycleSummary(cycleStatements, cardPayments);
  const historyStatements = statements.filter((statement) => selectedIds.includes(statement.card_id));
  const historyCycles = [...new Set(historyStatements.map((statement) => monthKey(statement.statement_end_date)))].sort();
  const currenciesInCycle = [...new Set(cycleStatements.map((statement) => statement.currency))];
  const upcoming = statements
    .filter((statement) => statement.payment_due_date >= currentDate)
    .filter((statement) => selectedIds.includes(statement.card_id))
    .sort((left, right) => left.payment_due_date.localeCompare(right.payment_due_date))
    .slice(0, 4);
  const filteredCards = activeCards.filter((card) =>
    `${card.name} ${card.issuer} ${card.network}`.toLowerCase().includes(search.toLowerCase()),
  );
  const selectedFilteredCards = filteredCards.filter((card) => selectedIds.includes(card.id));

  function showMessage(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 5000);
  }

  function toggleCardFilter(cardId: string) {
    setSelectedCardIds((current) => {
      const currentSelection = current ?? activeCards.map((card) => card.id);
      const next = currentSelection.includes(cardId)
        ? currentSelection.filter((id) => id !== cardId)
        : [...currentSelection, cardId];
      const allActiveSelected =
        next.length === activeCards.length &&
        activeCards.every((card) => next.includes(card.id));
      return allActiveSelected ? null : next;
    });
  }

  function showCardHistory(card: Card) {
    const latestStatement = statements
      .filter((statement) => statement.card_id === card.id)
      .sort((left, right) => right.statement_end_date.localeCompare(left.statement_end_date))[0];
    if (latestStatement) setCycle(monthKey(latestStatement.statement_end_date));
    setSelectedCardIds([card.id]);
    setTab("cards");
  }

  async function saveCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save card details right now. Please try again later.");
      return;
    }
    setSavingCard(true);
    setError("");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setSavingCard(false);
      setError(userError?.message ?? "Sign in before saving a card.");
      return;
    }
    const values = {
      name: cardDraft.name.trim(),
      issuer: cardDraft.issuer.trim(),
      network: cardDraft.network,
      credit_limit: cardDraft.credit_limit ? Number(cardDraft.credit_limit) : null,
      currency: cardDraft.currency,
      apr: cardDraft.apr ? Number(cardDraft.apr) : null,
      billing_cycle_start_day: cardDraft.billing_cycle_start_day
        ? Number(cardDraft.billing_cycle_start_day)
        : null,
      payment_due_day: cardDraft.payment_due_day ? Number(cardDraft.payment_due_day) : null,
    };
    const result = editingCard
      ? await supabase.from("credit_cards").update(values).eq("id", editingCard.id)
      : await supabase.from("credit_cards").insert({ ...values, user_id: user.id });
    if (result.error) {
      setError(result.error.message);
    } else {
      setShowCardForm(false);
      setEditingCard(null);
      setCardDraft(makeDraft());
      showMessage(editingCard ? "Card details updated." : "Card added.");
      await loadData();
    }
    setSavingCard(false);
  }

  async function restoreCard(card: Card) {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    const { error: restoreError } = await supabase.rpc("restore_credit_card", {
      p_card_id: card.id,
    });
    if (restoreError) setError(restoreError.message);
    else {
      showMessage(`${card.name} was restored.`);
      await loadData();
    }
  }

  async function deleteCard() {
    if (!deleteTarget) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    if (deleteMode === "permanent" && typedCardName !== deleteTarget.name) return;
    const result =
      deleteMode === "recoverable"
        ? await supabase.rpc("soft_delete_credit_card", {
            p_card_id: deleteTarget.id,
          })
        : await supabase.from("credit_cards").delete().eq("id", deleteTarget.id);
    if (result.error) setError(result.error.message);
    else {
      showMessage(
        deleteMode === "recoverable"
          ? `${deleteTarget.name} was moved to Recently deleted for 30 days.`
          : `${deleteTarget.name} and its statement history were permanently deleted.`,
      );
      setDeleteTarget(null);
      setTypedCardName("");
      await loadData();
    }
  }

  async function saveDefaultCurrency(
    event: React.FormEvent<HTMLFormElement>,
    successMessage = "Settings saved. Existing statement amounts are unchanged.",
  ) {
    event.preventDefault();
    const validationError = validateNearLimitPercentage(nearLimitPercentageInput);
    if (validationError) {
      setNearLimitPercentageError(validationError);
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save settings right now. Please try again later.");
      return;
    }
    setSettingsSaving(true);
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setError(userError?.message ?? "Sign in before saving settings.");
      setSettingsSaving(false);
      return;
    }
    const { error: saveError } = await supabase
      .from("user_settings")
      .upsert({
        user_id: user.id,
        default_currency: defaultCurrency,
        near_limit_percentage: normalizeNearLimitPercentage(nearLimitPercentageInput),
        username: normalizeUsername(usernameInput) || null,
      });
    if (saveError) setError(saveError.message);
    else {
      setNearLimitPercentageError("");
      const savedUsername = normalizeUsername(usernameInput);
      setUsername(savedUsername);
      setUsernameInput(savedUsername);
      showMessage(successMessage);
    }
    setSettingsSaving(false);
  }

  function resetImport() {
    // Invalidate any extraction still running so its result is ignored.
    importRun.current += 1;
    setReview(null);
    setReviewConfirmed(false);
    setStatementPassword("");
    setExtracting(false);
    setExtractionProgress("");
    setError("");
  }

  function openImport() {
    resetImport();
    setShowImport(true);
  }

  function closeImport() {
    resetImport();
    setShowImport(false);
  }

  async function processFile(file: File) {
    if (!cardMap.has(selectedImportCard)) {
      setError("Choose a credit card before uploading a statement so the correct bank reader can be used.");
      return;
    }
    const run = ++importRun.current;
    setExtracting(true);
    setExtractionProgress("Reading this file in your browser…");
    setError("");
    setReview(null);
    setReviewConfirmed(false);
    try {
      setExtractionProgress("Extracting text locally. This may take a moment…");
      const issuer = cardMap.get(selectedImportCard)?.issuer ?? "";
      const extracted = await extractStatement(file, issuer, statementPassword);
      if (run !== importRun.current) return;
      setReview(extracted);
      setExtractionProgress("");
    } catch (caught) {
      if (run !== importRun.current) return;
      setError(caught instanceof Error ? caught.message : "Could not read this statement.");
    } finally {
      if (run === importRun.current) {
        setExtracting(false);
        setStatementPassword("");
        if (fileInput.current) fileInput.current.value = "";
      }
    }
  }

  function updateReview<K extends keyof ExtractedStatement>(
    key: K,
    value: ExtractedStatement[K],
  ) {
    setReview((current) => (current ? { ...current, [key]: value } : current));
  }

  function updateTransaction(
    index: number,
    key: keyof ExtractedTransaction,
    value: string,
  ) {
    setReview((current) => {
      if (!current) return current;
      const next = [...current.transactions];
      next[index] = {
        ...next[index],
        [key]: key === "amount" ? Number(value) : value,
      };
      return { ...current, transactions: next };
    });
  }

  async function saveStatement() {
    if (!review || !selectedImportCard || !reviewConfirmed) return;
    if (
      !review.statement_start_date ||
      !review.statement_end_date ||
      !review.payment_due_date
    ) {
      setError("Enter the statement start, end, and payment due dates before saving.");
      return;
    }
    if (
      [review.total_due, review.minimum_due, review.interest_amount].some(
        (amount) => !Number.isFinite(amount) || amount < 0,
      ) ||
      review.minimum_due > review.total_due
    ) {
      setError("Check the statement amounts. Minimum due cannot exceed total due.");
      return;
    }
    if (review.transactions.some((transaction) =>
      !transaction.transaction_date ||
      !transaction.description.trim() ||
      !Number.isFinite(transaction.amount),
    )) {
      setError("Complete or remove each transaction row before saving.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save a reviewed statement right now. Please try again later.");
      return;
    }
    setSavingStatement(true);
    setError("");
    const card = cardMap.get(selectedImportCard);
    if (!card) {
      setError("Choose an active card before saving.");
      setSavingStatement(false);
      return;
    }
    const statementCurrency = review.currency || card.currency || defaultCurrency;
    const { error: saveError } = await supabase.rpc("save_confirmed_statement", {
      p_statement: {
        card_id: card.id,
        statement_start_date: review.statement_start_date,
        statement_end_date: review.statement_end_date,
        payment_due_date: review.payment_due_date,
        total_due: review.total_due,
        minimum_due: review.minimum_due,
        interest_amount: review.interest_amount,
        currency: statementCurrency,
      },
      p_transactions: review.transactions.map((transaction) => ({
        transaction_date: transaction.transaction_date,
        description: transaction.description,
        amount: transaction.amount,
        currency: statementCurrency,
      })),
    });
    if (saveError) {
      setError(saveError.message);
    } else {
      showMessage("Reviewed statement and transactions saved.");
      closeImport();
      await loadData();
    }
    setSavingStatement(false);
  }

  async function signOut() {
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("We can't sign you out right now. Please try again later.");
        return false;
      }
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        setError("We couldn't sign you out. Check your connection and try again.");
        return false;
      }
      window.location.replace("/auth");
      return true;
    } catch {
      setError("We couldn't sign you out. Check your connection and try again.");
      return false;
    }
  }

  async function confirmLogOut() {
    setSigningOut(true);
    // On success the dialog stays up until the sign-in page replaces this one.
    if (await signOut()) return;
    setSigningOut(false);
    setConfirmSignOut(false);
  }

  useEffect(() => {
    if (!confirmSignOut || signingOut) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setConfirmSignOut(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [confirmSignOut, signingOut]);

  function beginEdit(card: Card) {
    setEditingCard(card);
    setCardDraft(makeDraft(card));
    setShowCardForm(true);
  }

  function beginAddCard() {
    setEditingCard(null);
    setCardDraft({ ...emptyDraft, currency: defaultCurrency });
    setShowCardForm(true);
  }

  const navItems: { id: Tab; title: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", title: "Overview", icon: LayoutDashboard },
    { id: "income", title: "Income", icon: TrendingUp },
    { id: "cards", title: "Cards", icon: CreditCard },
    { id: "loans", title: "Loans", icon: Landmark },
    { id: "groceries", title: "Groceries", icon: ShoppingBasket },
    { id: "settings", title: "Settings", icon: Settings },
  ];
  // An iOS tab bar holds at most five tabs; on phones Settings opens from the top bar.
  const mobileNavItems = navItems.filter((item) => item.id !== "settings");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard" aria-label="Budyetti dashboard">
          <BrandMark size={32} />
          <span>Budyetti</span>
        </Link>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(({ id, title, icon: Icon }) => (
            <button key={id} className={`nav-item ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); setError(""); }}>
              <Icon size={18} /><span>{title}</span>
              {id === "cards" && activeCards.length > 0 && <span className="nav-count">{activeCards.length}</span>}
              {id === "loans" && activeLoanCount > 0 && <span className="nav-count" aria-label={`${activeLoanCount} active loans`}>{activeLoanCount}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-privacy">
          <ShieldCheck size={19} />
          <div><strong>Private by design</strong><p>Only confirmed details are saved. Statement files are processed locally.</p></div>
        </div>
        <button className="profile-button" onClick={previewMode ? () => router.push("/auth") : () => setConfirmSignOut(true)}>
          <span className="avatar">{userEmail ? userEmail.slice(0, 1).toUpperCase() : "B"}</span>
          <span className="profile-copy"><strong>{userEmail || "Your account"}</strong><small>{previewMode ? "Preview workspace" : "Private workspace"}</small></span>
          {previewMode ? <ChevronRight size={16} /> : <LogOut size={16} />}
        </button>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand"><BrandMark size={27} /><strong>Budyetti</strong></div>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{navItems.find((item) => item.id === tab)?.title}</strong></div>
          <div className="topbar-right">
            <span className="private-pill"><span /> Private workspace</span>
            {/* Overview has its own Add expense button in the page heading. */}
            {!previewMode && tab !== "overview" && expenseCategoriesFor(budgetData).length > 0 && <button type="button" className="button primary topbar-quick-add" title="Add expense (Ctrl+K)" onClick={() => setQuickAddOpen(true)}><Plus size={16} /> Add expense</button>}
            <ThemeToggle />
            <button className="icon-button" aria-label="Help" title="Help"><CircleHelp size={18} /></button>
            {/* Phones only: Settings leaves the tab bar (iOS allows five tabs) and opens from here. */}
            <button className={`icon-button topbar-settings ${tab === "settings" ? "active" : ""}`} aria-label="Settings" title="Settings" aria-current={tab === "settings" ? "page" : undefined} onClick={() => { setTab("settings"); setError(""); }}><Settings size={18} /></button>
            {!previewMode && <button className="icon-button topbar-sign-out" aria-label="Sign out" title="Sign out" onClick={() => setConfirmSignOut(true)}><LogOut size={18} /></button>}
          </div>
        </header>

        {previewMode && <div className="preview-banner"><Sparkles size={16} /> Preview mode — sign in to save your cards and statements. <a href="/auth">Go to sign in <ChevronRight size={13} /></a></div>}
        {error && !showImport && <div className="global-error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
        {notice && <div className="toast" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button></div>}

        {tab === "cards" && <div className="page-content cards-page">
            <div className="page-heading">
              <div><h1>Cards</h1><p>Your credit cards, statements and dues in one place. Card numbers and CVV are never stored.</p></div>
              <div className="page-heading-actions">
                <button className="button primary" onClick={beginAddCard}><Plus size={17} /> Add card</button>
              </div>
            </div>

            {showFirstCardWelcome && <section className="first-card-welcome">
              <div className="welcome-copy"><span className="welcome-eyebrow">WELCOME TO BUDYETTI</span><h2>Let’s get started with your credit cards.</h2><p>Add a card using only non-sensitive details, then import a statement for review.</p></div>
              <div className="welcome-action">
                <span className="welcome-card-icon"><CreditCard size={26} /></span>
                <div><h3>Start with your first credit card</h3><p>Add a card, then import its statement to track dues.</p></div>
                <button className="button primary" onClick={beginAddCard}><Plus size={16} /> Add your first card</button>
              </div>
              <div className="onboarding-steps" aria-label="Getting started">
                <div className="onboarding-step active"><span>1</span><strong>Add a card</strong></div><i />
                <div className="onboarding-step"><span>2</span><strong>Review a statement</strong></div><i />
                <div className="onboarding-step"><span>3</span><strong>Track your dues</strong></div>
              </div>
              <div className="welcome-privacy"><ShieldCheck size={16} /> Statements are processed in your browser. Only confirmed details are saved.</div>
            </section>}

            <section className="filter-bar" aria-label="Cards filters">
              <label className="filter-control"><span>Cycles ending</span><select value={effectiveCycle} onChange={(event) => setCycle(event.target.value)} aria-label="Cycles ending">
                {(cycles.length ? cycles : [effectiveCycle]).map((value) => <option key={value} value={value}>{monthLabel(value)}</option>)}
              </select><ChevronDown size={14} /></label>
              <span className="filter-divider" />
              <div className="filter-control card-filter"><span>Cards:</span>
                <div className="card-filter-options">
                  {cards.length ? cards.map((card) => (
                    <label className={`filter-chip ${selectedIds.includes(card.id) ? "selected" : ""}`} key={card.id}>
                      <input type="checkbox" checked={selectedIds.includes(card.id)} onChange={() => toggleCardFilter(card.id)} />
                          {card.name}{card.deleted_at ? " · archived" : ""}<X size={13} />
                    </label>
                      )) : <span className="filter-empty">No cards yet</span>}
                </div>
              </div>
                  {selectedCardIds !== null && <button className="clear-filter" onClick={() => setSelectedCardIds(null)}>Clear filters</button>}
              <div className="filter-explain"><CircleHelp size={16} /><span>Totals follow each statement’s billing period, not calendar-month spending.</span></div>
            </section>

            <section className="metric-grid cards-summary-grid" aria-label="Cycle totals">
              <Metric icon={WalletCards} label="Total amount due" value={phpMoney(cardsCycleSummary.remainingDue)} tone="green" suffix={`Remaining due after payments · ${phpMoney(cardsCycleSummary.statementAmount)} statement amount`} />
              <Metric icon={CreditCard} label="Minimum amount due" value={summarizeByCurrency(cycleStatements, "minimum_due", defaultCurrency)} />
              <Metric icon={Check} label="Payments applied" value={phpMoney(cardsCycleSummary.paymentsApplied)} />
              <Metric icon={ArrowUpRight} label="Interest charges" value={summarizeByCurrency(cycleStatements, "interest_amount", defaultCurrency)} />
            </section>
            {currenciesInCycle.length > 1 && <p className="currency-note">Statement currencies are shown separately below; no currency conversion is applied.</p>}

            <div className="card-toolbar"><label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search cards" aria-label="Search cards" /></label><span className="subtle-label">{selectedFilteredCards.length} selected {selectedFilteredCards.length === 1 ? "card" : "cards"}</span></div>
            {selectedFilteredCards.length ? <div className="cards-grid">{selectedFilteredCards.map((card) => {
              const statement = cycleStatements
                .filter((item) => item.card_id === card.id)
                .sort((left, right) => right.statement_end_date.localeCompare(left.statement_end_date))[0];
              const breakdown = statement
                ? cardStatementBreakdown(statement, cardPayments, statements)
                : { statementAmount: 0, paymentsApplied: 0, remainingDue: 0 };
              return <article className="managed-card" key={card.id}>
              <div className={`card-visual ${card.network.toLowerCase().replaceAll(" ", "-")}`}><span className="card-visual-brand">{card.issuer || card.network}</span><CreditCard size={22} /><strong>{card.name}</strong><small>{card.network} · Philippine peso</small>{breakdown.paymentsApplied > 0 && <span className="card-payment-badge"><Check size={11} /> Payment applied</span>}</div>
              <div className="managed-card-details cards-due-breakdown"><div><span>Statement amount</span><strong>{phpMoney(breakdown.statementAmount)}</strong></div><div><span>Payments applied</span><strong>{phpMoney(breakdown.paymentsApplied)}</strong></div><div><span>Remaining due</span><strong className="cards-remaining-due">{phpMoney(breakdown.remainingDue)}</strong></div></div>
              <div className="managed-card-footer"><span>{card.issuer || "Issuer not set"}</span><div><button className="button secondary small" onClick={() => beginEdit(card)}>Edit</button><button className="icon-button danger-icon" aria-label={`Delete ${card.name}`} title="Delete card" onClick={() => { setDeleteTarget(card); setDeleteMode("recoverable"); setTypedCardName(""); }}><Trash2 size={16} /></button></div></div>
            </article>;})}</div> : (search || !showFirstCardWelcome) && <section className="panel empty-cards"><div className="empty-illustration"><CreditCard size={29} /></div><h2>{search ? "No matching cards" : "Add your first card"}</h2><p>{search ? "Try a different search term." : "Save only the details you need to organize card statements. Full card numbers and CVV are not collected."}</p>{!search && <button className="button primary" onClick={beginAddCard}><Plus size={16} /> Add a card</button>}</section>}

            <section className="panel statement-panel">
              <div className="panel-heading"><div className="section-title"><CalendarDays size={18} /><h2>Statements in this cycle</h2></div><div className="statement-panel-actions"><span className="result-count">{cycleStatements.length} {cycleStatements.length === 1 ? "statement" : "statements"} · {cycleTransactions.length} {cycleTransactions.length === 1 ? "transaction" : "transactions"}</span><button className="button primary small" type="button" onClick={openImport}><Upload size={14} /> Import statement</button></div></div>
              {cycleStatements.length ? (
                <div className="table-scroll"><table className="data-table">
                  <thead><tr><th aria-label="Expand"></th><th>Card</th><th>Statement period</th><th>Payment due</th><th>Total due</th><th>Minimum due</th><th>Interest</th><th>Transactions</th></tr></thead>
                  <tbody>{cycleStatements.map((statement) => {
                    const card = cardMap.get(statement.card_id);
                    const rows = transactions.filter((transaction) => transaction.statement_id === statement.id);
                    const expanded = expandedStatement === statement.id;
                    return <StatementRows key={statement.id} statement={statement} card={card} rows={rows} expanded={expanded} onToggle={() => setExpandedStatement(expanded ? "" : statement.id)} />;
                  })}</tbody>
                </table></div>
              ) : <EmptyState title={loading ? "Loading your statements…" : "No confirmed statements in this cycle"} text="Import a statement to see dues, interest, and transactions for its billing period." action={!loading ? <button className="text-button" onClick={openImport}>Import a statement</button> : undefined} />}
            </section>

            <div className="dashboard-lower">
              <section className="panel">
                <div className="panel-heading"><div className="section-title"><CalendarDays size={18} /><h2>Upcoming payment dates</h2></div></div>
                {upcoming.length ? <div className="table-scroll"><table className="data-table compact"><thead><tr><th>Payment due</th><th>Card</th><th>Total due</th></tr></thead><tbody>
                  {upcoming.map((statement) => <tr key={statement.id}><td><strong>{dateLabel(statement.payment_due_date)}</strong></td><td><span className="card-cell"><span className="card-dot" />{cardMap.get(statement.card_id)?.name ?? "Card"}</span></td><td><strong>{money(statement.total_due, statement.currency)}</strong></td></tr>)}
                </tbody></table></div> : <EmptyState title="No upcoming payments" text="Due dates from confirmed statements will appear here." />}
              </section>
              <section className="panel">
                <div className="panel-heading"><div className="section-title"><ArrowUpRight size={18} /><h2>Interest by card</h2></div><span className="subtle-label">{monthLabel(effectiveCycle)}</span></div>
                {cycleStatements.length ? <div className="interest-list">{cycleStatements.map((statement) => {
                  const largest = Math.max(...cycleStatements.map((item) => item.interest_amount), 1);
                  return <div className="interest-row" key={statement.id}><span>{cardMap.get(statement.card_id)?.name ?? "Card"}</span><div className="interest-track"><span style={{ width: `${Math.max((statement.interest_amount / largest) * 100, statement.interest_amount > 0 ? 3 : 0)}%` }} /></div><strong>{money(statement.interest_amount, statement.currency)}</strong></div>;
                })}</div> : <EmptyState title="No interest data yet" text="Interest breakdowns appear after a statement is confirmed." />}
              </section>
            </div>

            <CardPaymentsPanel
              previewMode={previewMode}
              currentDate={currentDate}
              defaultCurrency={defaultCurrency}
              cards={activeCards}
              payments={cardPayments}
              statements={statements}
              selectedCardIds={selectedIds}
              cycle={effectiveCycle}
              data={budgetData}
              dataError={budget.error}
              onPaymentsChange={async (updater) => {
                setCardPayments((current) => updater(current));
                await budget.refresh();
              }}
            />

            <section className="panel comparison-panel">
              <div className="panel-heading comparison-heading"><div><div className="section-title"><ArrowUpRight size={18} /><h2>Statement comparison</h2></div><p>{historyCycles.length === 1 ? "Your first statement cycle is shown. Add later cycles to compare trends." : "Trends by statement-ending month — no calendar-month allocation."}</p></div><span className="trend-caption">Confirmed data only</span></div>
              {historyCycles.length > 0 ? <div className="chart-grid">
                {[...new Set(historyStatements.map((statement) => statement.currency))].map((currency) => <div className="currency-chart-group" key={currency}>
                  <TrendChart label="Total amount due" series={monthlySeries(historyCycles, historyStatements, selectedIds, "total_due", currency)} currency={currency} />
                  <TrendChart label="Minimum amount due" series={monthlySeries(historyCycles, historyStatements, selectedIds, "minimum_due", currency)} currency={currency} />
                  <TrendChart label="Interest charges" series={monthlySeries(historyCycles, historyStatements, selectedIds, "interest_amount", currency)} currency={currency} />
                </div>)}
                <TrendChart label="Transaction count" series={monthlyCounts(historyCycles, historyStatements, transactions, selectedIds)} currency="" />
              </div> : <div className="chart-empty"><div className="empty-chart-icon"><ArrowUpRight size={19} /></div><div><strong>Your history will build here</strong><p>Import a statement to show your first cycle, then add later cycles to compare minimum due, interest, and transaction counts.</p></div></div>}
              {cycleStatements.length > 0 && <div className="comparison-footnote"><span><i className="legend-dot" /> Selected cards</span><span>Different currencies are shown separately — no conversion.</span></div>}
            </section>

            <section className="panel deleted-panel"><div className="panel-heading"><div className="section-title"><Trash2 size={18} /><h2>Recently deleted</h2></div><span className="subtle-label">Recoverable for 30 days</span></div>
              {deletedCards.length ? <div className="deleted-list">{deletedCards.map((card) => {
                const daysLeft = Math.max(0, 30 - Math.floor((new Date(currentDate).getTime() - new Date(card.deleted_at ?? currentDate).getTime()) / 86400000));
                return <div className="deleted-row" key={card.id}><span className="deleted-card-icon"><CreditCard size={17} /></span><div className="deleted-copy"><strong>{card.name}</strong><small>Permanent deletion in {daysLeft} {daysLeft === 1 ? "day" : "days"} · Statement history included</small></div><button className="button secondary small" onClick={() => showCardHistory(card)}>View history</button><button className="button secondary small" onClick={() => restoreCard(card)}>Restore</button></div>;
              })}</div> : <p className="muted-copy">Cards you soft-delete can be restored here for 30 days.</p>}
            </section>

            <div className="privacy-footer"><ShieldCheck size={17} /><span>Only reviewed and confirmed data appears here. Original statement files are processed locally and never uploaded or stored.</span></div>
        </div>}

        {tab === "settings" && <div className="page-content settings-content">
          <div className="page-heading"><div><h1>Settings</h1><p>Personalize your workspace and privacy choices.</p></div></div>
          <section className="panel settings-panel"><div className="section-title"><UserRound size={18} /><h2>Personalization</h2></div><p className="settings-description">{"Set a username to greet you on the dashboard instead of 'Overview'."}</p>
            <form className="settings-form" onSubmit={(event) => saveDefaultCurrency(event, "Personalization saved.")}><label className="form-field">Username
              <input
                type="text"
                maxLength={USERNAME_MAX_LENGTH}
                autoComplete="nickname"
                placeholder="Enter your username (e.g., Alex)"
                value={usernameInput}
                aria-describedby="username-greeting-preview"
                onChange={(event) => setUsernameInput(event.target.value)}
              />
            </label><button className="button primary" type="submit" disabled={settingsSaving}>{settingsSaving ? "Saving…" : "Save settings"}</button></form>
            <p id="username-greeting-preview" className="settings-preview" aria-live="polite">Dashboard greeting: <strong>{dashboardGreeting(usernameInput)}</strong></p>
          </section>
          <section className="panel settings-panel"><div className="section-title"><WalletCards size={18} /><h2>Currency</h2></div><p className="settings-description">Choose a default for new cards and manually entered data. Imported statement amounts keep their original currency; Budyetti does not convert them.</p>
            <form className="settings-form" onSubmit={saveDefaultCurrency}><label className="form-field">Default currency<select value={defaultCurrency} onChange={(event) => setDefaultCurrency(event.target.value)}>{currencies.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label><button className="button primary" type="submit" disabled={settingsSaving}>{settingsSaving ? "Saving…" : "Save settings"}</button></form>
          </section>
          <section className="panel settings-panel"><div className="section-title"><PiggyBank size={18} /><h2>Budget status</h2></div><p className="settings-description">Show Near Limit when the remaining budget is at or below this percentage of the allocation.</p>
            <form className="settings-form" onSubmit={saveDefaultCurrency}><label className="form-field">Near Limit percentage
              <span className="settings-percentage-input"><input
                required
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                value={nearLimitPercentageInput}
                aria-invalid={Boolean(nearLimitPercentageError)}
                aria-describedby={nearLimitPercentageError ? "near-limit-percentage-error" : undefined}
                onChange={(event) => {
                  const value = event.target.value;
                  setNearLimitPercentageInput(value);
                  const validationError = validateNearLimitPercentage(value);
                  setNearLimitPercentageError(validationError);
                  if (!validationError) setNearLimitPercentage(normalizeNearLimitPercentage(value));
                }}
              /><span aria-hidden="true">%</span></span>
              {nearLimitPercentageError && <small id="near-limit-percentage-error" className="budget-inline-error" role="alert">{nearLimitPercentageError}</small>}
            </label><button className="button primary" type="submit" disabled={settingsSaving}>{settingsSaving ? "Saving…" : "Save settings"}</button></form>
          </section>
          <section className="panel settings-panel"><div className="section-title"><ShieldCheck size={18} /><h2>Privacy & data</h2></div><ul className="privacy-list"><li><Check size={16} /> Statement files are read on your own device and never sent to us.</li><li><Check size={16} /> Only statement and transaction details you review and confirm are saved.</li><li><Check size={16} /> Full credit-card numbers and CVV are never requested.</li><li><Check size={16} /> Budyetti is designed so that other users cannot see your records, except grocery lists you share.</li></ul></section>
          {!previewMode && <section className="panel settings-panel settings-sign-out"><button type="button" className="settings-sign-out-button" onClick={() => setConfirmSignOut(true)}><LogOut size={18} /> Sign out</button></section>}
        </div>}

        {tab === "groceries" && <GroceryModule
          previewMode={previewMode}
          currentDate={currentDate}
          budgetStatus={{
            currency: currentBudget.currency,
            allocated: Number(groceryCategoryBudget?.amount ?? 0),
            spent: groceryCategoryBudget?.actual ?? currentBudget.grocerySpend,
            configured: Boolean(currentBudget.plan && groceryCategoryBudget),
            foreignSpending: currentBudget.foreignGrocerySpending,
          }}
          onCartChanged={() => void budget.refresh()}
          onUpdateBudget={updateGroceryBudget}
        />}
        {tab === "income" && <IncomeManagement
          previewMode={previewMode}
          currentDate={currentDate}
          defaultCurrency={defaultCurrency}
          data={budgetData}
          loading={budget.loading}
          dataError={budget.error}
          onRefresh={budget.refresh}
        />}
        {tab === "loans" && <LoanManagement
          previewMode={previewMode}
          currentDate={currentDate}
          currency={currentBudget.currency}
          cutoffs={loanCutoffs}
          data={budgetData}
          onRefresh={budget.refresh}
        />}
        {tab === "overview" && <BudgetModule
          previewMode={previewMode}
          currentDate={currentDate}
          defaultCurrency={defaultCurrency}
          nearLimitPercentage={nearLimitPercentage}
          username={username}
          cards={cards}
          statements={statements}
          data={budgetData}
          loading={budget.loading}
          dataError={budget.error}
          onRefresh={budget.refresh}
          accountKey={userEmail}
          onNavigate={(next) => { setTab(next); setError(""); }}
          onQuickAdd={() => setQuickAddOpen(true)}
        />}
      </main>

      {!previewMode && <QuickAddExpense
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        data={budgetData}
        currentDate={currentDate}
        defaultCurrency={defaultCurrency}
        onSaved={async (message) => {
          await budget.refresh();
          setNotice(message);
        }}
      />}

      <nav className="mobile-nav" aria-label="Mobile navigation">{mobileNavItems.map(({ id, title, icon: Icon }) => <button key={id} className={tab === id ? "active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setError(""); }}><Icon size={24} /><span>{title}</span></button>)}</nav>

      {showCardForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCardForm(false); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="card-form-title">
        <SheetHeader titleId="card-form-title" title={editingCard ? "Edit card" : "Add a card"} description="Card number and CVV are not needed." onCancel={() => setShowCardForm(false)} done={{ label: savingCard ? "Saving…" : "Save", form: "card-form", disabled: savingCard }} />
        <form id="card-form" className="form-stack" onSubmit={saveCard}>
          <div className="form-grid"><label className="form-field">Card name<input required maxLength={80} value={cardDraft.name} onChange={(event) => setCardDraft({ ...cardDraft, name: event.target.value })} placeholder="e.g. Everyday Rewards" /></label><label className="form-field">Issuer / bank<input required maxLength={80} value={cardDraft.issuer} onChange={(event) => setCardDraft({ ...cardDraft, issuer: event.target.value })} placeholder="Bank or issuer" /></label>
            <label className="form-field">Network<select value={cardDraft.network} onChange={(event) => setCardDraft({ ...cardDraft, network: event.target.value })}>{["Visa", "Mastercard", "American Express", "Discover", "JCB", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label><label className="form-field">Currency<select value={cardDraft.currency} onChange={(event) => setCardDraft({ ...cardDraft, currency: event.target.value })}>{currencies.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
            <label className="form-field">Credit limit<input type="number" min="0" step="0.01" value={cardDraft.credit_limit} onChange={(event) => setCardDraft({ ...cardDraft, credit_limit: event.target.value })} placeholder="Optional" /></label><label className="form-field">APR (%)<input type="number" min="0" max="100" step="0.01" value={cardDraft.apr} onChange={(event) => setCardDraft({ ...cardDraft, apr: event.target.value })} placeholder="Optional" /></label>
            <label className="form-field">Billing cycle start day<input type="number" min="1" max="31" value={cardDraft.billing_cycle_start_day} onChange={(event) => setCardDraft({ ...cardDraft, billing_cycle_start_day: event.target.value })} placeholder="Optional" /></label><label className="form-field">Payment due day<input type="number" min="1" max="31" value={cardDraft.payment_due_day} onChange={(event) => setCardDraft({ ...cardDraft, payment_due_day: event.target.value })} placeholder="Optional" /></label>
          </div>
          <p className="privacy-hint"><LockKeyhole size={15} /> Never enter a full card number, security code, PIN, or online-banking password.</p>
          <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" onClick={() => setShowCardForm(false)}>Cancel</button><button type="submit" className="button primary" disabled={savingCard}>{savingCard ? "Saving…" : editingCard ? "Save changes" : "Save card"}</button></div>
        </form>
      </section></div>}

      {showImport && <div className="modal-backdrop" role="presentation"><section className="modal-card statement-import-modal" role="dialog" aria-modal="true" aria-labelledby="import-statement-title">
        <div className="modal-heading"><div><h2 id="import-statement-title">Import a statement</h2><p>Extract locally, review carefully, then save only confirmed details.</p></div><button className="icon-button" type="button" onClick={closeImport} disabled={savingStatement} aria-label="Close"><X size={18} /></button></div>
        <div className="import-steps"><span className={!review ? "current" : "done"}><i>1</i> Select file</span><span className={review ? "current" : ""}><i>2</i> Review</span><span><i>3</i> Confirm</span></div>
        {error && <div className="global-error" role="alert"><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
        <div className="import-panel">
          {!review ? <>
            <label className="form-field">Credit card<select value={selectedImportCard} onChange={(event) => setSelectedImportCard(event.target.value)} disabled={!activeCards.length}><option value="">{activeCards.length ? "Choose a card" : "Add a card first"}</option>{activeCards.map((card) => <option key={card.id} value={card.id}>{card.name} · {card.issuer}</option>)}</select></label>
            <label className="form-field">PDF password (optional)<input type="password" autoComplete="off" value={statementPassword} onChange={(event) => setStatementPassword(event.target.value)} placeholder="Enter password for a protected PDF" /></label>
            <p className="manual-entry-hint">The password is used only in this browser to open the PDF and is not saved.</p>
            <div className="file-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void processFile(file); }}>
              <div className="file-icon"><Upload size={23} /></div><h2>Choose a PDF or image</h2><p>Statement files are processed only in your browser.</p>
              <input ref={fileInput} type="file" accept="application/pdf,image/*,.pdf" className="visually-hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void processFile(file); }} />
              <button className="button primary" type="button" disabled={extracting || !selectedImportCard} onClick={() => fileInput.current?.click()}>{extracting ? "Processing…" : "Choose file"}</button>
              <small>PDF, PNG, JPG, or JPEG</small>
            </div>
            {extracting && <div className="progress-note"><span className="spinner" />{extractionProgress}</div>}
            <div className="local-processing"><ShieldCheck size={19} /><div><strong>Processed only in your browser</strong><p>Your original file is never uploaded or stored. Text extraction and OCR happen on this device.</p></div></div>
            <p className="manual-entry-hint">Extraction is a starting point, not financial advice. Verify every amount and date against your statement.</p>
          </> : <ReviewForm
            review={review}
            cards={activeCards}
            selectedCardId={selectedImportCard}
            setSelectedCardId={setSelectedImportCard}
            updateReview={updateReview}
            updateTransaction={updateTransaction}
            setReview={setReview}
            confirmed={reviewConfirmed}
            setConfirmed={setReviewConfirmed}
            onBack={() => { setReview(null); setReviewConfirmed(false); }}
            onSave={saveStatement}
            saving={savingStatement}
            defaultCurrency={defaultCurrency}
          />}
        </div>
      </section></div>}

      {deleteTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteTarget(null); }}><section className="modal-card delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
        <div className="modal-heading"><div><h2 id="delete-title">Delete {deleteTarget.name}?</h2><p>Choose how you want to delete this card.</p></div><button className="icon-button" onClick={() => setDeleteTarget(null)} aria-label="Close"><X size={18} /></button></div>
        <label className={`delete-option ${deleteMode === "recoverable" ? "chosen" : ""}`}><input type="radio" name="delete-mode" checked={deleteMode === "recoverable"} onChange={() => setDeleteMode("recoverable")} /><span><strong>Move to Recently deleted</strong><small>Recover this card and its statement history for 30 days. It will then be permanently deleted automatically.</small></span></label>
        <label className={`delete-option ${deleteMode === "permanent" ? "chosen" : ""}`}><input type="radio" name="delete-mode" checked={deleteMode === "permanent"} onChange={() => setDeleteMode("permanent")} /><span><strong>Delete permanently now</strong><small>This cannot be undone. The card and all linked statements and transactions will be removed.</small></span></label>
        {deleteMode === "permanent" && <label className="form-field confirm-name">Type <strong>{deleteTarget.name}</strong> to confirm<input value={typedCardName} onChange={(event) => setTypedCardName(event.target.value)} autoComplete="off" /></label>}
        <div className="modal-actions"><button className="button secondary" onClick={() => setDeleteTarget(null)}>Cancel</button><button className={`button ${deleteMode === "permanent" ? "danger-button" : "primary"}`} onClick={deleteCard} disabled={deleteMode === "permanent" && typedCardName !== deleteTarget.name}>{deleteMode === "permanent" ? "Delete permanently" : "Move to Recently deleted"}</button></div>
      </section></div>}

      {confirmSignOut && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !signingOut) setConfirmSignOut(false); }}><section className="modal-card delete-modal ios-alert" role="alertdialog" aria-modal="true" aria-labelledby="sign-out-title" aria-describedby="sign-out-description">
        <div className="modal-heading"><div><h2 id="sign-out-title">Log out?</h2><p id="sign-out-description">You’ll need to sign in again to see your workspace.</p></div><button className="icon-button" onClick={() => setConfirmSignOut(false)} disabled={signingOut} aria-label="Close"><X size={18} /></button></div>
        <div className="modal-actions"><button className="button secondary" autoFocus onClick={() => setConfirmSignOut(false)} disabled={signingOut}>Cancel</button><button className="button primary" onClick={() => void confirmLogOut()} disabled={signingOut}>{signingOut ? "Logging out…" : "Log out"}</button></div>
      </section></div>}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  suffix,
  tone,
}: {
  icon: typeof WalletCards;
  label: string;
  value: string;
  suffix?: string;
  tone?: "green";
}) {
  return <article className={`metric-card ${tone === "green" ? "metric-highlight" : ""}`}><span className="metric-icon"><Icon size={19} /></span><div className="metric-copy"><span>{label}</span><strong>{value}</strong>{suffix && <small>{suffix}</small>}</div></article>;
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><FileText size={19} /></div><strong>{title}</strong><p>{text}</p>{action}</div>;
}

function StatementRows({
  statement,
  card,
  rows,
  expanded,
  onToggle,
}: {
  statement: Statement;
  card?: Card;
  rows: Transaction[];
  expanded: boolean;
  onToggle: () => void;
}) {
  return <>
    <tr className="statement-row"><td><button className={`expand-button ${expanded ? "expanded" : ""}`} onClick={onToggle} aria-label={expanded ? "Collapse transactions" : "Show transactions"}><ChevronRight size={15} /></button></td><td><span className="card-cell"><span className="card-dot" />{card?.name ?? "Card"}</span></td><td>{dateLabel(statement.statement_start_date)} – {dateLabel(statement.statement_end_date)}</td><td>{dateLabel(statement.payment_due_date)}</td><td><strong>{money(statement.total_due, statement.currency)}</strong></td><td>{money(statement.minimum_due, statement.currency)}</td><td>{money(statement.interest_amount, statement.currency)}</td><td>{rows.length}</td></tr>
    {expanded && <tr className="transaction-expand"><td colSpan={8}>{rows.length ? <div className="expanded-transaction-table"><table><thead><tr><th>Date</th><th>Description</th><th>Amount</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{shortDate(row.transaction_date)}</td><td>{row.description}</td><td>{money(row.amount, row.currency)}</td></tr>)}</tbody></table></div> : <p>No transaction rows were saved for this statement.</p>}</td></tr>}
  </>;
}

type SeriesPoint = { month: string; value: number };

function summarizeByCurrency(
  statements: Statement[],
  metric: "total_due" | "minimum_due" | "interest_amount",
  defaultCurrency: string,
) {
  const totals = new Map<string, number>();
  for (const statement of statements) {
    totals.set(statement.currency, (totals.get(statement.currency) ?? 0) + statement[metric]);
  }
  if (!totals.size) return money(0, defaultCurrency);
  return [...totals.entries()].map(([currency, amount]) => money(amount, currency)).join(" · ");
}

function monthlySeries(
  cycles: string[],
  statements: Statement[],
  cardIds: string[],
  metric: "total_due" | "minimum_due" | "interest_amount",
  currency: string,
): SeriesPoint[] {
  return cycles.slice(-6).map((month) => ({
    month,
    value: statements
      .filter((statement) => monthKey(statement.statement_end_date) === month && cardIds.includes(statement.card_id) && statement.currency === currency)
      .reduce((total, statement) => total + statement[metric], 0),
  }));
}

function monthlyCounts(
  cycles: string[],
  statements: Statement[],
  transactions: Transaction[],
  cardIds: string[],
): SeriesPoint[] {
  return cycles.slice(-6).map((month) => {
    const ids = new Set(statements
      .filter((statement) => monthKey(statement.statement_end_date) === month && cardIds.includes(statement.card_id))
      .map((statement) => statement.id));
    return { month, value: transactions.filter((transaction) => ids.has(transaction.statement_id)).length };
  });
}

function TrendChart({ label, series, currency }: { label: string; series: SeriesPoint[]; currency: string }) {
  const max = Math.max(...series.map((point) => point.value), 1);
  const points = series.map((point, index) => {
    const x = series.length === 1 ? 50 : 8 + (index / (series.length - 1)) * 84;
    const y = 55 - (point.value / max) * 42;
    return `${x},${y}`;
  }).join(" ");
  return <div className="trend-chart"><h3>{label}{currency && <span> ({currency})</span>}</h3><div className="chart-area">
    <div className="chart-gridlines"><i /><i /><i /></div><svg viewBox="0 0 100 64" preserveAspectRatio="none" role="img" aria-label={`${label} historical trend`}><polyline points={points} fill="none" stroke="#1f8a66" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />{series.map((point, index) => {
      const x = series.length === 1 ? 50 : 8 + (index / (series.length - 1)) * 84;
      const y = 55 - (point.value / max) * 42;
      return <circle key={point.month} cx={x} cy={y} r="1.6" fill="#1f8a66"><title>{monthLabel(point.month)}: {currency ? money(point.value, currency) : point.value}</title></circle>;
    })}</svg></div><div className="chart-months">{series.map((point) => <span key={point.month}>{new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(`${point.month}-01T00:00:00`))}</span>)}</div>
  </div>;
}

function ReviewForm({
  review,
  cards,
  selectedCardId,
  setSelectedCardId,
  updateReview,
  updateTransaction,
  setReview,
  confirmed,
  setConfirmed,
  onBack,
  onSave,
  saving,
  defaultCurrency,
}: {
  review: ExtractedStatement;
  cards: Card[];
  selectedCardId: string;
  setSelectedCardId: (value: string) => void;
  updateReview: <K extends keyof ExtractedStatement>(key: K, value: ExtractedStatement[K]) => void;
  updateTransaction: (index: number, key: keyof ExtractedTransaction, value: string) => void;
  setReview: React.Dispatch<React.SetStateAction<ExtractedStatement | null>>;
  confirmed: boolean;
  setConfirmed: (value: boolean) => void;
  onBack: () => void;
  onSave: () => void;
  saving: boolean;
  defaultCurrency: string;
}) {
  const selectedCard = cards.find((card) => card.id === selectedCardId);
  return <div className="review-form">
    <div className="review-alert"><CircleHelp size={17} /><div><strong>Review required</strong><span>Extracted values may need correction. Nothing has been saved yet.</span></div></div>
    {review.warnings.length > 0 && <div className="warning-list">{review.warnings.map((warning) => <p key={warning}><CircleHelp size={14} />{warning}</p>)}</div>}
    <div className="review-fields">
      <label className="form-field">Card<select value={selectedCardId} onChange={(event) => setSelectedCardId(event.target.value)}><option value="">Choose card</option>{cards.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}</select></label>
      <label className="form-field">Currency<select value={review.currency || selectedCard?.currency || defaultCurrency} onChange={(event) => updateReview("currency", event.target.value)}>{currencies.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      <label className="form-field">Statement start<input type="date" required value={review.statement_start_date} onChange={(event) => updateReview("statement_start_date", event.target.value)} /></label>
      <label className="form-field">Statement end<input type="date" required value={review.statement_end_date} onChange={(event) => updateReview("statement_end_date", event.target.value)} /></label>
      <label className="form-field">Payment due date<input type="date" required value={review.payment_due_date} onChange={(event) => updateReview("payment_due_date", event.target.value)} /></label>
      <label className="form-field">Total amount due<input type="number" min="0" step="0.01" required value={review.total_due} onChange={(event) => updateReview("total_due", Number(event.target.value))} /></label>
      <label className="form-field">Minimum amount due<input type="number" min="0" step="0.01" required value={review.minimum_due} onChange={(event) => updateReview("minimum_due", Number(event.target.value))} /></label>
      <label className="form-field">Interest amount<input type="number" min="0" step="0.01" required value={review.interest_amount} onChange={(event) => updateReview("interest_amount", Number(event.target.value))} /></label>
    </div>
    <div className="transaction-review-heading"><div><strong>Transactions ({review.transactions.length})</strong><span>Edit extracted rows or add missing ones.</span></div><button className="button secondary small" type="button" onClick={() => setReview((current) => current ? { ...current, transactions: [...current.transactions, { transaction_date: "", description: "", amount: 0 }] } : current)}><Plus size={14} /> Add row</button></div>
    {review.transactions.length ? <div className="review-transactions"><div className="review-transaction-header"><span>Date</span><span>Description</span><span>Amount</span><span /></div>{review.transactions.map((transaction, index) => <div className="review-transaction-row" key={`${index}-${transaction.description}`}><input aria-label={`Transaction ${index + 1} date`} type="date" value={transaction.transaction_date} onChange={(event) => updateTransaction(index, "transaction_date", event.target.value)} /><input aria-label={`Transaction ${index + 1} description`} required value={transaction.description} onChange={(event) => updateTransaction(index, "description", event.target.value)} placeholder="Description" /><input aria-label={`Transaction ${index + 1} amount`} type="number" step="0.01" required value={transaction.amount} onChange={(event) => updateTransaction(index, "amount", event.target.value)} /><button className="icon-button danger-icon" type="button" aria-label="Remove transaction" onClick={() => setReview((current) => current ? { ...current, transactions: current.transactions.filter((_, rowIndex) => rowIndex !== index) } : current)}><X size={15} /></button></div>)}</div> : <div className="no-transactions">No transactions extracted. You can still confirm the statement, or add transaction rows manually.</div>}
    <label className="confirm-review"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>I reviewed this statement and its transaction details against the original.</span></label>
    <div className="review-privacy"><ShieldCheck size={16} /> Original file data is released from this browser flow and will not be sent or stored.</div>
    <div className="modal-actions review-actions"><button className="button secondary" type="button" onClick={onBack}>Back to file selection</button><button className="button primary" type="button" onClick={onSave} disabled={!confirmed || !selectedCardId || !review.statement_start_date || !review.statement_end_date || !review.payment_due_date || saving}>{saving ? "Saving…" : "Confirm & save"}</button></div>
  </div>;
}
