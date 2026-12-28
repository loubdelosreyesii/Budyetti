"use client";

import { Coins, PencilLine, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  incomeTypes,
  oneTimeIncomeTotal,
  projectedPlanIncome,
  roundMoney,
  validateOneTimeIncome,
  type OneTimeIncome,
} from "@/lib/budget";
import { money, monthName } from "@/lib/budget-format";
import { localDate } from "@/lib/expenses";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { SheetHeader } from "@/components/sheet-header";
import type { BudgetData } from "@/lib/use-budget-data";

/** The database refuses to drop a budget's income below what is already allocated. */
function friendlyError(message: string) {
  return /exceed available income/i.test(message)
    ? "This money is already assigned in your budget. Lower an allocation first, then try again."
    : message;
}

function receivedLabel(date: string) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" })
    .format(new Date(`${date}T00:00:00`));
}

export function OneTimeIncomeDialog({
  entry,
  kindSwitch,
  data,
  currentMonth,
  defaultCurrency,
  onClose,
  onSaved,
}: {
  entry?: OneTimeIncome;
  /** Lets a new entry switch back to the regular income form. */
  kindSwitch: ReactNode;
  data: BudgetData;
  currentMonth: string;
  defaultCurrency: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const today = localDate();
  const [name, setName] = useState(entry?.name ?? "");
  const [incomeType, setIncomeType] = useState(entry?.income_type ?? "freelance");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [receivedOn, setReceivedOn] = useState(entry?.received_on ?? today);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saveInFlight = useRef(false);

  const month = (receivedOn || today).slice(0, 7);
  const plan = data.plans.find((row) => row.plan_month.slice(0, 7) === month);
  const planCurrency = plan?.currency ?? defaultCurrency;
  const currency = entry?.currency ?? planCurrency;
  const finished = month < currentMonth || Boolean(plan?.closed_at);
  const otherEntries = data.oneTimeIncome.filter((row) => row.id !== entry?.id);
  const withoutEntry = plan?.income_source_mode === "manual"
    ? roundMoney(Number(plan.income_snapshot)
        - Number(plan.one_time_income_snapshot)
        + oneTimeIncomeTotal(otherEntries, month, planCurrency))
    : projectedPlanIncome({
        month,
        currency: planCurrency,
        mode: plan?.starting_amount_mode === "reset_monthly" ? "reset_monthly" : "carry_forward",
        plans: data.plans,
        incomeSources: data.incomeSources,
        oneTimeIncome: otherEntries,
      }).available;

  function close() {
    if (!saveInFlight.current) onClose();
  }

  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveInFlight.current) return;
    const validationError = validateOneTimeIncome({ name, amount, receivedOn }, today);
    if (validationError) {
      setError(validationError);
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save one-time income right now. Please try again later.");
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setError("");
    const values = {
      name: name.trim(),
      income_type: incomeType,
      amount: roundMoney(Number(amount)),
      currency,
      received_on: receivedOn,
      notes: notes.trim(),
    };
    try {
      if (entry) {
        const { error: updateError } = await supabase
          .from("budget_one_time_income").update(values).eq("id", entry.id).select("id").single();
        if (updateError) throw new Error(updateError.message);
      } else {
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) throw new Error(userError?.message ?? "Sign in to save your income.");
        const { error: insertError } = await supabase
          .from("budget_one_time_income").insert({ ...values, user_id: user.id });
        if (insertError) throw new Error(insertError.message);
      }
      await onSaved(`${money(values.amount, currency)} ${entry ? "updated" : "added"} for ${monthName(month)}.`);
    } catch (caught) {
      setError(caught instanceof Error ? friendlyError(caught.message) : "This income could not be saved. Try again.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="modal-card budget-modal" role="dialog" aria-modal="true" aria-labelledby="one-time-income-title">
      <SheetHeader titleId="one-time-income-title" title={entry ? "Edit one-time income" : "Add one-time income"} description="For money you received once, like a side job or a gift." onCancel={close} cancelDisabled={saving} done={{ label: saving ? "Saving…" : entry ? "Save" : "Add", form: "one-time-income-form", disabled: saving }} />
      {kindSwitch}
      {error && <div className="budget-error" role="alert">{error}</div>}
      <form id="one-time-income-form" className="form-stack" onSubmit={(event) => void save(event)}>
        <label className="form-field">Income name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Weekend catering" /></label>
        <label className="form-field">Income type<select value={incomeType} onChange={(event) => setIncomeType(event.target.value)}>{incomeTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="form-grid">
          <label className="form-field">Amount ({currency})<input required type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label>
          <label className="form-field">Date received<input required type="date" min="2000-01-01" max={today} value={receivedOn} onChange={(event) => setReceivedOn(event.target.value)} /></label>
        </div>
        {finished
          ? <p className="budget-info">{month < currentMonth ? `${monthName(month)} is already over` : `Your ${monthName(month)} budget is closed`}, so this will be saved as a record only. It won&apos;t change your budget.</p>
          : currency !== planCurrency
            ? <p className="budget-info">The {monthName(month)} budget uses {planCurrency}, so this {currency} income will be saved but not added to it.</p>
            : <div className="budget-income-projection"><span>Available funds · {monthName(month)}</span><strong>{money(roundMoney(withoutEntry + (Number(amount) || 0)), currency)}</strong></div>}
        <label className="form-field">Notes<input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" /></label>
        <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" disabled={saving} onClick={close}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : entry ? "Save changes" : "Add income"}</button></div>
      </form>
    </section>
  </div>;
}

export function OneTimeIncomeList({
  entries,
  currentMonth,
  disabled,
  onEdit,
  onDeleted,
}: {
  entries: OneTimeIncome[];
  currentMonth: string;
  disabled: boolean;
  onEdit: (entry: OneTimeIncome) => void;
  onDeleted: (message: string) => Promise<void>;
}) {
  const [chosenMonth, setChosenMonth] = useState(currentMonth);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const months = [...new Set([currentMonth, ...entries.map((entry) => entry.received_on.slice(0, 7))])]
    .sort((left, right) => right.localeCompare(left));
  const month = months.includes(chosenMonth) ? chosenMonth : currentMonth;
  const visible = entries.filter((entry) => entry.received_on.slice(0, 7) === month);

  async function remove(entry: OneTimeIncome) {
    if (!window.confirm(`Delete "${entry.name}" (${money(Number(entry.amount), entry.currency)})? This cannot be undone.`)) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't delete one-time income right now. Please try again later.");
      return;
    }
    setDeletingId(entry.id);
    setError("");
    try {
      const { error: deleteError } = await supabase.from("budget_one_time_income").delete().eq("id", entry.id);
      if (deleteError) setError(friendlyError(deleteError.message));
      else await onDeleted("One-time income deleted.");
    } catch {
      setError("This income could not be deleted. Try again.");
    } finally {
      setDeletingId("");
    }
  }

  return <section className="panel budget-section">
    <div className="panel-heading">
      <div><div className="section-title"><Coins size={18} /><h2>One-time income</h2></div><p>Money you received once. It counts only in the month you received it.</p></div>
      {months.length > 1 && <label className="form-field">Month<select value={month} onChange={(event) => setChosenMonth(event.target.value)}>{months.map((value) => <option key={value} value={value}>{monthName(value)}</option>)}</select></label>}
    </div>
    {error && <div className="budget-error" role="alert">{error}</div>}
    {visible.length ? <div className="budget-source-list">{visible.map((entry) => <article className="budget-source" key={entry.id}>
      <div className="budget-source-copy"><strong>{entry.name}</strong><span>{incomeTypes.find(([value]) => value === entry.income_type)?.[1] ?? entry.income_type} · {receivedLabel(entry.received_on)}</span>{entry.notes && <small>{entry.notes}</small>}</div>
      <div className="budget-source-value"><strong>{money(Number(entry.amount), entry.currency)}</strong><small>one time</small></div>
      <div className="budget-source-actions"><button type="button" className="icon-button" disabled={disabled} aria-label={`Edit ${entry.name}`} onClick={() => onEdit(entry)}><PencilLine size={15} /></button><button type="button" className="icon-button danger-text" disabled={disabled || deletingId === entry.id} aria-label={`Delete ${entry.name}`} title={`Delete ${entry.name}`} onClick={() => void remove(entry)}><Trash2 size={15} /></button></div>
    </article>)}</div> : <p className="budget-empty-copy">No one-time income in {monthName(month)}. Use Add income to record money from a side job, a gift, or a sale.</p>}
  </section>;
}
