"use client";

import { PencilLine, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { roundMoney, type BudgetCategory, type BudgetExpense, type BudgetSubcategory } from "@/lib/budget";
import { money, monthName } from "@/lib/budget-format";
import {
  importedExpenseNote,
  isPaymentMethod,
  LAST_PAYMENT_METHOD_KEY,
  localDate,
  paymentMethods,
  validateExpenseDraft,
  type LegacyImportRow,
  type LegacyImportSkip,
  type PaymentMethod,
} from "@/lib/expenses";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { SheetHeader } from "@/components/sheet-header";

const deletedCategoryFilter = "deleted";

export type ExpenseFormTarget = {
  expense?: BudgetExpense;
  categoryId: string;
  subcategoryId: string;
  spentAt: string;
};

function useEscape(onEscape: () => void) {
  const handler = useRef(onEscape);
  useEffect(() => {
    handler.current = onEscape;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") handler.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

async function signedInUserId(supabase: NonNullable<ReturnType<typeof createSupabaseBrowserClient>>) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error(error?.message ?? "Sign in to save expenses.");
  return user.id;
}

export function ExpenseFormDialog({
  target,
  categories,
  subcategories,
  currencyForMonth,
  remainingFor,
  quickCategoryIds = [],
  onClose,
  onSaved,
}: {
  target: ExpenseFormTarget;
  /** Most-used categories, shown as one-tap chips above the form (Quick-add). */
  quickCategoryIds?: string[];
  /** Categories that can take a logged expense. */
  categories: BudgetCategory[];
  subcategories: BudgetSubcategory[];
  currencyForMonth: (month: string) => string;
  /** What is left of an allocation, or null when the month is not the one being viewed. */
  remainingFor: (categoryId: string, subcategoryId: string, month: string) => number | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const { expense } = target;
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [categoryId, setCategoryId] = useState(target.categoryId);
  const [subcategoryId, setSubcategoryId] = useState(target.subcategoryId);
  const [spentAt, setSpentAt] = useState(target.spentAt);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    if (expense) return expense.payment_method;
    try {
      const saved = window.localStorage.getItem(LAST_PAYMENT_METHOD_KEY);
      return isPaymentMethod(saved) ? saved : "cash";
    } catch {
      return "cash";
    }
  });
  const quickCategories = quickCategoryIds
    .map((id) => categories.find((category) => category.id === id))
    .filter((category): category is BudgetCategory => Boolean(category));
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saveInFlight = useRef(false);
  const today = localDate();
  const currency = expense?.currency ?? currencyForMonth((spentAt || today).slice(0, 7));
  const categorySubcategories = subcategories.filter((row) => row.category_id === categoryId);
  const remaining = expense || !categoryId || !spentAt
    ? null
    : remainingFor(categoryId, subcategoryId, spentAt.slice(0, 7));

  function close() {
    if (!saveInFlight.current) onClose();
  }
  useEscape(close);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveInFlight.current) return;
    const validationError = validateExpenseDraft({ amount, categoryId, spentAt }, today);
    const category = categories.find((row) => row.id === categoryId);
    if (validationError || !category) {
      setError(validationError || "Choose a category.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save expenses right now. Please try again later.");
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setError("");
    const values = {
      category_id: category.id,
      subcategory_id: subcategoryId || null,
      category_name: category.name,
      amount: roundMoney(Number(amount)),
      currency,
      spent_at: spentAt,
      payment_method: paymentMethod,
      notes: notes.trim(),
    };
    try {
      const { error: saveError } = expense
        ? await supabase.from("budget_expenses").update(values).eq("id", expense.id).select("id").single()
        : await supabase.from("budget_expenses").insert({ ...values, user_id: await signedInUserId(supabase) });
      if (saveError) throw new Error(saveError.message);
      try {
        window.localStorage.setItem(LAST_PAYMENT_METHOD_KEY, paymentMethod);
      } catch {
        // Remembering the method is a convenience; the expense is already saved.
      }
      await onSaved(`${money(values.amount, currency)} ${expense ? "updated" : "added"} in ${category.name} for ${monthName(spentAt.slice(0, 7))}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The expense could not be saved. Try again.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="modal-card budget-modal" role="dialog" aria-modal="true" aria-labelledby="expense-form-title">
      <SheetHeader titleId="expense-form-title" title={expense ? "Edit expense" : "Add expense"} description="Saved to your account right away." onCancel={close} cancelDisabled={saving} done={{ label: saving ? "Saving…" : expense ? "Save" : "Add", form: "expense-form", disabled: saving }} />
      <form id="expense-form" className="form-stack" onSubmit={(event) => void save(event)}>
        <label className="form-field">Amount ({currency})<input autoFocus required type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
        {remaining !== null && remaining > 0 && <button className="text-button expense-use-remaining" type="button" onClick={() => setAmount(String(remaining))}>Use remaining {money(remaining, currency)}</button>}
        {quickCategories.length > 0 && <div className="expense-category-chips" role="group" aria-label="Frequent categories">
          {quickCategories.map((category) => <button key={category.id} type="button" className={category.id === categoryId ? "selected" : ""} aria-pressed={category.id === categoryId} onClick={() => { setCategoryId(category.id); setSubcategoryId(""); }}>{category.name}</button>)}
        </div>}
        <div className="form-grid">
          <label className="form-field">Category<select required value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setSubcategoryId(""); }}>
            <option value="">Choose a category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          {categorySubcategories.length > 0 && <label className="form-field">Subcategory<select value={subcategoryId} onChange={(event) => setSubcategoryId(event.target.value)}>
            <option value="">No subcategory</option>
            {categorySubcategories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label>}
          <label className="form-field">Date<input required type="date" min="2000-01-01" max={today} value={spentAt} onChange={(event) => setSpentAt(event.target.value)} /></label>
          <label className="form-field">Paid with<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
            {paymentMethods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
          </select></label>
        </div>
        <label className="form-field">Note<input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" /></label>
        <p className="budget-info">Don&apos;t add credit card purchases here. They count when you record the card payment.</p>
        {error && <div className="budget-error" role="alert">{error}</div>}
        <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" disabled={saving} onClick={close}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : expense ? "Save changes" : "Add expense"}</button></div>
      </form>
    </section>
  </div>;
}

export function ExpenseList({
  month,
  expenses,
  categories,
  subcategories,
  disabled,
  onEdit,
  onDeleted,
}: {
  month: string;
  expenses: BudgetExpense[];
  categories: BudgetCategory[];
  subcategories: BudgetSubcategory[];
  disabled: boolean;
  onEdit: (expense: BudgetExpense) => void;
  onDeleted: (message: string) => Promise<void>;
}) {
  const [filter, setFilter] = useState("all");
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const subcategoryById = new Map(subcategories.map((subcategory) => [subcategory.id, subcategory]));
  const monthExpenses = expenses.filter((expense) => expense.spent_at.slice(0, 7) === month);
  const filterKey = (expense: BudgetExpense) =>
    expense.category_id && categoryById.has(expense.category_id) ? expense.category_id : deletedCategoryFilter;
  const usedFilters = new Set(monthExpenses.map(filterKey));
  const activeFilter = usedFilters.has(filter) ? filter : "all";
  const visible = activeFilter === "all" ? monthExpenses : monthExpenses.filter((expense) => filterKey(expense) === activeFilter);
  const totals = new Map<string, number>();
  for (const expense of visible) {
    totals.set(expense.currency, roundMoney((totals.get(expense.currency) ?? 0) + Number(expense.amount)));
  }

  async function remove(expense: BudgetExpense) {
    if (!window.confirm(`Delete the ${money(Number(expense.amount), expense.currency)} expense from ${expense.spent_at}? This cannot be undone.`)) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't update expenses right now. Please try again later.");
      return;
    }
    setDeletingId(expense.id);
    setError("");
    try {
      const { error: deleteError } = await supabase.from("budget_expenses").delete().eq("id", expense.id);
      if (deleteError) setError(deleteError.message);
      else await onDeleted("Expense deleted.");
    } catch {
      setError("The expense could not be deleted. Try again.");
    } finally {
      setDeletingId("");
    }
  }

  return <section className="panel expense-log">
    <div className="panel-heading">
      <div><h2>Expenses in {monthName(month)}</h2><p>Grocery carts, card payments, and paid loan installments are counted automatically and are not listed here.</p></div>
      {monthExpenses.length > 0 && <label className="form-field">Category<select value={activeFilter} onChange={(event) => setFilter(event.target.value)}>
        <option value="all">All categories</option>
        {categories.filter((category) => usedFilters.has(category.id)).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        {usedFilters.has(deletedCategoryFilter) && <option value={deletedCategoryFilter}>Deleted categories</option>}
      </select></label>}
    </div>
    {error && <div className="budget-error" role="alert">{error}</div>}
    {visible.length ? <>
      <div className="expense-total"><span>{visible.length} {visible.length === 1 ? "expense" : "expenses"}</span><strong>{[...totals].map(([currency, total]) => money(total, currency)).join(" · ")}</strong></div>
      <ul className="expense-rows">
        {visible.map((expense) => {
          const category = expense.category_id ? categoryById.get(expense.category_id) : undefined;
          const subcategory = expense.subcategory_id ? subcategoryById.get(expense.subcategory_id) : undefined;
          const name = category?.name ?? expense.category_name;
          const details = [
            new Date(`${expense.spent_at}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
            paymentMethods.find((method) => method.value === expense.payment_method)?.label,
            expense.notes,
          ].filter(Boolean).join(" · ");
          return <li className="expense-row" key={expense.id}>
            <i aria-hidden="true" style={{ background: category?.color ?? "#94a3b8" }} />
            <div><strong>{name}{subcategory && ` · ${subcategory.name}`}{!category && " (deleted category)"}</strong><small>{details}</small></div>
            <b>{money(Number(expense.amount), expense.currency)}</b>
            <span>
              <button className="icon-button" type="button" disabled={disabled || deletingId === expense.id} aria-label={`Edit ${name} expense from ${expense.spent_at}`} onClick={() => onEdit(expense)}><PencilLine size={14} /></button>
              <button className="icon-button danger-text" type="button" disabled={disabled || deletingId === expense.id} aria-label={`Delete ${name} expense from ${expense.spent_at}`} onClick={() => void remove(expense)}><Trash2 size={14} /></button>
            </span>
          </li>;
        })}
      </ul>
    </> : <p className="budget-empty-copy">No expenses logged for {monthName(month)} yet.</p>}
  </section>;
}

export function LegacyImportDialog({
  rows,
  skipped,
  onClose,
  onImported,
}: {
  rows: LegacyImportRow[];
  skipped: LegacyImportSkip[];
  onClose: () => void;
  onImported: (message: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const importInFlight = useRef(false);

  function close() {
    if (!importInFlight.current) onClose();
  }
  useEscape(close);

  async function importRows() {
    if (importInFlight.current) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't move your saved spending right now. Please try again later.");
      return;
    }
    importInFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const userId = await signedInUserId(supabase);
      const { data: imported, error: importError } = await supabase.from("budget_expenses").upsert(
        rows.map((row) => ({
          user_id: userId,
          category_id: row.categoryId,
          subcategory_id: row.subcategoryId,
          category_name: row.categoryName,
          amount: row.amount,
          currency: row.currency,
          spent_at: row.spentAt,
          notes: importedExpenseNote,
          import_key: row.importKey,
        })),
        { onConflict: "user_id,import_key", ignoreDuplicates: true },
      ).select("id");
      if (importError) throw new Error(importError.message);
      const count = imported?.length ?? 0;
      const existing = rows.length - count;
      await onImported(`${count} ${count === 1 ? "amount" : "amounts"} moved to your account.${existing ? ` ${existing} had already been moved from another browser.` : ""}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your saved spending could not be moved. Try again. Amounts already moved are not added twice.");
    } finally {
      importInFlight.current = false;
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="legacy-import-title">
      <SheetHeader titleId="legacy-import-title" title="Move your saved spending" description="Each total becomes one expense that you can edit or delete later." onCancel={close} cancelDisabled={saving} cancelLabel="Not now" done={{ label: saving ? "Moving…" : "Move", onClick: () => void importRows(), disabled: saving }} />
      <div className="form-stack">
        <ul className="legacy-import-rows">{rows.map((row) => <li key={row.importKey}><span>{row.label}<small>{monthName(row.month)}</small></span><b>{money(row.amount, row.currency)}</b></li>)}</ul>
        {skipped.length > 0 && <details><summary>{skipped.length} {skipped.length === 1 ? "amount" : "amounts"} will not be moved</summary>
          <ul className="legacy-import-rows">{skipped.map((row, index) => <li key={`${row.month}-${index}`}><span>{row.label}<small>{monthName(row.month)} · {row.reason}</small></span><b>{money(row.amount, row.currency)}</b></li>)}</ul>
        </details>}
        {error && <div className="budget-error" role="alert">{error}</div>}
        <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" disabled={saving} onClick={close}>Not now</button><button type="button" className="button primary" disabled={saving} onClick={() => void importRows()}>{saving ? "Moving…" : `Move ${rows.length} ${rows.length === 1 ? "amount" : "amounts"}`}</button></div>
      </div>
    </section>
  </div>;
}
