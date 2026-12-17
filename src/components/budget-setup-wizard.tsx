"use client";

import { Check, ChevronLeft, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  categoryAllocationTotal,
  createUuid,
  isValidAllocationInput,
  monthlyIncomeAmount,
  projectedPlanIncome,
  roundMoney,
  setupIncomeIsValid,
  setupIncomeTotal,
  validateBudgetPeriod,
  type BudgetCategory,
  type BudgetFrequency,
  type BudgetPlan,
  type BudgetPeriodRange,
  type BudgetSetupIncome,
  type StartingAmountMode,
  type SubcategoryDraft,
} from "@/lib/budget";
import type { BudgetData } from "@/lib/use-budget-data";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { Database } from "@/lib/database.types";
import { loanAllocationForCategory } from "@/lib/loans";
import { clearPendingPlan, planIncomeRows, readPendingPlan } from "@/lib/signup-plan";

type Card = Database["public"]["Tables"]["credit_cards"]["Row"];
type SetupWizardProps = {
  sourcePlan?: BudgetPlan;
  initialPeriod: BudgetPeriodRange;
  carryForward: boolean;
  defaultCurrency: string;
  cards: Card[];
  data: BudgetData;
  onRefresh: () => Promise<void>;
  onOpenBudget: (month: string) => void;
  onCancel: () => void;
};

const steps = ["Period", "Income", "Allocations", "Review", "Finish"] as const;
const frequencies: [BudgetFrequency, string][] = [
  ["weekly", "Weekly"],
  ["biweekly", "Biweekly"],
  ["monthly", "Monthly"],
  ["quarterly", "Quarterly"],
  ["yearly", "Yearly"],
];

export function BudgetSetupWizard({
  sourcePlan,
  initialPeriod,
  carryForward,
  defaultCurrency,
  cards,
  data,
  onRefresh,
  onOpenBudget,
  onCancel,
}: SetupWizardProps) {
  const [step, setStep] = useState(0);
  const [startDate, setStartDate] = useState(initialPeriod.startDate);
  const [endDate, setEndDate] = useState(initialPeriod.endDate);
  const [frequency, setFrequency] = useState<BudgetFrequency>(initialPeriod.frequency);
  // A plan saved from the landing page fills in the first peso budget only.
  const [pendingPlan] = useState(() =>
    !sourcePlan && defaultCurrency === "PHP" ? readPendingPlan() : null,
  );
  const [incomeMode, setIncomeMode] = useState<"existing" | "manual">(pendingPlan ? "manual" : "existing");
  const [manualIncome, setManualIncome] = useState<BudgetSetupIncome[]>(() =>
    pendingPlan
      ? planIncomeRows(pendingPlan).map((row) => ({ id: createUuid(), ...row }))
      : [{ id: createUuid(), name: "", amount: "" }],
  );
  const [allocationMode, setAllocationMode] = useState<"carry" | "scratch">("carry");
  const [categoryRows, setCategoryRows] = useState<BudgetCategory[]>(data.categories);
  const [allocations, setAllocations] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      data.allocations
        .filter((row) => row.plan_id === sourcePlan?.id)
        .map((row) => [row.category_id, String(row.amount)]),
    ),
  );
  const [cardAllocations, setCardAllocations] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      data.cardAllocations
        .filter((row) => row.plan_id === sourcePlan?.id && row.card_id)
        .map((row) => [row.card_id as string, String(row.amount)]),
    ),
  );
  const [subcategoryRows, setSubcategoryRows] = useState<SubcategoryDraft[]>(() =>
    data.subcategories.map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      name: row.name,
      allocation: String(
        data.subcategoryAllocations.find((allocation) =>
          allocation.plan_id === sourcePlan?.id &&
          allocation.subcategory_id === row.id,
        )?.amount ?? 0,
      ),
    })),
  );
  const [newCategoryName, setNewCategoryName] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [newSubcategory, setNewSubcategory] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdPlanId, setCreatedPlanId] = useState("");
  const dialogRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const currency = sourcePlan?.currency ?? defaultCurrency;
  const activeCards = useMemo(
    () => cards.filter((card) => !card.deleted_at && card.currency === currency),
    [cards, currency],
  );
  const startingMode: StartingAmountMode = carryForward ? "carry_forward" : "reset_monthly";
  const incomeProjection = projectedPlanIncome({
    month: startDate.slice(0, 7),
    currency,
    mode: startingMode,
    plans: data.plans,
    incomeSources: data.incomeSources,
    oneTimeIncome: data.oneTimeIncome,
  });
  const existingIncomeRows = data.incomeSources
    .filter((source) => source.active && source.currency === currency)
    .map((source) => ({
      id: source.id,
      name: source.name,
      amount: monthlyIncomeAmount(Number(source.amount), source.frequency),
    }));
  const carryAmount = carryForward ? Math.max(0, Number(sourcePlan?.unallocated_snapshot ?? 0)) : 0;
  const availableIncome = incomeMode === "existing"
    ? incomeProjection.available
    : roundMoney(setupIncomeTotal(manualIncome) + carryAmount + incomeProjection.oneTimeIncome);
  const effectiveAllocations = Object.fromEntries(categoryRows.map((category) => {
    const loanAllocation = loanAllocationForCategory(category.id, data.loans);
    if (loanAllocation > 0) return [category.id, String(loanAllocation)];
    const children = subcategoryRows.filter((row) => row.categoryId === category.id);
    const cardChildren = category.system_key === "credit_cards" ? activeCards.map((card) => card.id) : [];
    const amount = children.length || cardChildren.length
      ? roundMoney(
          categoryAllocationTotal(Object.fromEntries(children.map((row) => [row.id, row.allocation]))) +
          categoryAllocationTotal(Object.fromEntries(cardChildren.map((id) => [id, cardAllocations[id] ?? "0"]))),
        )
      : roundMoney(Number(isValidAllocationInput(allocations[category.id] ?? "") ? allocations[category.id] : 0) || 0);
    return [category.id, String(amount)];
  }));
  const allocated = categoryAllocationTotal(effectiveAllocations);
  const remaining = roundMoney(availableIncome - allocated);
  const periodTitle = new Date(`${startDate}T00:00:00`).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  const periodError = validateBudgetPeriod(
    { startDate, endDate, frequency },
    data.plans,
    createdPlanId,
  );
  const validAllocationInputs = categoryRows.every((category) => {
    const loanSynced = loanAllocationForCategory(category.id, data.loans) > 0;
    const children = subcategoryRows.filter((row) => row.categoryId === category.id);
    const names = children.map((row) => row.name.trim().toLocaleLowerCase());
    return (loanSynced || isValidAllocationInput(allocations[category.id] ?? "")) &&
      children.every((row) =>
        Boolean(row.name.trim()) &&
        isValidAllocationInput(row.allocation),
      ) &&
      new Set(names).size === names.length;
  });
  const validCardAllocations = activeCards.every((card) =>
    isValidAllocationInput(cardAllocations[card.id] ?? ""),
  );
  const validIncome = incomeMode === "existing"
    ? existingIncomeRows.length > 0 || incomeProjection.available >= 0
    : setupIncomeIsValid(manualIncome, false) &&
      manualIncome.length > 0 &&
      new Set(manualIncome.map((entry) => entry.name.trim().toLocaleLowerCase())).size === manualIncome.length &&
      manualIncome.every((entry) =>
        !existingIncomeRows.some((source) =>
          source.name.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase(),
        ),
      );
  const periodMonth = `${startDate.slice(0, 7)}-01`;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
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
  }, [onCancel, saving]);

  function chooseAllocationMode(mode: "carry" | "scratch") {
    setAllocationMode(mode);
    if (mode === "carry") {
      setAllocations(Object.fromEntries(
        data.allocations
          .filter((row) => row.plan_id === sourcePlan?.id)
          .map((row) => [row.category_id, String(row.amount)]),
      ));
      setCardAllocations(Object.fromEntries(
        data.cardAllocations
          .filter((row) => row.plan_id === sourcePlan?.id && row.card_id)
          .map((row) => [row.card_id as string, String(row.amount)]),
      ));
      setSubcategoryRows(data.subcategories.map((row) => ({
        id: row.id,
        categoryId: row.category_id,
        name: row.name,
        allocation: String(data.subcategoryAllocations.find((allocation) =>
          allocation.plan_id === sourcePlan?.id &&
          allocation.subcategory_id === row.id,
        )?.amount ?? 0),
      })));
    } else {
      setAllocations(Object.fromEntries(categoryRows.map((category) => [category.id, "0"])));
      setCardAllocations(Object.fromEntries(activeCards.map((card) => [card.id, "0"])));
      setSubcategoryRows((current) => current.map((row) => ({ ...row, allocation: "0" })));
    }
    setError("");
  }

  async function addCategory() {
    const name = newCategoryName.trim();
    if (!name) {
      setError("Enter a category name.");
      return;
    }
    if (categoryRows.some((row) => row.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError("A category with this name already exists.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't add budget categories right now. Please try again later.");
      return;
    }
    setAddingCategory(true);
    setError("");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setError(userError?.message ?? "Sign in to add budget categories.");
      setAddingCategory(false);
      return;
    }
    const { data: category, error: saveError } = await supabase.from("budget_categories").insert({
      user_id: user.id,
      name,
      color: "#1f8a66",
      icon: "circle",
      notes: "",
    }).select("*").single();
    if (saveError || !category) {
      setError(saveError?.message ?? "The category could not be added.");
    } else {
      setCategoryRows((current) => [...current, category]);
      setAllocations((current) => ({ ...current, [category.id]: "0" }));
      setNewCategoryName("");
    }
    setAddingCategory(false);
  }

  function addSubcategory(categoryId: string) {
    const name = (newSubcategory[categoryId] ?? "").trim();
    if (!name) {
      setError("Enter a subcategory name.");
      return;
    }
    if (subcategoryRows.some((row) =>
      row.categoryId === categoryId &&
      row.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )) {
      setError("A subcategory with this name already exists in this category.");
      return;
    }
    setSubcategoryRows((current) => [
      ...current,
      { id: createUuid(), categoryId, name, allocation: "0" },
    ]);
    setNewSubcategory((current) => ({ ...current, [categoryId]: "" }));
    setError("");
  }

  function continueStep() {
    if (step === 0 && periodError) {
      setError(periodError);
      return;
    }
    if (step === 1 && !validIncome) {
      setError("Add at least one valid income entry with a unique name.");
      return;
    }
    if (step === 2 && (!validAllocationInputs || !validCardAllocations || remaining < 0)) {
      setError(remaining < 0
        ? "Allocation exceeds available income."
        : "Enter unique subcategory names and valid non-negative allocation amounts.");
      return;
    }
    setError("");
    setStep((current) => Math.min(3, current + 1));
  }

  async function createBudget() {
    if (saving || periodError) return;
    if (!validIncome || !validAllocationInputs || !validCardAllocations || remaining < 0) {
      setError("Review the highlighted period, income, and allocation values before creating the budget.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't create the budget right now. Please try again later.");
      return;
    }
    setSaving(true);
    setError("");
    const persistedSubcategories = [
      ...data.subcategories.map((saved) => {
        const draft = subcategoryRows.find((row) => row.id === saved.id);
        return {
          id: saved.id,
          category_id: saved.category_id,
          name: draft?.name ?? saved.name,
        };
      }),
      ...subcategoryRows
        .filter((row) => !data.subcategories.some((saved) => saved.id === row.id))
        .map((row) => ({ id: row.id, category_id: row.categoryId, name: row.name })),
    ];
    const { data: planId, error: createError } = await supabase.rpc("create_budget_period_from_setup", {
      p_month: periodMonth,
      p_start_date: startDate,
      p_end_date: endDate,
      p_frequency: frequency,
      p_currency: currency,
      p_notes: notes.trim(),
      p_starting_amount_mode: startingMode,
      p_income_entries: incomeMode === "manual"
        ? manualIncome.map((entry) => ({
            name: entry.name.trim(),
            amount: roundMoney(Number(entry.amount)),
          }))
        : null,
      p_allocations: categoryRows.map((category) => ({
        category_id: category.id,
        amount: Number(effectiveAllocations[category.id]) || 0,
      })),
      p_card_allocations: activeCards.map((card) => ({
        card_id: card.id,
        amount: Number(cardAllocations[card.id]) || 0,
      })),
      p_subcategories: persistedSubcategories,
      p_subcategory_allocations: subcategoryRows
        .filter((row) => categoryRows.some((category) => category.id === row.categoryId))
        .map((row) => ({
          category_id: row.categoryId,
          subcategory_id: row.id,
          amount: Number(row.allocation) || 0,
        })),
    });
    if (createError || !planId) {
      setError(createError?.message ?? "The budget could not be created. No duplicate budget was saved.");
      setSaving(false);
      return;
    }
    setCreatedPlanId(planId);
    if (pendingPlan) clearPendingPlan();
    await onRefresh();
    setSaving(false);
    setStep(4);
  }

  function renderIncomeRows() {
    const rows = incomeMode === "existing"
      ? existingIncomeRows
      : manualIncome.map((entry) => ({
          id: entry.id,
          name: entry.name || "Unnamed income",
          amount: Number(entry.amount) || 0,
        }));
    return rows.length
      ? rows.map((row) => <div key={row.id}><span>{row.name}</span><strong>{money(row.amount, currency)}</strong></div>)
      : <p className="budget-empty-copy">No income entries selected.</p>;
  }

  return <div className="modal-backdrop budget-setup-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !saving) onCancel();
  }}>
    <section ref={dialogRef} className="modal-card budget-setup-modal" role="dialog" aria-modal="true" aria-labelledby="budget-setup-title">
      <header className="budget-setup-header">
        <div>
          <span className="budget-setup-kicker">Budget period setup</span>
          <h2 id="budget-setup-title" ref={headingRef} tabIndex={-1}>
            {step === 4 ? `${periodTitle} budget is ready` : `Set up ${periodTitle} budget`}
          </h2>
          {step !== 4 && <p>Complete the five-step walkthrough to create the next budget period.</p>}
        </div>
        <button className="icon-button" disabled={saving} onClick={onCancel} aria-label="Close budget setup"><X size={18} /></button>
      </header>
      <ol className="budget-setup-stepper" aria-label="Budget setup progress">
        {steps.map((label, index) => <li key={label} className={index === step ? "current" : index < step ? "complete" : ""} aria-current={index === step ? "step" : undefined}>
          <span aria-hidden="true">{index < step ? <Check size={12} /> : index + 1}</span>{label}
        </li>)}
      </ol>

      {error && <div className="budget-setup-error" role="alert">{error}</div>}

      {step === 0 && <div className="budget-setup-body">
        <div className="budget-setup-section-heading"><div><h3>Period</h3><p>Choose the date range for the new budget.</p></div></div>
        <div className="budget-setup-form-grid">
          <label className="form-field">Start date<input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} aria-invalid={Boolean(periodError)} /></label>
          <label className="form-field">End date<input required type="date" min={startDate || undefined} value={endDate} onChange={(event) => setEndDate(event.target.value)} aria-invalid={Boolean(periodError)} /></label>
          <label className="form-field">Frequency<select value={frequency} onChange={(event) => setFrequency(event.target.value as BudgetFrequency)}>{frequencies.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
        <div className="budget-setup-info"><Check size={16} /><span>The period is checked against existing active budgets. Closed budgets remain available for historical viewing.</span></div>
      </div>}

      {step === 1 && <div className="budget-setup-body">
        <div className="budget-setup-section-heading"><div><h3>Budget income</h3><p>Choose existing income or enter setup-only income for this period.</p></div></div>
        <div className="budget-setup-choice" role="radiogroup" aria-label="Income source">
          <label><input type="radio" name="budget-income-mode" value="existing" checked={incomeMode === "existing"} onChange={() => setIncomeMode("existing")} /> <span><strong>Use existing income</strong><small>Copy the active income sources for {currency}.</small></span></label>
          <label><input type="radio" name="budget-income-mode" value="manual" checked={incomeMode === "manual"} onChange={() => setIncomeMode("manual")} /> <span><strong>Enter income manually</strong><small>Type the income for this budget only, without changing your saved income.</small></span></label>
        </div>
        {incomeMode === "existing" ? <div className="budget-setup-income-list">
          {existingIncomeRows.map((row) => <div key={row.id}><span>{row.name}</span><strong>{money(row.amount, currency)}</strong></div>)}
          <div><span>Starting amounts</span><strong>{money(incomeProjection.startingAmount, currency)}</strong></div>
          {incomeProjection.oneTimeIncome > 0 && <div><span>One-time income</span><strong>{money(incomeProjection.oneTimeIncome, currency)}</strong></div>}
          <div><span>Carry forward</span><strong>{money(carryAmount, currency)}</strong></div>
        </div> : <div className="budget-setup-manual-income">
          {manualIncome.map((entry) => <div className="budget-setup-income-row" key={entry.id}>
            <label className="form-field">Income source<input value={entry.name} onChange={(event) => setManualIncome((current) => current.map((row) => row.id === entry.id ? { ...row, name: event.target.value } : row))} /></label>
            <label className="form-field">Amount ({currency})<input type="number" min="0" step="0.01" inputMode="decimal" value={entry.amount} onChange={(event) => {
              if (isValidAllocationInput(event.target.value)) setManualIncome((current) => current.map((row) => row.id === entry.id ? { ...row, amount: event.target.value } : row));
            }} /></label>
            <button className="icon-button danger-text" type="button" aria-label={`Remove ${entry.name || "income entry"}`} disabled={manualIncome.length === 1} onClick={() => setManualIncome((current) => current.filter((row) => row.id !== entry.id))}><Trash2 size={15} /></button>
          </div>)}
          <button className="button secondary small" type="button" onClick={() => setManualIncome((current) => [...current, { id: createUuid(), name: "", amount: "" }])}><Plus size={14} /> Add income</button>
        </div>}
        <aside className="budget-setup-summary" aria-label="Available income summary">
          <span>Available income</span><strong>{money(availableIncome, currency)}</strong>
        </aside>
      </div>}

      {step === 2 && <div className="budget-setup-body">
        <div className="budget-setup-section-heading"><div><h3>Category allocations</h3><p>Copy the current plan or start with zero allocations.</p></div></div>
        <div className="budget-setup-choice" role="radiogroup" aria-label="Allocation starting point">
          <label><input type="radio" name="budget-allocation-mode" value="carry" checked={allocationMode === "carry"} onChange={() => chooseAllocationMode("carry")} /> <span><strong>Carry forward existing allocations</strong><small>Copied values affect only the new budget period.</small></span></label>
          <label><input type="radio" name="budget-allocation-mode" value="scratch" checked={allocationMode === "scratch"} onChange={() => chooseAllocationMode("scratch")} /> <span><strong>Start from scratch</strong><small>Keep categories and reset all allocation amounts.</small></span></label>
        </div>
        <div className="budget-setup-allocation-layout">
          <div className="budget-setup-allocation-table">
            <div className="budget-setup-allocation-head" aria-hidden="true"><span>Category</span><span>Allocation</span><span>Actions</span></div>
            {categoryRows.map((category) => {
              const children = subcategoryRows.filter((row) => row.categoryId === category.id);
              const hasCardChildren = category.system_key === "credit_cards";
              const calculated = children.length > 0 || hasCardChildren;
              const loanSynced = loanAllocationForCategory(category.id, data.loans) > 0;
              return <div className="budget-setup-category-group" key={category.id}>
                <div className="budget-setup-category-row">
                  <div><span className="budget-category-mark" style={{ color: category.color, backgroundColor: `${category.color}18` }}><Plus size={12} /></span><span><strong>{category.name}</strong>{calculated && !loanSynced && <small>From subcategories</small>}{loanSynced && <small>Synced from Loans</small>}</span></div>
                  <div>{calculated || loanSynced
                    ? <span className="budget-calculated-value">{money(Number(effectiveAllocations[category.id]) || 0, currency)}</span>
                    : <input aria-label={`Allocation for ${category.name}`} type="number" min="0" step="0.01" inputMode="decimal" value={allocations[category.id] ?? "0"} onChange={(event) => {
                        if (isValidAllocationInput(event.target.value)) setAllocations((current) => ({ ...current, [category.id]: event.target.value }));
                      }} />}
                  </div>
                  <button className="icon-button danger-text" type="button" disabled={loanSynced} aria-label={`Remove ${category.name} from this budget`} onClick={() => setCategoryRows((current) => current.filter((row) => row.id !== category.id))}><Trash2 size={15} /></button>
                </div>
                {calculated && <div className="budget-setup-children">
                  {hasCardChildren && activeCards.map((card) => <div className="budget-setup-child-row" key={card.id}>
                    <span>{card.name}<small>Credit card</small></span>
                    <input aria-label={`Allocation for ${card.name}`} type="number" min="0" step="0.01" inputMode="decimal" value={cardAllocations[card.id] ?? "0"} onChange={(event) => {
                      if (isValidAllocationInput(event.target.value)) setCardAllocations((current) => ({ ...current, [card.id]: event.target.value }));
                    }} />
                    <span aria-hidden="true" />
                  </div>)}
                  {children.map((row) => <div className="budget-setup-child-row" key={row.id}>
                    <input aria-label={`Subcategory name for ${row.name}`} value={row.name} onChange={(event) => setSubcategoryRows((current) => current.map((child) => child.id === row.id ? { ...child, name: event.target.value } : child))} />
                    <input aria-label={`Allocation for ${row.name}`} type="number" min="0" step="0.01" inputMode="decimal" value={row.allocation} onChange={(event) => {
                      if (isValidAllocationInput(event.target.value)) setSubcategoryRows((current) => current.map((child) => child.id === row.id ? { ...child, allocation: event.target.value } : child));
                    }} />
                    <button className="icon-button danger-text" type="button" aria-label={`Remove ${row.name} allocation`} onClick={() => setSubcategoryRows((current) => current.filter((child) => child.id !== row.id))}><Trash2 size={14} /></button>
                  </div>)}
                </div>}
                <div className="budget-setup-add-child">
                  <input aria-label={`New subcategory for ${category.name}`} value={newSubcategory[category.id] ?? ""} placeholder="Subcategory name" onChange={(event) => setNewSubcategory((current) => ({ ...current, [category.id]: event.target.value }))} />
                  <button className="text-button" type="button" onClick={() => addSubcategory(category.id)}><Plus size={13} /> Add subcategory</button>
                </div>
              </div>;
            })}
            <div className="budget-setup-add-category">
              <label className="form-field">New category<input maxLength={80} value={newCategoryName} placeholder="Category name" onChange={(event) => setNewCategoryName(event.target.value)} /></label>
              <button className="button secondary small" type="button" disabled={addingCategory} onClick={() => void addCategory()}><Plus size={14} /> Add category</button>
            </div>
          </div>
          <aside className="budget-setup-summary" aria-label="Allocation summary">
            <div><span>Available income</span><strong>{money(availableIncome, currency)}</strong></div>
            <div><span>Allocated</span><strong>{money(allocated, currency)}</strong></div>
            <div><span>Remaining to allocate</span><strong className={remaining < 0 ? "budget-over-limit" : ""}>{money(remaining, currency)}</strong></div>
            <p>Changes apply only to the new budget period.</p>
          </aside>
        </div>
      </div>}

      {step === 3 && <div className="budget-setup-body">
        <div className="budget-setup-section-heading"><div><h3>Review budget</h3><p>Confirm the selected values before creating the period.</p></div></div>
        <div className="budget-setup-review-grid">
          <section className="budget-setup-review-card" aria-label="Period summary">
            <h4>Period</h4>
            <div><span>Dates</span><strong>{new Date(`${startDate}T00:00:00`).toLocaleDateString()} – {new Date(`${endDate}T00:00:00`).toLocaleDateString()}</strong></div>
            <div><span>Frequency</span><strong>{frequencies.find(([value]) => value === frequency)?.[1]}</strong></div>
            <div><span>Available income</span><strong>{money(availableIncome, currency)}</strong></div>
            <div><span>Allocated</span><strong>{money(allocated, currency)}</strong></div>
            <div><span>Remaining</span><strong>{money(remaining, currency)}</strong></div>
          </section>
          <section className="budget-setup-review-card" aria-label="Income summary">
            <h4>Income summary</h4>{renderIncomeRows()}
            {incomeProjection.oneTimeIncome > 0 && <div><span>One-time income</span><strong>{money(incomeProjection.oneTimeIncome, currency)}</strong></div>}
          <div><span>Carry forward</span><strong>{money(carryAmount, currency)}</strong></div>
          </section>
          <section className="budget-setup-review-card" aria-label="Category allocation summary">
            <h4>Category allocation summary</h4>{categoryRows.map((category) => <div key={category.id}><span>{category.name}</span><strong>{money(Number(effectiveAllocations[category.id]) || 0, currency)}</strong></div>)}
            <div className="budget-setup-review-total"><span>Total allocated</span><strong>{money(allocated, currency)}</strong></div>
          </section>
        </div>
        <label className="form-field budget-setup-notes">Notes<textarea rows={3} maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional notes for this budget" /></label>
      </div>}

      {step === 4 && <div className="budget-setup-finish" role="status" aria-live="polite">
        <span className="budget-setup-finish-check" aria-hidden="true"><Check size={28} /></span>
        <h3>{periodTitle} budget is ready</h3>
        <p>Your budget has been created and is now available in your Overview.</p>
        <dl>
          <div><dt>Period</dt><dd>{new Date(`${startDate}T00:00:00`).toLocaleDateString()} – {new Date(`${endDate}T00:00:00`).toLocaleDateString()}</dd></div>
          <div><dt>Available income</dt><dd>{money(availableIncome, currency)}</dd></div>
          <div><dt>Allocated</dt><dd>{money(allocated, currency)}</dd></div>
        </dl>
      </div>}

      <footer className="budget-setup-actions">
        {step < 4 ? <>
          <button className="button secondary" type="button" disabled={step === 0 || saving} onClick={() => { setStep((current) => Math.max(0, current - 1)); setError(""); }}><ChevronLeft size={15} /> Back</button>
          {step < 3
            ? <button className="button primary" type="button" onClick={continueStep}>Continue</button>
            : <button className="button primary" type="button" disabled={saving} onClick={() => void createBudget()}>{saving ? "Creating…" : "Create budget"}</button>}
        </> : <>
          <button className="button secondary" type="button" onClick={() => onOpenBudget(startDate.slice(0, 7))}>Go to Overview</button>
          <button className="button primary" type="button" onClick={() => onOpenBudget(startDate.slice(0, 7))}>View budget</button>
        </>}
      </footer>
    </section>
  </div>;
}

function money(amount: number, currency: string) {
  const safe = Number.isFinite(amount) ? roundMoney(amount) : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(2)}`;
  }
}
