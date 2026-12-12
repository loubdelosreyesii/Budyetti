import assert from "node:assert/strict";
import test from "node:test";
import {
  amortizationPayment,
  generateLoanSchedule,
  loanAllocationForCategory,
  loanActualForCategoryMonth,
  loanSummary,
} from "./loans.ts";
import type { Loan, LoanInstallment } from "./loans.ts";

function loan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: "loan-1",
    user_id: "user-1",
    name: "Car loan",
    principal_amount: 1200,
    interest_rate_pa: 12,
    duration_months: 12,
    start_date: "2026-01-31",
    payment_day_of_month: 31,
    monthly_amortization: 106.62,
    linked_budget_category_id: "category-1",
    auto_sync_budget: true,
    status: "ACTIVE",
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function installment(overrides: Partial<LoanInstallment> = {}): LoanInstallment {
  return {
    id: "installment-1",
    loan_id: "loan-1",
    installment_number: 1,
    due_date: "2026-01-31",
    payment_amount: 106.62,
    principal_component: 94.62,
    interest_component: 12,
    remaining_balance: 1105.38,
    status: "SCHEDULED",
    paid_date: null,
    synced_to_budget: true,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

test("amortization payment handles zero interest and standard interest", () => {
  assert.equal(amortizationPayment(1200, 0, 12), 100);
  assert.equal(amortizationPayment(1200, 12, 12), 106.62);
});

test("loan schedule clamps month ends and balances to zero", () => {
  const rows = generateLoanSchedule({
    principalAmount: 1200,
    interestRatePa: 12,
    durationMonths: 12,
    startDate: "2026-01-31",
    paymentDayOfMonth: 31,
  });
  assert.equal(rows.length, 12);
  assert.equal(rows[0].due_date, "2026-01-31");
  assert.equal(rows[1].due_date, "2026-02-28");
  assert.equal(rows[11].remaining_balance, 0);
});

test("loan allocation and paid installments roll into linked budget categories", () => {
  const rows = [
    installment({ id: "one", status: "PAID", paid_date: "2026-01-15" }),
    installment({ id: "two", installment_number: 2, due_date: "2026-02-28", status: "PAID", paid_date: "2026-02-15" }),
  ];
  assert.equal(loanAllocationForCategory("category-1", [loan()]), 106.62);
  assert.equal(loanActualForCategoryMonth("category-1", "2026-02", [loan()], rows), 106.62);
  assert.equal(loanSummary(loan(), rows, "2026-02-20").paidCount, 2);
});
