"use client";

import { Archive, Check, PencilLine, Plus, Trash2, TrendingUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { SheetHeader } from "@/components/sheet-header";
import { InteractiveDonut } from "@/components/budget-module";
import { OneTimeIncomeDialog, OneTimeIncomeList } from "@/components/one-time-income";
import {
  incomeFrequencies,
  incomeSourceMonth,
  incomeTypes,
  monthlyIncomeAmount,
  monthlyIncomeTotals,
  oneTimeIncomeTotal,
  projectedPlanIncome,
  roundMoney,
  savedIncomeHistory,
  startingAmountTotals,
  totalMonthlyIncome,
  type IncomeSource,
  type OneTimeIncome,
} from "@/lib/budget";
import { chartColors, money, monthName } from "@/lib/budget-format";
import type { BudgetData } from "@/lib/use-budget-data";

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

const incomeChartColors = chartColors.slice(0, 5);
const otherSourcesColor = "#62748e";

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

function currencyTotals(rows: { currency: string; amount: number }[], defaultCurrency: string) {
  return rows.length ? rows.map((row) => money(row.amount, row.currency)).join(" · ") : money(0, defaultCurrency);
}

function compactMoney(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency, notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(amount);
}

function shortMonth(month: string) {
  return new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" }).format(new Date(`${month}-01T00:00:00`));
}

export function IncomeManagement({
  previewMode,
  currentDate,
  defaultCurrency,
  data,
  loading,
  dataError,
  onRefresh,
}: {
  previewMode: boolean;
  currentDate: string;
  defaultCurrency: string;
  data: BudgetData;
  loading: boolean;
  dataError: string;
  onRefresh: () => Promise<void>;
}) {
  const [incomeDraft, setIncomeDraft] = useState<IncomeDraft>(createIncomeDraft());
  const [showIncomeForm, setShowIncomeForm] = useState(false);
  const [oneTimeTarget, setOneTimeTarget] = useState<{ entry?: OneTimeIncome } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedSlice, setSelectedSlice] = useState(-1);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const currentMonth = currentDate.slice(0, 7);
  const selectedPlan = data.plans.find((plan) => plan.plan_month.slice(0, 7) === currentMonth);
  const planCurrency = selectedPlan?.currency ?? defaultCurrency;
  const snapshotRows = data.incomeSnapshots.filter((source) => source.plan_id === selectedPlan?.id);
  const monthlySourceRows = data.incomeSources.map((source) => ({
    source,
    ...incomeSourceMonth(source, data.loanInstallments, currentMonth),
  }));
  const activeCount = data.incomeSources.filter((source) => source.active).length;
  const inactiveCount = data.incomeSources.length - activeCount;

  const distributionTotal = totalMonthlyIncome(data.incomeSources, defaultCurrency);
  const distributionSources = monthlySourceRows
    .filter(({ source, monthlyAmount }) => source.active && source.currency === defaultCurrency && monthlyAmount > 0)
    .map(({ source, monthlyAmount }) => ({ name: source.name, amount: monthlyAmount }));
  const otherSources = distributionSources.slice(incomeChartColors.length);
  const distribution = [
    ...distributionSources.slice(0, incomeChartColors.length)
      .map((row, index) => ({ ...row, color: incomeChartColors[index] })),
    ...(otherSources.length ? [{
      name: `Other sources (${otherSources.length})`,
      amount: roundMoney(otherSources.reduce((total, row) => total + row.amount, 0)),
      color: otherSourcesColor,
    }] : []),
  ];
  const history = savedIncomeHistory(data.plans, defaultCurrency, data.oneTimeIncome);
  const historyMaximum = Math.max(...history.map((row) => row.amount), 1);

  const draftIncomeSource = {
    id: incomeDraft.id || "__draft_income_source__",
    user_id: "",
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
  const incomeDraftProjection = projectedPlanIncome({
    month: currentMonth,
    currency: planCurrency,
    mode: selectedPlan?.starting_amount_mode === "reset_monthly" ? "reset_monthly" : "carry_forward",
    plans: data.plans,
    incomeSources: incomeDraft.id
      ? data.incomeSources.map((source) => source.id === incomeDraft.id ? draftIncomeSource : source)
      : [...data.incomeSources, draftIncomeSource],
    oneTimeIncome: data.oneTimeIncome,
  });

  const oneTimeThisMonth = [...new Set(data.oneTimeIncome.map((entry) => entry.currency))].sort()
    .map((currency) => ({ currency, amount: oneTimeIncomeTotal(data.oneTimeIncome, currentMonth, currency) }))
    .filter((row) => row.amount > 0);

  const kindSwitch = <div className="loan-segmented income-kind" role="group" aria-label="How often you receive this income">
    <button type="button" className={oneTimeTarget ? "" : "active"} aria-pressed={!oneTimeTarget} onClick={() => { setOneTimeTarget(null); setShowIncomeForm(true); }}>Regular income</button>
    <button type="button" className={oneTimeTarget ? "active" : ""} aria-pressed={Boolean(oneTimeTarget)} onClick={() => { closeIncomeForm(); setOneTimeTarget({}); }}>One-time</button>
  </div>;

  function closeIncomeForm() {
    setError("");
    setShowIncomeForm(false);
  }

  function beginAddIncome() {
    setError("");
    setIncomeDraft(createIncomeDraft(undefined, defaultCurrency, `${currentMonth}-01`));
    setShowIncomeForm(true);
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
      setError("We can't save income sources right now. Please try again later.");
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
      setNotice("Income source saved.");
    }
    setSaving(false);
  }

  async function deleteIncome(source: IncomeSource) {
    if (!window.confirm(`Remove "${source.name}" from your income sources?`)) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't update income sources right now. Please try again later.");
      return;
    }
    setError("");
    const { error: deleteError } = await supabase.from("budget_income_sources").delete().eq("id", source.id);
    if (deleteError) setError(deleteError.message);
    else {
      await onRefresh();
      setNotice("Income source removed.");
    }
  }

  // No longer offered for new sources; kept so a saved starting amount can still be changed or turned off.
  const hasSavedStartingAmount = data.incomeSources.some((source) => source.id === incomeDraft.id && source.starting_amount_enabled);

  return <div className="page-content budget-content income-management">
      <div className="page-heading income-heading">
        <div><h1>Income</h1><p>Manage the income that funds your monthly budget.</p></div>
        <button className="button primary" type="button" disabled={previewMode} onClick={beginAddIncome}><Plus size={16} /> Add income</button>
      </div>
      {previewMode && <div className="budget-info" role="status">Sign in to save income sources.</div>}
      {loading && <section className="panel budget-loading"><span className="spinner" />Loading income data…</section>}
      {dataError && <div className="budget-error" role="alert">{dataError}</div>}
      {error && !showIncomeForm && <div className="toast toast-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}
      {notice && !error && <div className="toast" role="status"><Check size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14} /></button></div>}

      <section className="loan-metric-grid income-metric-grid" aria-label="Income summary">
        <div className="loan-metric obligation"><span>Active Sources</span><strong>{activeCount}</strong><small>{inactiveCount ? `${inactiveCount} inactive` : "None inactive"}</small></div>
        <div className="loan-metric balance"><span>Recurring Monthly Income</span><strong>{currencyTotals(monthlyIncomeTotals(data.incomeSources), defaultCurrency)}</strong><small>From active sources</small></div>
        <div className="loan-metric paid"><span>Starting Amounts</span><strong>{currencyTotals(startingAmountTotals(data.incomeSources), defaultCurrency)}</strong><small>Added on top of recurring income</small></div>
        <div className="loan-metric remaining"><span>One-time Income</span><strong>{currencyTotals(oneTimeThisMonth, defaultCurrency)}</strong><small>Received in {monthName(currentMonth)}</small></div>
      </section>

      <section className="income-charts-grid" aria-label="Income charts">
        <section className="panel budget-section">
          <div className="panel-heading"><div><div className="section-title"><TrendingUp size={18} /><h2>Income distribution</h2></div><p>Share of recurring monthly income · {defaultCurrency}</p></div></div>
          {distribution.length ? <div className="income-distribution">
            <InteractiveDonut items={distribution} total={distributionTotal} currency={defaultCurrency} centerLabel="Per month" description="Income distribution" selectedIndex={selectedSlice} onSelect={setSelectedSlice} />
            <ul className="income-legend">{distribution.map((row, index) => <li key={`${row.name}-${index}`} className={index === selectedSlice ? "selected" : undefined}><i style={{ background: row.color }} /><span>{row.name}</span><strong>{money(row.amount, defaultCurrency)}</strong><small>{(row.amount / distributionTotal * 100).toFixed(1)}%</small></li>)}</ul>
          </div> : <p className="budget-empty-copy">Add an active income source to see how your income is divided.</p>}
        </section>
        <section className="panel budget-section">
          <div className="panel-heading"><div><div className="section-title"><TrendingUp size={18} /><h2>Monthly income history</h2></div><p>Recurring and one-time income for each budget · {defaultCurrency}</p></div></div>
          {history.length ? <ol className="income-history">{history.map((row) => <li key={row.month} tabIndex={0} aria-label={`${monthName(row.month)}: ${money(row.amount, defaultCurrency)}`}>
            <div className="income-history-plot"><strong>{compactMoney(row.amount, defaultCurrency)}</strong><i style={{ height: `${row.amount / historyMaximum * 100}%` }} /></div>
            <span>{shortMonth(row.month)}</span>
            <div className="income-history-tooltip" aria-hidden="true"><strong>{money(row.amount, defaultCurrency)}</strong>{monthName(row.month)}</div>
          </li>)}</ol> : <p className="budget-empty-copy">Save a monthly budget to start your income history.</p>}
        </section>
      </section>

      <section className="panel budget-section">
        <div className="panel-heading"><div className="section-title"><TrendingUp size={18} /><h2>Income sources</h2></div></div>
        {monthlySourceRows.length ? <div className="budget-source-list">{monthlySourceRows.map(({ source, monthlyAmount, loanPayments, remaining }) => <article className={!source.active ? "budget-source inactive" : "budget-source"} key={source.id}>
              <div className="budget-source-copy"><strong>{source.name}</strong><span>{incomeTypes.find(([value]) => value === source.income_type)?.[1] ?? source.income_type} · {source.frequency}</span>{source.starting_amount_enabled && <small>Starting amount · {money(Number(source.starting_amount), source.currency)}</small>}{source.notes && <small>{source.notes}</small>}{loanPayments > 0 && <small className="income-source-deduction">Loan payments this month −{money(loanPayments, source.currency)} · Left after loan payments <strong className={remaining < 0 ? "short" : undefined}>{money(remaining, source.currency)}</strong></small>}</div>
              <div className="budget-source-value"><strong>{money(monthlyAmount, source.currency)}</strong><small>per month{!source.active ? " · inactive" : ""}</small></div>
              <div className="budget-source-actions"><button className="icon-button" disabled={previewMode} aria-label={`Edit ${source.name}`} onClick={() => { setError(""); setIncomeDraft(createIncomeDraft(source)); setShowIncomeForm(true); }}><PencilLine size={15} /></button><button className="icon-button danger-text" disabled={previewMode} aria-label={`Remove ${source.name}`} title={`Remove ${source.name}`} onClick={() => void deleteIncome(source)}><Trash2 size={15} /></button></div>
            </article>)}</div> : <p className="budget-empty-copy">Add income sources to calculate monthly income.</p>}
      </section>

      <OneTimeIncomeList
        entries={data.oneTimeIncome}
        currentMonth={currentMonth}
        disabled={previewMode}
        onEdit={(entry) => { setError(""); setOneTimeTarget({ entry }); }}
        onDeleted={async (message) => { await onRefresh(); setNotice(message); }}
      />

      {selectedPlan && <section className="panel budget-section">
        <div className="panel-heading"><div><div className="section-title"><Archive size={18} /><h2>Saved income snapshot</h2></div><p>Saved with your {monthName(currentMonth)} budget · {selectedPlan.currency}</p></div></div>
        <div className="budget-income-snapshot">{snapshotRows.map((source, index) => <span key={`${source.source_name}-${index}`}>{source.source_name}<b>{money(Number(source.monthly_amount), selectedPlan.currency)}</b></span>)}<span>Starting amounts<b>{money(Number(selectedPlan.starting_amount_snapshot), selectedPlan.currency)}</b></span>{Number(selectedPlan.one_time_income_snapshot) > 0 && <span>One-time income<b>{money(Number(selectedPlan.one_time_income_snapshot), selectedPlan.currency)}</b></span>}<span>Carried forward<b>{money(Number(selectedPlan.carry_forward_snapshot), selectedPlan.currency)}</b></span></div>
      </section>}

      {showIncomeForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeIncomeForm(); }}><section className="modal-card budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-income-title">
        <SheetHeader titleId="budget-income-title" title={incomeDraft.id ? "Edit income source" : "Add income source"} description={incomeDraft.id ? `This source is saved in ${incomeDraft.currency}.` : `New sources use your workspace default currency (${defaultCurrency}).`} onCancel={closeIncomeForm} done={{ label: saving ? "Saving…" : "Save", form: "budget-income-form", disabled: saving }} />
        {!incomeDraft.id && kindSwitch}
        {error && <div className="budget-error" role="alert">{error}</div>}
        <form id="budget-income-form" className="form-stack" onSubmit={(event) => void saveIncome(event)}>
          <label className="form-field">Income name<input required maxLength={100} value={incomeDraft.name} onChange={(event) => setIncomeDraft({ ...incomeDraft, name: event.target.value })} placeholder="Primary salary" /></label>
          <div className="form-grid"><label className="form-field">Income type<select value={incomeDraft.income_type} onChange={(event) => setIncomeDraft({ ...incomeDraft, income_type: event.target.value })}>{incomeTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="form-field">Frequency<select value={incomeDraft.frequency} onChange={(event) => setIncomeDraft({ ...incomeDraft, frequency: event.target.value })}>{incomeFrequencies.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
          <label className="form-field">Amount ({incomeDraft.currency})<input required type="number" min="0.01" step="0.01" value={incomeDraft.amount} onChange={(event) => setIncomeDraft({ ...incomeDraft, amount: event.target.value })} /></label>
          {hasSavedStartingAmount && <label className="budget-active-toggle"><input className="ios-switch" type="checkbox" checked={incomeDraft.starting_amount_enabled} onChange={(event) => setIncomeDraft({ ...incomeDraft, starting_amount_enabled: event.target.checked, starting_amount_month: event.target.checked ? `${currentMonth}-01` : incomeDraft.starting_amount_month })} /> Include a starting budget amount</label>}
          {hasSavedStartingAmount && incomeDraft.starting_amount_enabled && <label className="form-field">Starting budget amount ({incomeDraft.currency})<input required type="number" min="0" step="0.01" value={incomeDraft.starting_amount} onChange={(event) => setIncomeDraft({ ...incomeDraft, starting_amount: event.target.value, starting_amount_month: `${currentMonth}-01` })} /><small>Available from {monthName(currentMonth)}. Carry-forward adds it once; monthly reset adds it each month.</small></label>}
          <div className="budget-income-projection"><span>Recurring monthly amount</span><strong>{money(monthlyIncomeAmount(Number(incomeDraft.amount) || 0, incomeDraft.frequency), incomeDraft.currency)}</strong><span>Projected available funds · {monthName(currentMonth)}</span><strong>{money(incomeDraftProjection.available, planCurrency)}</strong></div>
          <label className="form-field">Notes<input maxLength={500} value={incomeDraft.notes} onChange={(event) => setIncomeDraft({ ...incomeDraft, notes: event.target.value })} /></label>
          <label className="budget-active-toggle"><input className="ios-switch" type="checkbox" checked={incomeDraft.active} onChange={(event) => setIncomeDraft({ ...incomeDraft, active: event.target.checked })} /> Active income source</label>
          <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" onClick={closeIncomeForm}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save income"}</button></div>
        </form>
      </section></div>}
      {oneTimeTarget && <OneTimeIncomeDialog
        key={oneTimeTarget.entry?.id ?? "new"}
        entry={oneTimeTarget.entry}
        kindSwitch={oneTimeTarget.entry ? null : kindSwitch}
        data={data}
        currentMonth={currentMonth}
        defaultCurrency={defaultCurrency}
        onClose={() => setOneTimeTarget(null)}
        onSaved={async (message) => { setOneTimeTarget(null); await onRefresh(); setNotice(message); }}
      />}
    </div>;
}
