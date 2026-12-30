import assert from "node:assert/strict";
import test from "node:test";
import {
  daysLeft,
  debtPaidInMonth,
  healthGrade,
  healthScore,
  insightMessages,
  monthRecap,
  periodElapsed,
  type CategoryActual,
  type MonthActuals,
} from "./insights.ts";

function category(id: string, name: string, amount: number, actual: number): CategoryActual {
  return { category_id: id, category_name: name, amount, actual, status: actual > amount ? "Over limit" : "On track" };
}

function month(categories: CategoryActual[], income = 50000, plan: unknown = { id: "plan" }): MonthActuals {
  return {
    plan,
    income,
    allocated: categories.reduce((total, row) => total + row.amount, 0),
    spent: categories.reduce((total, row) => total + row.actual, 0),
    categories,
  };
}

const format = (amount: number) => `P${amount.toFixed(2)}`;

test("periodElapsed and daysLeft count today as a day", () => {
  assert.equal(periodElapsed("2026-12-01", "2026-12-01", "2026-12-31"), 1 / 31);
  assert.equal(periodElapsed("2026-12-31", "2026-12-01", "2026-12-31"), 1);
  assert.equal(periodElapsed("2027-01-05", "2026-12-01", "2026-12-31"), 1);
  assert.equal(periodElapsed("2026-11-20", "2026-12-01", "2026-12-31"), 0);
  assert.equal(daysLeft("2026-12-22", "2026-12-31"), 9);
  assert.equal(daysLeft("2027-01-02", "2026-12-31"), 0);
});

test("debtPaidInMonth adds paid installments and card payments in the currency", () => {
  const paid = debtPaidInMonth({
    month: "2026-12",
    currency: "PHP",
    loanInstallments: [
      { status: "PAID", paid_date: "2026-12-05", due_date: "2026-12-05", payment_amount: 5000 },
      { status: "PAID", paid_date: null, due_date: "2026-12-20", payment_amount: 1000 },
      { status: "UPCOMING", paid_date: null, due_date: "2026-12-25", payment_amount: 9999 },
      { status: "PAID", paid_date: "2026-11-30", due_date: "2026-12-01", payment_amount: 9999 },
    ],
    cardPayments: [
      { paid_at: "2026-12-10", amount: 2500.5, currency: "PHP" },
      { paid_at: "2026-12-10", amount: 100, currency: "USD" },
    ],
  });
  assert.equal(paid, 8500.5);
});

test("monthRecap reports leftover, top categories, changes and overspending", () => {
  const previous = month([category("food", "Food", 8000, 6000), category("fun", "Fun", 3000, 3000), category("bills", "Bills", 5000, 5000)]);
  const current = month([
    category("food", "Food", 8000, 9000),
    category("fun", "Fun", 3000, 1500),
    category("bills", "Bills", 5000, 5000),
    category("new", "New", 1000, 0),
  ]);
  const recap = monthRecap({ current, previous, debtPaid: 4200 });
  assert.equal(recap.leftover, 50000 - 15500);
  assert.equal(recap.planned, 17000);
  assert.deepEqual(recap.topCategories.map((row) => row.name), ["Food", "Bills", "Fun"]);
  assert.equal(recap.biggestIncrease?.name, "Food");
  assert.equal(recap.biggestIncrease?.change, 3000);
  assert.equal(recap.biggestIncrease?.percent, 50);
  assert.equal(recap.biggestDecrease?.name, "Fun");
  assert.equal(recap.biggestDecrease?.percent, -50);
  assert.deepEqual(recap.overBudget, [{ categoryId: "food", name: "Food", overBy: 1000 }]);
  assert.equal(recap.debtPaid, 4200);
});

test("monthRecap without a previous month has no changes and shows overspending as negative leftover", () => {
  const recap = monthRecap({ current: month([category("food", "Food", 8000, 12000)], 10000), previous: null });
  assert.equal(recap.leftover, -2000);
  assert.equal(recap.biggestIncrease, null);
  assert.equal(recap.biggestDecrease, null);
});

test("insightMessages ranks over-budget first, then pace, change and what will be kept", () => {
  const previous = month([category("food", "Food", 8000, 4000), category("transport", "Transport", 2000, 2000), category("fun", "Fun", 3000, 1000)]);
  const current = month([
    category("food", "Food", 8000, 5760),
    category("transport", "Transport", 2000, 2420),
    category("fun", "Fun", 3000, 1000),
  ], 50000);
  const insights = insightMessages({
    current,
    previous,
    previousLabel: "November",
    today: "2026-12-22",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    format,
    limit: 5,
  });
  assert.equal(insights[0].text, "Transport is P420.00 over budget.");
  assert.equal(insights[0].tone, "bad");
  assert.ok(insights.some((row) => row.key === "change-food" && /44% higher than November/.test(row.text)));
  assert.ok(insights.some((row) => row.key === "keep" && row.tone === "good"));
});

test("insightMessages warns when a category runs ahead of the calendar", () => {
  const insights = insightMessages({
    current: month([category("food", "Food", 10000, 7200)], 50000),
    previous: null,
    previousLabel: "November",
    today: "2026-12-10",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    format,
  });
  assert.equal(insights[0].key, "pace-food");
  assert.equal(insights[0].text, "Food: 72% used with 21 days left.");
});

test("insightMessages is empty without a plan and keeps to the limit", () => {
  assert.deepEqual(insightMessages({ current: month([], 0, null), previous: null, previousLabel: "", today: "2026-12-10", periodStart: "2026-12-01", periodEnd: "2026-12-31", format }), []);
  const many = month(["a", "b", "c", "d", "e"].map((id) => category(id, id.toUpperCase(), 100, 200)), 50000);
  assert.equal(insightMessages({ current: many, previous: null, previousLabel: "", today: "2026-12-10", periodStart: "2026-12-01", periodEnd: "2026-12-31", format }).length, 3);
});

test("healthScore gives a healthy month a great score", () => {
  const result = healthScore({
    current: month([category("food", "Food", 20000, 9000), category("bills", "Bills", 26000, 12000)], 50000),
    today: "2026-12-16",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    monthlyDebtPayments: 5000,
    lastExpenseDate: "2026-12-14",
  });
  assert.ok(result);
  assert.equal(result.score, 100);
  assert.equal(result.grade, "Great");
  assert.deepEqual(result.tips, []);
});

test("healthScore drops for over-budget, over-allocated, high debt and no logging", () => {
  const result = healthScore({
    current: month([category("food", "Food", 40000, 50000), category("bills", "Bills", 20000, 10000)], 50000),
    today: "2026-12-10",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    monthlyDebtPayments: 30000,
    lastExpenseDate: "2026-11-01",
  });
  assert.ok(result);
  const points = Object.fromEntries(result.parts.map((part) => [part.key, part.points]));
  assert.equal(points["on-track"], 12);
  assert.equal(points.pace, 0);
  assert.equal(points.planned, 0);
  assert.equal(points.debt, 0);
  assert.equal(points.habit, 0);
  assert.equal(result.score, 12);
  assert.equal(result.grade, "At risk");
  assert.equal(result.tips.length, 2);
});

test("healthScore is null without a plan and handles zero income", () => {
  assert.equal(healthScore({ current: month([], 0, null), today: "2026-12-10", periodStart: "2026-12-01", periodEnd: "2026-12-31", monthlyDebtPayments: 0, lastExpenseDate: "" }), null);
  const zero = healthScore({ current: month([], 0), today: "2026-12-10", periodStart: "2026-12-01", periodEnd: "2026-12-31", monthlyDebtPayments: 0, lastExpenseDate: "" });
  assert.ok(zero);
  assert.ok(zero.score >= 0 && zero.score <= 100);
});

test("healthGrade boundaries", () => {
  assert.equal(healthGrade(80), "Great");
  assert.equal(healthGrade(79), "Good");
  assert.equal(healthGrade(60), "Good");
  assert.equal(healthGrade(59), "Needs attention");
  assert.equal(healthGrade(40), "Needs attention");
  assert.equal(healthGrade(39), "At risk");
});
