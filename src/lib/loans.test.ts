import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import {
  amortizationPayment,
  cutoffForPaymentDay,
  ensureLoanCategory,
  generateLoanSchedule,
  installmentForMonth,
  loanMonthTotals,
  loanAllocationForCategory,
  loanActualForCategoryMonth,
  loanSummary,
  installmentPayment,
  paidInstallmentCount,
  validateLoanDraft,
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
    paid_income_source_id: null,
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

test("loan page helpers pick this month's installment, its cutoff and the monthly totals", () => {
  const cutoffs = [
    { key: "cutoff_1" as const, startDay: 1, endDay: 15 },
    { key: "cutoff_2" as const, startDay: 16, endDay: 31 },
  ];
  assert.equal(cutoffForPaymentDay(15, cutoffs), "cutoff_1");
  assert.equal(cutoffForPaymentDay(16, cutoffs), "cutoff_2");
  assert.equal(cutoffForPaymentDay(5, []), "cutoff_1");
  assert.equal(cutoffForPaymentDay(5, [{ key: "cutoff_1", startDay: 10, endDay: 25 }]), "cutoff_2");

  const rows = [
    installment({ id: "a1", loan_id: "loan-a", due_date: "2026-03-10", payment_amount: 1000, status: "PAID" }),
    installment({ id: "a2", loan_id: "loan-a", installment_number: 2, due_date: "2026-04-10", payment_amount: 1000 }),
    installment({ id: "b1", loan_id: "loan-b", due_date: "2026-03-28", payment_amount: 2500.5 }),
    installment({ id: "c1", loan_id: "loan-c", due_date: "2026-03-05", payment_amount: 900 }),
  ];
  assert.equal(installmentForMonth("loan-a", "2026-03", rows)?.id, "a1");
  assert.equal(installmentForMonth("loan-a", "2026-05", rows), null);

  const loans = [
    loan({ id: "loan-a" }),
    loan({ id: "loan-b" }),
    loan({ id: "loan-c", status: "PAUSED" }),
  ];
  assert.deepEqual(loanMonthTotals({ loans, installments: rows, month: "2026-03", cutoffs }), { obligation: 3500.5, paid: 1000, remaining: 2500.5 });
  assert.deepEqual(loanMonthTotals({ loans, installments: rows, month: "2026-03", cutoffs, cutoffView: "cutoff_1" }), { obligation: 1000, paid: 1000, remaining: 0 });
  assert.deepEqual(loanMonthTotals({ loans, installments: rows, month: "2026-03", cutoffs, cutoffView: "cutoff_2" }), { obligation: 2500.5, paid: 0, remaining: 2500.5 });
});

type CategoryRow = { id: string; user_id: string; name: string; deleted_at: string | null };

/** A real Supabase client over an in-memory budget_categories table with its unique name rule. */
function categoryClient(rows: CategoryRow[], failReads = false) {
  const methods: string[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const client = createClient("http://localhost", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        methods.push(method);
        if (method === "GET" && failReads) return json({ message: "lookup failed" }, 400);
        const single = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
        const matches = rows.filter((row) => (["id", "user_id", "name"] as const).every((key) => {
          const filter = url.searchParams.get(key);
          return !filter || filter === `eq.${row[key]}`;
        }));
        if (method === "POST") {
          const body = JSON.parse(String(init?.body));
          if (rows.some((row) => row.user_id === body.user_id && row.name === body.name)) {
            return json({ message: "duplicate key value", code: "23505" }, 409);
          }
          const row = { id: "created", deleted_at: null, ...body };
          rows.push(row);
          return json(single ? row : [row], 201);
        }
        if (method === "PATCH") matches.forEach((row) => Object.assign(row, JSON.parse(String(init?.body))));
        if (method === "DELETE") matches.forEach((row) => rows.splice(rows.indexOf(row), 1));
        return json(single ? matches[0] : matches);
      },
    },
  });
  return { client, methods };
}

const categoryName = "MG ZS Car Loan - Monthly Amortization";

test("loan category reuses an active category and never removes it", async () => {
  const rows: CategoryRow[] = [{ id: "active", user_id: "user-1", name: categoryName, deleted_at: null }];
  const { client, methods } = categoryClient(rows);
  const category = await ensureLoanCategory(client, "user-1", " MG ZS Car Loan ");
  assert.equal(category.id, "active");
  await category.undo();
  assert.deepEqual(methods, ["GET"]);
  assert.equal(rows.length, 1);
});

test("loan category restores a deleted category and hides it again on undo", async () => {
  const deletedAt = "2026-12-15T00:00:00Z";
  const rows: CategoryRow[] = [{ id: "hidden", user_id: "user-1", name: categoryName, deleted_at: deletedAt }];
  const { client, methods } = categoryClient(rows);
  const category = await ensureLoanCategory(client, "user-1", "MG ZS Car Loan");
  assert.equal(category.id, "hidden");
  assert.equal(rows[0].deleted_at, null);
  await category.undo();
  assert.equal(rows[0].deleted_at, deletedAt);
  assert.ok(!methods.includes("POST") && !methods.includes("DELETE"));
});

test("loan category is created when the user has none and removed on undo", async () => {
  const rows: CategoryRow[] = [{ id: "other", user_id: "user-2", name: categoryName, deleted_at: null }];
  const { client } = categoryClient(rows);
  const category = await ensureLoanCategory(client, "user-1", "MG ZS Car Loan");
  assert.equal(category.id, "created");
  assert.equal(rows.length, 2);
  await category.undo();
  assert.deepEqual(rows.map((row) => row.id), ["other"]);
});

test("loan category stops when the lookup fails", async () => {
  const { client, methods } = categoryClient([], true);
  await assert.rejects(ensureLoanCategory(client, "user-1", "MG ZS Car Loan"), /lookup failed/);
  assert.ok(!methods.includes("POST"));
});

test("editing the paid count keeps, adds or removes installment payments", () => {
  const row = (installment_number: number, paid: boolean) => ({
    loan_id: "loan", installment_number, status: paid ? "PAID" : "SCHEDULED",
    paid_date: paid ? `2026-0${installment_number}-20` : null, paid_income_source_id: paid ? "salary" : null,
  }) as LoanInstallment;
  const numbers = (rows: LoanInstallment[], count: number) => [1, 2, 3, 4, 5].map((installmentNumber) =>
    installmentPayment({ installmentNumber, dueDate: `2026-0${installmentNumber}-15`, count, loanInstallments: rows })?.paid_date ?? null);

  const outOfOrder = [row(1, true), row(2, false), row(3, true), row(4, false), row(5, false)];
  assert.equal(paidInstallmentCount("loan", outOfOrder), 2);
  assert.deepEqual(numbers(outOfOrder, 2), ["2026-01-20", null, "2026-03-20", null, null]);
  assert.deepEqual(numbers(outOfOrder, 4), ["2026-01-20", "2026-02-15", "2026-03-20", "2026-04-15", null]);
  assert.deepEqual(numbers(outOfOrder, 1), ["2026-01-20", null, null, null, null]);
  assert.deepEqual(numbers(outOfOrder, 0), [null, null, null, null, null]);
  assert.deepEqual(numbers([], 2), ["2026-01-15", "2026-02-15", null, null, null]);
  assert.deepEqual(
    installmentPayment({ installmentNumber: 1, dueDate: "2026-01-15", count: 4, loanInstallments: outOfOrder }),
    { paid_date: "2026-01-20", paid_income_source_id: "salary" },
  );
});

test("the paid count must be a whole number within the loan duration", () => {
  const draft = { name: "Car", principalAmount: "1000", durationMonths: "12", startDate: "2026-01-15", paymentDay: "15", monthlyPayment: "100" };
  for (const alreadyPaid of ["0", "12"]) assert.equal(validateLoanDraft({ ...draft, alreadyPaid }), "");
  for (const alreadyPaid of ["", "-1", "1.5", "13"]) assert.match(validateLoanDraft({ ...draft, alreadyPaid }), /from 0 to 12/);
});
