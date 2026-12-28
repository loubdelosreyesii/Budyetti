"use client";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Landmark,
  Link2,
  PencilLine,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { SheetHeader } from "@/components/sheet-header";
import {
  amortizationPayment,
  cutoffForPaymentDay,
  ensureLoanCategory,
  generateLoanSchedule,
  installmentDisplayStatus,
  installmentForMonth,
  loanMonthTotals,
  installmentPayment,
  paidInstallmentCount,
  loanSummary,
  validateLoanDraft,
  type Loan,
  type LoanCutoffKey,
  type LoanInstallment,
} from "@/lib/loans";
import { incomeSourceMonth, roundMoney } from "@/lib/budget";
import type { BudgetData } from "@/lib/use-budget-data";

type LoanDraft = {
  id: string;
  name: string;
  principalAmount: string;
  interestRatePa: string;
  durationMonths: string;
  startDate: string;
  paymentDayOfMonth: string;
  monthlyPayment: string;
  linkedCategoryId: string;
  autoCreateCategory: boolean;
  autoSyncBudget: boolean;
  alreadyPaid: string;
  status: Loan["status"];
};

function createDraft(currentDate: string, loan?: Loan, paidCount = 0): LoanDraft {
  return loan
    ? {
        id: loan.id,
        name: loan.name,
        principalAmount: String(loan.principal_amount),
        interestRatePa: String(loan.interest_rate_pa),
        durationMonths: String(loan.duration_months),
        startDate: loan.start_date,
        paymentDayOfMonth: String(loan.payment_day_of_month),
        monthlyPayment: String(loan.monthly_amortization),
        linkedCategoryId: loan.linked_budget_category_id ?? "",
        autoCreateCategory: false,
        autoSyncBudget: loan.auto_sync_budget,
        alreadyPaid: String(paidCount),
        status: loan.status,
      }
    : {
        id: "",
        name: "",
        principalAmount: "",
        interestRatePa: "0",
        durationMonths: "48",
        startDate: currentDate,
        paymentDayOfMonth: currentDate.slice(8, 10).replace(/^0/, ""),
        monthlyPayment: "",
        linkedCategoryId: "",
        autoCreateCategory: false,
        autoSyncBudget: true,
        alreadyPaid: "0",
        status: "ACTIVE",
      };
}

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

function dateLabel(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function shortDate(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function statusLabel(installment: LoanInstallment, today: string) {
  const status = installmentDisplayStatus(installment, today);
  if (status === "PAID") return "Paid & Synced";
  const days = Math.max(0, Math.round(
    (new Date(`${installment.due_date}T00:00:00Z`).getTime() -
      new Date(`${today}T00:00:00Z`).getTime()) / 86400000,
  ));
  return status === "UPCOMING" ? `Upcoming (Due in ${days} days)` : "Scheduled";
}

export type LoanPageCutoff = {
  key: LoanCutoffKey;
  label: string;
  startDay: number;
  endDay: number;
};

type LoanCutoffView = "all" | LoanCutoffKey;
type LoanStatusFilter = "all" | "scheduled" | "paid";

function monthTitle(month: string) {
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T00:00:00`));
}

export function LoanManagement({
  previewMode,
  currentDate,
  currency,
  cutoffs,
  data,
  onRefresh,
}: {
  previewMode: boolean;
  currentDate: string;
  currency: string;
  cutoffs: LoanPageCutoff[];
  data: BudgetData;
  onRefresh: () => Promise<void>;
}) {
  const loans = data.loans;
  const month = currentDate.slice(0, 7);
  const [selectedLoanId, setSelectedLoanId] = useState("");
  const [cutoffView, setCutoffView] = useState<LoanCutoffView>("all");
  const [statusFilter, setStatusFilter] = useState<LoanStatusFilter>("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<LoanDraft>(createDraft(currentDate));
  const [saving, setSaving] = useState(false);
  const [processingId, setProcessingId] = useState("");
  const [paymentTarget, setPaymentTarget] = useState<LoanInstallment | null>(null);
  const [paymentSourceId, setPaymentSourceId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(0);
  const [showEntire, setShowEntire] = useState(false);
  const selectedLoan = loans.find((loan) => loan.id === selectedLoanId);
  const selectedSchedule = useMemo(() => data.loanInstallments
    .filter((installment) => installment.loan_id === selectedLoan?.id)
    .sort((left, right) => left.installment_number - right.installment_number),
  [data.loanInstallments, selectedLoan?.id]);
  const pageSize = showEntire ? Math.max(1, selectedSchedule.length) : 6;
  const pageRows = selectedSchedule.slice(page * pageSize, page * pageSize + pageSize);
  const pageCount = Math.max(1, Math.ceil(selectedSchedule.length / pageSize));
  const paymentSources = data.incomeSources
    .filter((source) => source.active && source.currency === currency)
    .map((source) => ({ source, ...incomeSourceMonth(source, data.loanInstallments, month) }));
  const monthTotals = loanMonthTotals({
    loans,
    installments: data.loanInstallments,
    month,
    cutoffs,
    cutoffView,
  });
  const totalBalance = roundMoney(loans
    .filter((loan) => loan.status === "ACTIVE")
    .reduce((total, loan) => total + loanSummary(loan, data.loanInstallments, currentDate).remaining, 0));
  const cutoffLabel = (key: LoanCutoffKey) =>
    cutoffs.find((cutoff) => cutoff.key === key)?.label ?? (key === "cutoff_1" ? "1st Cutoff" : "2nd Cutoff");
  const query = search.trim().toLocaleLowerCase();
  const rows = loans.map((loan) => {
    const installment = installmentForMonth(loan.id, month, data.loanInstallments);
    const paymentDay = installment ? Number(installment.due_date.slice(8, 10)) : loan.payment_day_of_month;
    return {
      loan,
      installment,
      cutoff: cutoffForPaymentDay(paymentDay, cutoffs),
      summary: loanSummary(loan, data.loanInstallments, currentDate),
      linkedCategory: data.categories.find((category) => category.id === loan.linked_budget_category_id),
    };
  }).filter(({ loan, installment, cutoff, linkedCategory }) => {
    if (cutoffView !== "all" && cutoff !== cutoffView) return false;
    if (statusFilter === "paid" && installment?.status !== "PAID") return false;
    if (statusFilter === "scheduled" && (!installment || installment.status === "PAID")) return false;
    if (!query) return true;
    return loan.name.toLocaleLowerCase().includes(query) ||
      (linkedCategory?.name.toLocaleLowerCase().includes(query) ?? false);
  });

  const draftInstallments = draft.id ? data.loanInstallments.filter((row) => row.loan_id === draft.id) : [];
  const draftPaidCount = Number(draft.alreadyPaid);
  const paymentsToUndo = draft.alreadyPaid === "" || draftPaidCount === paidInstallmentCount(draft.id, draftInstallments)
    ? 0
    : draftInstallments.filter((row) => row.status === "PAID" && row.installment_number > draftPaidCount).length;

  function openForm(loan?: Loan) {
    const nextDraft = createDraft(currentDate, loan, loan ? paidInstallmentCount(loan.id, data.loanInstallments) : 0);
    // Deleted categories are not loaded, so a link to one is shown and saved as "Not linked".
    if (!data.categories.some((category) => category.id === nextDraft.linkedCategoryId)) nextDraft.linkedCategoryId = "";
    setDraft(nextDraft);
    setError("");
    setShowForm(true);
  }

  function calculatedPayment(nextDraft: LoanDraft) {
    return amortizationPayment(
      Number(nextDraft.principalAmount) || 0,
      Number(nextDraft.interestRatePa) || 0,
      Number(nextDraft.durationMonths) || 0,
    );
  }

  async function saveLoan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateLoanDraft({
      name: draft.name,
      principalAmount: draft.principalAmount,
      durationMonths: draft.durationMonths,
      startDate: draft.startDate,
      paymentDay: draft.paymentDayOfMonth,
      monthlyPayment: draft.monthlyPayment,
      alreadyPaid: draft.alreadyPaid,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't save loans right now. Please try again later.");
      return;
    }
    setSaving(true);
    setError("");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setError(userError?.message ?? "Sign in to save loans.");
      setSaving(false);
      return;
    }

    let categoryId = draft.linkedCategoryId || null;
    let undoCategory = async () => {};
    if (draft.autoCreateCategory) {
      try {
        const category = await ensureLoanCategory(supabase, user.id, draft.name);
        categoryId = category.id;
        undoCategory = category.undo;
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "The linked budget category could not be created.");
        setSaving(false);
        return;
      }
    }

    const existing = loans.find((loan) => loan.id === draft.id);
    const payload = {
      user_id: user.id,
      name: draft.name.trim(),
      principal_amount: Number(draft.principalAmount),
      interest_rate_pa: Number(draft.interestRatePa) || 0,
      duration_months: Number(draft.durationMonths),
      start_date: draft.startDate,
      payment_day_of_month: Number(draft.paymentDayOfMonth),
      monthly_amortization: Number(draft.monthlyPayment),
      linked_budget_category_id: categoryId,
      auto_sync_budget: draft.autoSyncBudget,
      status: draft.status,
    };
    const result = existing
      ? await supabase.from("loans").update({
          name: payload.name,
          principal_amount: payload.principal_amount,
          interest_rate_pa: payload.interest_rate_pa,
          duration_months: payload.duration_months,
          start_date: payload.start_date,
          payment_day_of_month: payload.payment_day_of_month,
          monthly_amortization: payload.monthly_amortization,
          linked_budget_category_id: payload.linked_budget_category_id,
          auto_sync_budget: payload.auto_sync_budget,
          status: payload.status,
        }).eq("id", existing.id).select("*").single()
      : await supabase.from("loans").insert(payload).select("*").single();
    if (result.error || !result.data) {
      await undoCategory();
      setError(result.error?.message ?? "The loan could not be saved.");
      setSaving(false);
      return;
    }

    const savedLoan = result.data;
    const existingRows = data.loanInstallments.filter((row) => row.loan_id === savedLoan.id);
    const schedule = generateLoanSchedule({
      principalAmount: payload.principal_amount,
      interestRatePa: payload.interest_rate_pa,
      durationMonths: payload.duration_months,
      startDate: payload.start_date,
      paymentDayOfMonth: payload.payment_day_of_month,
      monthlyPayment: payload.monthly_amortization,
    }).map((row) => {
      const paid = installmentPayment({
        installmentNumber: row.installment_number,
        dueDate: row.due_date,
        count: Number(draft.alreadyPaid),
        loanInstallments: existingRows,
      });
      return {
        ...row,
        loan_id: savedLoan.id,
        status: paid ? "PAID" as const : "SCHEDULED" as const,
        paid_date: paid?.paid_date ?? null,
        paid_income_source_id: paid?.paid_income_source_id ?? null,
        synced_to_budget: true,
      };
    });
    const scheduleResult = existing
      ? await supabase
          .from("loan_installments")
          .upsert(schedule, { onConflict: "loan_id,installment_number" })
      : await supabase.from("loan_installments").insert(schedule);
    const scheduleError = scheduleResult.error;
    if (scheduleError) {
      // An edited loan is already saved with its category, so only a new loan is rolled back.
      if (!existing) {
        await supabase.from("loans").delete().eq("id", savedLoan.id);
        await undoCategory();
      }
      setError(scheduleError.message);
      setSaving(false);
      return;
    }
    if (existing) {
      const { error: trimError } = await supabase
        .from("loan_installments")
        .delete()
        .eq("loan_id", existing.id)
        .gt("installment_number", payload.duration_months);
      if (trimError) {
        setError(`Loan updated, but obsolete schedule rows could not be removed: ${trimError.message}`);
        setSaving(false);
        return;
      }
    }

    await onRefresh();
    setShowForm(false);
    setNotice(existing ? "Loan, schedule, and linked Budget Plan updated." : "Loan added, schedule generated, and Budget Plan synced.");
    window.setTimeout(() => setNotice(""), 4000);
    setSaving(false);
  }

  function incomeSourceName(installment: LoanInstallment | undefined) {
    if (!installment?.paid_income_source_id || installment.status !== "PAID") return "";
    return data.incomeSources.find((source) => source.id === installment.paid_income_source_id)?.name ?? "";
  }

  function openPayment(installment: LoanInstallment) {
    setError("");
    setPaymentSourceId(paymentSources.length === 1 ? paymentSources[0].source.id : "");
    setPaymentTarget(installment);
  }

  function closePayment() {
    if (processingId) return;
    setError("");
    setPaymentTarget(null);
  }

  async function changeInstallment(installment: LoanInstallment, paid: boolean, incomeSourceId: string | null = null) {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't update loan payments right now. Please try again later.");
      return;
    }
    setProcessingId(installment.id);
    setError("");
    const { error: updateError } = await supabase
      .from("loan_installments")
      .update({
        status: paid ? "PAID" : installment.due_date < currentDate ? "OVERDUE" : "SCHEDULED",
        paid_date: paid ? currentDate : null,
        synced_to_budget: paid,
        paid_income_source_id: paid ? incomeSourceId : null,
      })
      .eq("id", installment.id);
    if (updateError) setError(updateError.message);
    else {
      await onRefresh();
      setPaymentTarget(null);
      const sourceName = data.incomeSources.find((source) => source.id === incomeSourceId)?.name;
      setNotice(paid
        ? sourceName ? `Installment marked as paid and deducted from ${sourceName}.` : "Installment marked as paid and added to budget actuals."
        : "Installment marked as unpaid.");
      window.setTimeout(() => setNotice(""), 4000);
    }
    setProcessingId("");
  }

  async function deleteLoan(loan: Loan) {
    if (!window.confirm(`Delete "${loan.name}" and its entire payment schedule?`)) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("We can't remove loans right now. Please try again later.");
      return;
    }
    setProcessingId(loan.id);
    const { error: deleteError } = await supabase.from("loans").delete().eq("id", loan.id);
    if (deleteError) setError(deleteError.message);
    else {
      await onRefresh();
      if (selectedLoanId === loan.id) setSelectedLoanId("");
      setNotice("Loan deleted and Budget Plan allocation updated.");
      window.setTimeout(() => setNotice(""), 4000);
    }
    setProcessingId("");
  }

  const paymentLoan = loans.find((loan) => loan.id === paymentTarget?.loan_id);
  const paymentAmount = Number(paymentTarget?.payment_amount ?? 0);
  const paymentSource = paymentSources.find(({ source }) => source.id === paymentSourceId);
  const remainingAfterPayment = paymentSource ? roundMoney(paymentSource.remaining - paymentAmount) : 0;
  const payingInstallment = Boolean(paymentTarget && processingId === paymentTarget.id);

  const selectedSummary = selectedLoan
    ? loanSummary(selectedLoan, data.loanInstallments, currentDate)
    : null;

  return <div className="page-content loan-management">
    <div className="page-heading loan-heading">
      <div><h1>Loan Management</h1><p>Track active loan balances, durations, and recurring payment schedules.</p></div>
      <button className="button primary" disabled={previewMode} onClick={() => openForm()}><Plus size={16} /> Add Loan</button>
    </div>
    {previewMode && <div className="budget-info">Sign in to add loans and sync recurring obligations.</div>}
    {((error && !paymentTarget) || notice) && <div className={error ? "budget-error" : "budget-notice"} role={error ? "alert" : "status"}>{notice || error}{error && <button className="icon-button" aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button>}</div>}

    <section className="loan-metric-grid" aria-label="Loan summary">
      <div className="loan-metric balance"><span>Total Loan Balance</span><strong>{money(totalBalance, currency)}</strong><small>Across {loans.filter((loan) => loan.status === "ACTIVE").length} active {loans.filter((loan) => loan.status === "ACTIVE").length === 1 ? "loan" : "loans"}</small></div>
      <div className="loan-metric obligation"><span>Monthly Obligation</span><strong>{money(monthTotals.obligation, currency)}</strong><small>Due in {monthTitle(month)}</small></div>
      <div className="loan-metric paid"><span>Paid This Month</span><strong>{money(monthTotals.paid, currency)}</strong><small>Marked as paid</small></div>
      <div className="loan-metric remaining"><span>Remaining Due</span><strong>{money(monthTotals.remaining, currency)}</strong><small>Still scheduled this month</small></div>
    </section>

    <section className="panel loan-table-panel">
      <div className="panel-heading"><div><div className="section-title"><Landmark size={18} /><h2>Recurring Payment Schedule</h2></div><p>{monthTitle(month)} installments for each loan</p></div></div>
      <div className="loan-toolbar">
        <div className="loan-segmented" role="group" aria-label="Loan cutoff filter">
          <button type="button" className={cutoffView === "all" ? "active" : ""} aria-pressed={cutoffView === "all"} onClick={() => setCutoffView("all")}>All Month</button>
          <button type="button" className={cutoffView === "cutoff_1" ? "active" : ""} aria-pressed={cutoffView === "cutoff_1"} onClick={() => setCutoffView("cutoff_1")}>1st Cutoff Only</button>
          <button type="button" className={cutoffView === "cutoff_2" ? "active" : ""} aria-pressed={cutoffView === "cutoff_2"} onClick={() => setCutoffView("cutoff_2")}>2nd Cutoff Only</button>
        </div>
        <div className="loan-segmented" role="group" aria-label="Loan status filter">
          <button type="button" className={statusFilter === "all" ? "active" : ""} aria-pressed={statusFilter === "all"} onClick={() => setStatusFilter("all")}>All</button>
          <button type="button" className={statusFilter === "scheduled" ? "active" : ""} aria-pressed={statusFilter === "scheduled"} onClick={() => setStatusFilter("scheduled")}>Scheduled</button>
          <button type="button" className={statusFilter === "paid" ? "active" : ""} aria-pressed={statusFilter === "paid"} onClick={() => setStatusFilter("paid")}>Paid</button>
        </div>
        <label className="search-field loan-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search loans" aria-label="Search loans" /></label>
      </div>

      {!loans.length ? <div className="loan-empty"><CircleDollarSign size={30} /><h2>No loans yet</h2><p>Add an active loan to generate its payment timeline and sync recurring obligations into your Budget Plan.</p><button className="button primary" disabled={previewMode} onClick={() => openForm()}><Plus size={15} /> Add your first loan</button></div>
        : !rows.length ? <p className="loan-no-results">No loans match these filters.</p>
        : <div className="loan-table-wrap"><table className="loan-table">
          <thead><tr><th>Loan Name / Lender</th><th>Total Loan Amount</th><th>Duration &amp; Progress</th><th>Payment Date</th><th>Cutoff Assignment</th><th>Monthly Amount</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{rows.map(({ loan, installment, cutoff, summary, linkedCategory }) => {
            const paid = installment?.status === "PAID";
            const busy = processingId === loan.id || (installment ? processingId === installment.id : false);
            return <tr key={loan.id} className={selectedLoan?.id === loan.id ? "selected" : undefined}>
              <td data-label="Loan">
                <button type="button" className="loan-name-button" aria-expanded={selectedLoan?.id === loan.id} onClick={() => { setSelectedLoanId((current) => current === loan.id ? "" : loan.id); setPage(0); }}>
                  <strong>{loan.name}</strong>
                </button>
                <small className={linkedCategory ? "loan-linked" : "loan-linked muted"}><Link2 size={12} aria-hidden="true" />{linkedCategory ? `Linked to ${linkedCategory.name}` : "Not linked to Budget"}{loan.status !== "ACTIVE" && ` · ${loan.status === "PAID_OFF" ? "Paid off" : "Paused"}`}</small>
              </td>
              <td data-label="Total Loan Amount">{money(Number(loan.principal_amount), currency)}</td>
              <td data-label="Duration & Progress">
                <span className="loan-progress-text">{summary.paidCount} / {loan.duration_months} mos</span>
                <span className="loan-progress-bar" aria-hidden="true"><i style={{ width: `${summary.progress}%` }} /></span>
              </td>
              <td data-label="Payment Date">{installment ? dateLabel(installment.due_date) : "—"}</td>
              <td data-label="Cutoff"><span className={`loan-cutoff-pill ${cutoff}`}>{cutoffLabel(cutoff)}</span></td>
              <td data-label="Monthly Amount"><strong>{money(Number(installment?.payment_amount ?? loan.monthly_amortization), currency)}</strong></td>
              <td data-label="Status">{installment
                ? <><button type="button" className={`loan-status-toggle ${paid ? "paid" : "scheduled"}`} aria-pressed={paid} title={paid ? "Mark as scheduled" : "Mark as paid"} disabled={previewMode || busy} onClick={() => paid ? void changeInstallment(installment, false) : openPayment(installment)}>{paid ? <Check size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}{busy ? "Updating…" : paid ? "Paid" : "Scheduled"}</button>{incomeSourceName(installment) && <small className="loan-paid-from">Paid from {incomeSourceName(installment)}</small>}</>
                : <span className="loan-status-none">No payment this month</span>}</td>
              <td className="loan-row-actions">
                <button className="icon-button" type="button" disabled={previewMode || busy} aria-label={`Edit ${loan.name}`} onClick={() => openForm(loan)}><PencilLine size={15} /></button>
                <button className="icon-button danger-text" type="button" disabled={previewMode || busy} aria-label={`Delete ${loan.name}`} onClick={() => void deleteLoan(loan)}><Trash2 size={15} /></button>
              </td>
            </tr>;
          })}</tbody>
        </table></div>}
    </section>

    {selectedLoan && selectedSummary && <section className="panel loan-schedule-panel">
      <div className="panel-heading"><div><div className="section-title"><CircleDollarSign size={18} /><h2>{selectedLoan.name} — Loan Details &amp; Schedule</h2></div><p>Recurring schedule and payment timeline</p></div></div>
      <div className="loan-summary-strip">
        <span>Loan Amount <strong>{money(Number(selectedLoan.principal_amount), currency)}</strong></span>
        <span>Duration <strong>{selectedLoan.duration_months} Months</strong></span>
        <span>Start Date | End Date <strong>{shortDate(selectedLoan.start_date)} | {shortDate(selectedSchedule.at(-1)?.due_date ?? "")}</strong></span>
        <span>Monthly Installment <strong>{money(Number(selectedLoan.monthly_amortization), currency)}</strong></span>
        <span>Total Paid <strong>{money(selectedSummary.totalPaid, currency)}</strong></span>
        <span>Remaining <strong>{money(selectedSummary.remaining, currency)}</strong></span>
      </div>
      <div className="loan-schedule-wrap"><table className="loan-schedule-table">
        <thead><tr><th>Payment Date</th><th>Installment #</th><th>Payment Amount</th><th>Budget Status</th><th>Action</th></tr></thead>
        <tbody>{pageRows.map((installment) => {
          const displayStatus = installmentDisplayStatus(installment, currentDate);
          const label = statusLabel(installment, currentDate);
          return <tr key={installment.id}>
            <td data-label="Payment Date">{dateLabel(installment.due_date)}</td>
            <td data-label="Installment #">#{installment.installment_number} / {selectedLoan.duration_months}</td>
            <td data-label="Payment Amount">{money(Number(installment.payment_amount), currency)}</td>
            <td data-label="Budget Status"><span className={`loan-status ${displayStatus.toLocaleLowerCase()}`}>{displayStatus === "PAID" ? <Check size={11} /> : <i />} {label}</span>{incomeSourceName(installment) && <small className="loan-paid-from">Paid from {incomeSourceName(installment)}</small>}</td>
            <td data-label="Action">{displayStatus === "PAID"
              ? <button className="text-button" disabled={processingId === installment.id || previewMode} onClick={() => void changeInstallment(installment, false)}>Mark Unpaid</button>
              : <button className="button secondary small" disabled={processingId === installment.id || previewMode} onClick={() => openPayment(installment)}>{processingId === installment.id ? "Updating…" : "Mark as Paid"}</button>}
            </td>
          </tr>;
        })}</tbody>
      </table></div>
      <div className="loan-schedule-pagination">
        {!showEntire && <div><button className="icon-button" aria-label="Previous schedule page" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}><ChevronLeft size={14} /></button><span>{page + 1} of {pageCount}</span><button className="icon-button" aria-label="Next schedule page" disabled={page >= pageCount - 1} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}><ChevronRight size={14} /></button></div>}
        <button className="text-button" onClick={() => { setShowEntire((current) => !current); setPage(0); }}>{showEntire ? "Show 6 installments" : `View entire ${selectedLoan.duration_months}-month schedule`}</button>
      </div>
    </section>}

    {paymentTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePayment(); }}>
      <section className="modal-card loan-payment-modal" role="dialog" aria-modal="true" aria-labelledby="loan-payment-title">
        <SheetHeader titleId="loan-payment-title" title="Mark installment as paid" description="Choose the income source that pays for it." onCancel={closePayment} cancelDisabled={payingInstallment} done={{ label: payingInstallment ? "Saving…" : "Confirm", form: "loan-payment-form", disabled: payingInstallment || (paymentSources.length > 0 && !paymentSource) }} />
        <form id="loan-payment-form" className="form-stack" onSubmit={(event) => { event.preventDefault(); void changeInstallment(paymentTarget, true, paymentSource?.source.id ?? null); }}>
          <div className="loan-payment-summary"><span><strong>{paymentLoan?.name}</strong><small>Installment #{paymentTarget.installment_number} · Due {dateLabel(paymentTarget.due_date)}</small></span><b>{money(paymentAmount, currency)}</b></div>
          {paymentSources.length
            ? <fieldset className="loan-payment-sources" disabled={payingInstallment}><legend>Income source</legend>{paymentSources.map(({ source, remaining }) => <label key={source.id} className={source.id === paymentSourceId ? "chosen" : undefined}>
              <input type="radio" name="loan-payment-source" required checked={source.id === paymentSourceId} onChange={() => setPaymentSourceId(source.id)} />
              <span>{source.name}</span><span className="loan-payment-left"><strong>{money(remaining, currency)}</strong><small>left this month</small></span>
            </label>)}</fieldset>
            : <p className="budget-info">You have no active income source in {currency}. Add one on the Income page, or mark this as paid without deducting it.</p>}
          {paymentSource && <p className="loan-payment-after">Left in {paymentSource.source.name} after this payment <strong>{money(remainingAfterPayment, currency)}</strong></p>}
          {paymentSource && remainingAfterPayment < 0 && <p className="loan-payment-warning" role="status">{paymentSource.source.name} is short by {money(-remainingAfterPayment, currency)} this month. You can still confirm if you paid with other money.</p>}
          {error && <p className="budget-error" role="alert">{error}</p>}
          <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" disabled={payingInstallment} onClick={closePayment}>Cancel</button><button type="submit" className="button primary" disabled={payingInstallment || (paymentSources.length > 0 && !paymentSource)}>{payingInstallment ? "Saving…" : paymentSources.length ? "Confirm payment" : "Mark as paid without deducting"}</button></div>
        </form>
      </section>
    </div>}

    {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowForm(false); }}>
      <section className="modal-card loan-modal" role="dialog" aria-modal="true" aria-labelledby="loan-form-title">
        <SheetHeader titleId="loan-form-title" title={draft.id ? "Edit loan" : "Add loan"} description="The recurring schedule will be generated from these terms." onCancel={() => setShowForm(false)} cancelDisabled={saving} done={{ label: saving ? "Saving…" : draft.id ? "Save" : "Add", form: "loan-form", disabled: saving }} />
        <form id="loan-form" className="form-stack" onSubmit={(event) => void saveLoan(event)}>
          <label className="form-field">Loan Name<input required maxLength={120} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. MG ZS Car Loan" /></label>
          <div className="form-grid">
            <label className="form-field">Principal Loan Amount ({currency})<input required type="number" min="0.01" step="0.01" value={draft.principalAmount} onChange={(event) => { const next = { ...draft, principalAmount: event.target.value }; setDraft({ ...next, monthlyPayment: calculatedPayment(next).toString() }); }} /></label>
            <label className="form-field">Interest Rate (% p.a.)<input type="number" min="0" max="100" step="0.01" value={draft.interestRatePa} onChange={(event) => { const next = { ...draft, interestRatePa: event.target.value }; setDraft({ ...next, monthlyPayment: calculatedPayment(next).toString() }); }} /></label>
            <label className="form-field">Duration (Months)<input required type="number" min="1" max="600" value={draft.durationMonths} onChange={(event) => { const next = { ...draft, durationMonths: event.target.value }; setDraft({ ...next, monthlyPayment: calculatedPayment(next).toString() }); }} /></label>
            <label className="form-field">Start Date<input required type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} /></label>
            <label className="form-field">Payment Day of Month<input required type="number" min="1" max="31" value={draft.paymentDayOfMonth} onChange={(event) => setDraft({ ...draft, paymentDayOfMonth: event.target.value })} /></label>
            <label className="form-field">Monthly Amortization ({currency})<input required type="number" min="0.01" step="0.01" value={draft.monthlyPayment} onChange={(event) => setDraft({ ...draft, monthlyPayment: event.target.value })} /><small>Auto-calculated and editable.</small></label>
          </div>
          <label className="form-field">Installments already paid<input required type="number" min="0" max={draft.durationMonths} step="1" value={draft.alreadyPaid} onChange={(event) => setDraft({ ...draft, alreadyPaid: event.target.value })} /><small role="status">{paymentsToUndo > 0
            ? `${draftPaidCount ? `Installments after #${draftPaidCount}` : "All installments"} will go back to unpaid, and their payment dates will be removed.`
            : draft.id ? "Change this to correct how many installments are paid." : "Use this for an existing loan imported mid-term."}</small></label>
          <label className="budget-active-toggle"><input className="ios-switch" type="checkbox" checked={draft.autoCreateCategory} onChange={(event) => setDraft({ ...draft, autoCreateCategory: event.target.checked, linkedCategoryId: event.target.checked ? "" : draft.linkedCategoryId })} /> Auto-create a Budget Plan category</label>
          {!draft.autoCreateCategory && <label className="form-field">Linked Budget Category<select value={draft.linkedCategoryId} onChange={(event) => setDraft({ ...draft, linkedCategoryId: event.target.value })}><option value="">Not linked</option>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>}
          <label className="budget-active-toggle"><input className="ios-switch" type="checkbox" checked={draft.autoSyncBudget} onChange={(event) => setDraft({ ...draft, autoSyncBudget: event.target.checked })} /> Automatically sync monthly installment to Budget Plan allocation</label>
          <label className="form-field">Loan Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as Loan["status"] })}><option value="ACTIVE">Active</option><option value="PAUSED">Paused</option><option value="PAID_OFF">Paid off</option></select></label>
          {error && <p className="budget-inline-error" role="alert">{error}</p>}
          <div className="modal-actions sheet-desktop-only"><button type="button" className="button secondary" disabled={saving} onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : draft.id ? "Save changes" : "Add loan"}</button></div>
        </form>
      </section>
    </div>}
  </div>;
}
