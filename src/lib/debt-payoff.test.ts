import assert from "node:assert/strict";
import test from "node:test";
import { addMonths, comparePayoff, debtsFromData, MAX_PAYOFF_MONTHS, simulatePayoff, type Debt } from "./debt-payoff.ts";
import { amortizationPayment, generateLoanSchedule, type Loan, type LoanInstallment } from "./loans.ts";

const debt = (id: string, balance: number, annualRate: number, minimumPayment: number): Debt => ({
  id, name: id, kind: "loan", balance, annualRate, minimumPayment,
});

test("adds months across years", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2026-01", 23), "2027-12");
  assert.equal(addMonths("2026-05", 0), "2026-05");
});

test("snowball pays the smallest balance first and avalanche the highest rate first", () => {
  const debts = [debt("big-expensive", 50000, 36, 2000), debt("small-cheap", 5000, 6, 500)];
  const snowball = simulatePayoff(debts, { strategy: "snowball", extra: 3000, startMonth: "2027-01" });
  const avalanche = simulatePayoff(debts, { strategy: "avalanche", extra: 3000, startMonth: "2027-01" });
  assert.deepEqual(snowball.order, ["small-cheap", "big-expensive"]);
  // Snowball clears the small debt sooner; Avalanche clears the expensive one sooner.
  assert.ok(snowball.payoffMonths["small-cheap"] < avalanche.payoffMonths["small-cheap"]);
  assert.ok(avalanche.payoffMonths["big-expensive"] < snowball.payoffMonths["big-expensive"]);
  // Paying the expensive debt first costs less interest overall.
  assert.ok(avalanche.totalInterest < snowball.totalInterest);
});

test("a paid-off debt's minimum rolls into the next debt", () => {
  const debts = [debt("a", 1000, 0, 500), debt("b", 6000, 0, 500)];
  const rolled = simulatePayoff(debts, { strategy: "snowball", extra: 0, startMonth: "2027-01" });
  const minimum = simulatePayoff(debts, { strategy: "minimum", startMonth: "2027-01" });
  assert.equal(minimum.months, 12);
  // a is gone after 2 months; then b gets 1000 a month: 6000 - 2*500 = 5000 left, 5 more months.
  assert.equal(rolled.months, 7);
  assert.equal(rolled.payoffMonths.a, "2027-02");
  assert.equal(rolled.debtFreeMonth, "2027-07");
});

test("a larger extra amount pays off sooner with less interest", () => {
  const debts = [debt("card", 40000, 24, 1600), debt("loan", 120000, 12, 4000)];
  const { minimum, snowball, avalanche } = comparePayoff(debts, 5000, "2027-01");
  for (const plan of [snowball, avalanche]) {
    assert.ok(plan.months < minimum.months);
    assert.ok(plan.totalInterest < minimum.totalInterest);
    assert.equal(plan.monthsSaved, minimum.months - plan.months);
    assert.ok(plan.interestSaved > 0);
  }
  const more = comparePayoff(debts, 10000, "2027-01");
  assert.ok(more.avalanche.months < avalanche.months);
  assert.ok(more.avalanche.totalInterest < avalanche.totalInterest);
});

test("a 0% debt has no interest and nothing to pay is debt-free already", () => {
  const plan = simulatePayoff([debt("free", 1200, 0, 100)], { strategy: "minimum", startMonth: "2027-03" });
  assert.equal(plan.totalInterest, 0);
  assert.equal(plan.totalPaid, 1200);
  assert.equal(plan.months, 12);
  const none = simulatePayoff([], { strategy: "snowball", extra: 500, startMonth: "2027-03" });
  assert.equal(none.months, 0);
  assert.equal(none.debtFreeMonth, "");
});

test("minimum-only payoff matches an amortizing loan's schedule", () => {
  const payment = amortizationPayment(100000, 12, 24);
  const schedule = generateLoanSchedule({ principalAmount: 100000, interestRatePa: 12, durationMonths: 24, startDate: "2027-01-15", paymentDayOfMonth: 15, monthlyPayment: payment });
  const scheduledInterest = schedule.reduce((sum, row) => sum + Number(row.interest_component), 0);
  const plan = simulatePayoff([debt("loan", 100000, 12, payment)], { strategy: "minimum", startMonth: "2027-01" });
  assert.equal(plan.months, 24);
  assert.ok(Math.abs(plan.totalInterest - scheduledInterest) < 1, `${plan.totalInterest} vs ${scheduledInterest}`);
});

test("stops at the month cap when a minimum never covers the interest", () => {
  const plan = simulatePayoff([debt("stuck", 100000, 36, 1000)], { strategy: "minimum", startMonth: "2027-01" });
  assert.equal(plan.capped, true);
  assert.equal(plan.months, MAX_PAYOFF_MONTHS);
  assert.equal(plan.debtFreeMonth, "");
  assert.equal(plan.payoffMonths.stuck, undefined);
});

test("debts come from active loans and unpaid card statements in the plan currency", () => {
  const loan = (id: string, status: Loan["status"], principal = 60000): Loan => ({
    id, user_id: "u", name: `Loan ${id}`, principal_amount: principal, interest_rate_pa: 12, duration_months: 12,
    start_date: "2026-01-15", payment_day_of_month: 15, monthly_amortization: 5331.09, linked_budget_category_id: null,
    auto_sync_budget: true, status, created_at: "", updated_at: "",
  });
  const paidRow = (loanId: string, remaining: number): LoanInstallment => ({
    id: `${loanId}-1`, loan_id: loanId, installment_number: 1, due_date: "2026-01-15", payment_amount: 5331.09,
    principal_component: 4731.09, interest_component: 600, remaining_balance: remaining, status: "PAID",
    paid_date: "2026-01-15", synced_to_budget: true, paid_income_source_id: null, created_at: "", updated_at: "",
  });
  const card = (id: string, apr: number | null, currency = "PHP") => ({
    id, user_id: "u", name: `Card ${id}`, issuer: "Bank", network: "visa", credit_limit: 100000, currency, apr,
    billing_cycle_start_day: 1, payment_due_day: 20, deleted_at: null, created_at: "", updated_at: "",
  }) as Parameters<typeof debtsFromData>[0]["cards"][number];
  const statement = (id: string, cardId: string, end: string, totalDue: number, minimumDue: number, currency = "PHP", due = "2026-12-20") => ({
    id, user_id: "u", card_id: cardId, statement_start_date: "2026-10-01", statement_end_date: end,
    payment_due_date: due, total_due: totalDue, minimum_due: minimumDue, interest_amount: 0, currency, created_at: "",
  }) as Parameters<typeof debtsFromData>[0]["statements"][number];

  const { debts, otherCurrencyCards } = debtsFromData({
    loans: [loan("active", "ACTIVE"), loan("paused", "PAUSED"), loan("done", "PAID_OFF"), loan("cleared", "ACTIVE")],
    installments: [paidRow("active", 55268.91), paidRow("cleared", 0)],
    cards: [card("c1", 36), card("c2", null), card("usd", 20, "USD")],
    statements: [
      statement("old", "c1", "2026-10-31", 99999, 5000, "PHP", "2026-11-20"),
      statement("s1", "c1", "2026-11-30", 20000, 1000),
      statement("s2", "c2", "2026-11-30", 8000, 0),
      statement("s3", "usd", "2026-11-30", 300, 30, "USD"),
    ],
    cardPayments: [{ id: "p1", user_id: "u", card_id: "c1", amount: 5000, currency: "PHP", paid_at: "2026-12-05", created_at: "" } as Parameters<typeof debtsFromData>[0]["cardPayments"][number]],
    currency: "PHP",
    today: "2026-12-28",
  });

  assert.deepEqual(debts.map((row) => row.id), ["loan:active", "card:c1", "card:c2"]);
  assert.equal(debts[0].balance, 55268.91);
  // The latest statement counts, less the payment made since it closed.
  assert.equal(debts[1].balance, 15000);
  // 36% APR on 15,000 is 450 a month; a 1,000 minimum covers it.
  assert.equal(debts[1].minimumPayment, 1000);
  assert.equal(debts[2].rateMissing, true);
  assert.equal(debts[2].annualRate, 0);
  // A 0 minimum is raised to 1% of the balance so the card can be paid off.
  assert.equal(debts[2].minimumPayment, 80);
  assert.deepEqual(otherCurrencyCards, ["Card usd"]);
});
