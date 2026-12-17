import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

function roundMoney(amount: number) {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function nonNegativeMoney(value: string | number) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? roundMoney(amount) : 0;
}

export type Loan = Database["public"]["Tables"]["loans"]["Row"];
export type LoanInstallment = Database["public"]["Tables"]["loan_installments"]["Row"];
export type LoanStatus = Loan["status"];
export type InstallmentStatus = LoanInstallment["status"];

export type LoanScheduleInput = {
  principalAmount: number;
  interestRatePa: number;
  durationMonths: number;
  startDate: string;
  paymentDayOfMonth: number;
  monthlyPayment?: number;
};

export type GeneratedInstallment = Pick<
  LoanInstallment,
  "installment_number" | "due_date" | "payment_amount" |
  "principal_component" | "interest_component" | "remaining_balance"
>;

function daysInMonth(year: number, monthIndex: number) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function addLoanMonth(startDate: string, paymentDay: number, offset: number) {
  const start = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return "";
  const targetMonth = new Date(Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth() + offset,
    1,
  ));
  const day = Math.min(paymentDay, daysInMonth(
    targetMonth.getUTCFullYear(),
    targetMonth.getUTCMonth(),
  ));
  targetMonth.setUTCDate(day);
  return targetMonth.toISOString().slice(0, 10);
}

export function amortizationPayment(principal: number, annualRate: number, months: number) {
  const safePrincipal = nonNegativeMoney(principal);
  const safeMonths = Math.max(0, Math.floor(months));
  if (!safePrincipal || !safeMonths) return 0;
  const monthlyRate = Math.max(0, annualRate) / 1200;
  if (monthlyRate === 0) return roundMoney(safePrincipal / safeMonths);
  const factor = (1 + monthlyRate) ** safeMonths;
  return roundMoney(safePrincipal * monthlyRate * factor / (factor - 1));
}

export function generateLoanSchedule({
  principalAmount,
  interestRatePa,
  durationMonths,
  startDate,
  paymentDayOfMonth,
  monthlyPayment,
}: LoanScheduleInput): GeneratedInstallment[] {
  const principal = nonNegativeMoney(principalAmount);
  const months = Math.max(0, Math.floor(durationMonths));
  const monthlyRate = Math.max(0, interestRatePa) / 1200;
  const payment = monthlyPayment && monthlyPayment > 0
    ? roundMoney(monthlyPayment)
    : amortizationPayment(principal, interestRatePa, months);
  if (!principal || !months || !payment || !startDate) return [];

  let balance = principal;
  return Array.from({ length: months }, (_, index) => {
    const interest = roundMoney(balance * monthlyRate);
    const finalPayment = index === months - 1
      ? roundMoney(balance + interest)
      : payment;
    const principalComponent = roundMoney(Math.max(0, Math.min(balance, finalPayment - interest)));
    balance = roundMoney(Math.max(0, balance - principalComponent));
    return {
      installment_number: index + 1,
      due_date: addLoanMonth(startDate, paymentDayOfMonth, index),
      payment_amount: finalPayment,
      principal_component: principalComponent,
      interest_component: interest,
      remaining_balance: balance,
    };
  });
}

export function installmentDisplayStatus(installment: LoanInstallment, today: string): InstallmentStatus {
  if (installment.status === "PAID" || installment.status === "OVERDUE") return installment.status;
  if (installment.due_date < today) return "OVERDUE";
  const due = new Date(`${installment.due_date}T00:00:00Z`);
  const current = new Date(`${today}T00:00:00Z`);
  const dayDifference = Math.round((due.getTime() - current.getTime()) / 86400000);
  return dayDifference <= 31 ? "UPCOMING" : "SCHEDULED";
}

export function loanSummary(loan: Loan, installments: LoanInstallment[], today: string) {
  const rows = installments.filter((row) => row.loan_id === loan.id);
  const paid = rows.filter((row) => installmentDisplayStatus(row, today) === "PAID");
  const totalPaid = roundMoney(paid.reduce((sum, row) => sum + Number(row.payment_amount), 0));
  const scheduled = [...rows].sort((a, b) => a.due_date.localeCompare(b.due_date));
  const next = scheduled.find((row) => installmentDisplayStatus(row, today) !== "PAID");
  const lastPaidBalance = paid
    .map((row) => Number(row.remaining_balance))
    .filter(Number.isFinite);
  const latestBalance = paid.length
    ? Math.min(...lastPaidBalance)
    : Number(loan.principal_amount);
  const progress = loan.duration_months > 0
    ? Math.min(100, paid.length / loan.duration_months * 100)
    : 0;
  return {
    paidCount: paid.length,
    totalPaid,
    remaining: roundMoney(latestBalance),
    progress,
    nextDueDate: next?.due_date ?? "",
  };
}

export function loanAllocationForCategory(
  categoryId: string,
  loans: Loan[],
) {
  return roundMoney(loans
    .filter((loan) =>
      loan.status === "ACTIVE" &&
      loan.auto_sync_budget &&
      loan.linked_budget_category_id === categoryId,
    )
    .reduce((total, loan) => total + Number(loan.monthly_amortization), 0));
}

export function loanActualForCategoryMonth(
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
    .filter((row) =>
      linkedIds.has(row.loan_id) &&
      row.status === "PAID" &&
      (row.paid_date ?? row.due_date).slice(0, 7) === month,
    )
    .reduce((total, row) => total + Number(row.payment_amount), 0));
}

export function loanIdForInstallment(
  installmentId: string,
  installments: LoanInstallment[],
) {
  return installments.find((row) => row.id === installmentId)?.loan_id ?? "";
}

export function paidInstallmentCount(loanId: string, installments: LoanInstallment[]) {
  return installments.filter((row) => row.loan_id === loanId && row.status === "PAID").length;
}

/**
 * Payment details an installment keeps when its loan is saved, or null when it is unpaid.
 * An unchanged count leaves recorded payments alone, even when they were made out of order.
 * A changed count means installments 1 to `count` are paid.
 */
export function installmentPayment({
  installmentNumber,
  dueDate,
  count,
  loanInstallments,
}: {
  installmentNumber: number;
  dueDate: string;
  count: number;
  /** The saved installments of this loan only. */
  loanInstallments: LoanInstallment[];
}) {
  const recorded = loanInstallments.filter((row) => row.status === "PAID");
  const saved = recorded.find((row) => row.installment_number === installmentNumber);
  const isPaid = count === recorded.length ? Boolean(saved) : installmentNumber <= count;
  if (!isPaid) return null;
  return saved
    ? { paid_date: saved.paid_date, paid_income_source_id: saved.paid_income_source_id }
    : { paid_date: dueDate, paid_income_source_id: null };
}

export function validateLoanDraft({
  name,
  principalAmount,
  durationMonths,
  startDate,
  paymentDay,
  monthlyPayment,
  alreadyPaid = "0",
}: {
  name: string;
  principalAmount: string;
  durationMonths: string;
  startDate: string;
  paymentDay: string;
  monthlyPayment: string;
  alreadyPaid?: string;
}) {
  if (!name.trim()) return "Enter a loan name.";
  if (!principalAmount || !/^(?:\d+|\d*\.\d{1,2})$/.test(principalAmount) || Number(principalAmount) <= 0) {
    return "Enter a principal amount greater than zero.";
  }
  if (!/^\d+$/.test(durationMonths) || Number(durationMonths) < 1 || Number(durationMonths) > 600) {
    return "Enter a duration between 1 and 600 months.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return "Choose a valid start date.";
  if (!/^\d+$/.test(paymentDay) || Number(paymentDay) < 1 || Number(paymentDay) > 31) {
    return "Choose a payment day from 1 to 31.";
  }
  if (!monthlyPayment || !/^(?:\d+|\d*\.\d{1,2})$/.test(monthlyPayment) || Number(monthlyPayment) <= 0) {
    return "Enter a monthly payment greater than zero.";
  }
  if (!/^\d+$/.test(alreadyPaid) || Number(alreadyPaid) > Number(durationMonths)) {
    return `Enter how many installments are already paid, from 0 to ${Number(durationMonths)}.`;
  }
  return "";
}

export type LoanCutoffKey = "cutoff_1" | "cutoff_2";
export type LoanCutoffWindow = { key: LoanCutoffKey; startDay: number; endDay: number };

/** The installment of a loan that falls due in `month` (YYYY-MM), if any. */
export function installmentForMonth(
  loanId: string,
  month: string,
  installments: LoanInstallment[],
) {
  return installments
    .filter((row) => row.loan_id === loanId && row.due_date.slice(0, 7) === month)
    .sort((left, right) => left.installment_number - right.installment_number)[0] ?? null;
}

/** Which payday cutoff a day of the month belongs to; days outside the 1st window go to the 2nd. */
export function cutoffForPaymentDay(day: number, cutoffs: LoanCutoffWindow[]): LoanCutoffKey {
  const first = cutoffs.find((cutoff) => cutoff.key === "cutoff_1") ?? { startDay: 1, endDay: 15 };
  return day >= first.startDay && day <= first.endDay ? "cutoff_1" : "cutoff_2";
}

/** Monthly loan obligation, paid and remaining amounts for active loans, optionally limited to one cutoff. */
export function loanMonthTotals({
  loans,
  installments,
  month,
  cutoffs,
  cutoffView = "all",
}: {
  loans: Loan[];
  installments: LoanInstallment[];
  month: string;
  cutoffs: LoanCutoffWindow[];
  cutoffView?: "all" | LoanCutoffKey;
}) {
  let obligation = 0;
  let paid = 0;
  for (const loan of loans) {
    if (loan.status !== "ACTIVE") continue;
    const installment = installmentForMonth(loan.id, month, installments);
    if (!installment) continue;
    const cutoff = cutoffForPaymentDay(Number(installment.due_date.slice(8, 10)), cutoffs);
    if (cutoffView !== "all" && cutoff !== cutoffView) continue;
    const amount = nonNegativeMoney(installment.payment_amount);
    obligation += amount;
    if (installment.status === "PAID") paid += amount;
  }
  return {
    obligation: roundMoney(obligation),
    paid: roundMoney(paid),
    remaining: roundMoney(Math.max(0, obligation - paid)),
  };
}

/**
 * Finds, restores, or creates the Budget Plan category for a loan.
 * Deleted categories are only hidden and keep their name, so inserting without
 * checking would break the unique (user_id, name) constraint.
 * `undo` puts the category back as it was if the loan cannot be saved.
 */
export async function ensureLoanCategory(
  supabase: SupabaseClient<Database>,
  userId: string,
  loanName: string,
): Promise<{ id: string; undo: () => Promise<void> }> {
  const name = `${loanName.trim()} - Monthly Amortization`;
  const { data: found, error: findError } = await supabase
    .from("budget_categories")
    .select("id, deleted_at")
    .eq("user_id", userId)
    .eq("name", name)
    .maybeSingle();
  if (findError) throw new Error(findError.message);

  if (found && !found.deleted_at) return { id: found.id, undo: async () => {} };

  if (found) {
    const { error: restoreError } = await supabase
      .from("budget_categories")
      .update({ deleted_at: null })
      .eq("id", found.id)
      .select("id")
      .single();
    if (restoreError) throw new Error(restoreError.message);
    return {
      id: found.id,
      undo: async () => {
        await supabase.from("budget_categories").update({ deleted_at: found.deleted_at }).eq("id", found.id);
      },
    };
  }

  const { data: created, error: createError } = await supabase
    .from("budget_categories")
    .insert({
      user_id: userId,
      name,
      color: "#1f8a66",
      icon: "home",
      notes: "Automatically created for recurring loan amortization.",
    })
    .select("id")
    .single();
  if (createError) throw new Error(createError.message);
  return {
    id: created.id,
    undo: async () => {
      await supabase.from("budget_categories").delete().eq("id", created.id);
    },
  };
}
