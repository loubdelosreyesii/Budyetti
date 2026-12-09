import assert from "node:assert/strict";
import test from "node:test";
import {
  cardCycleSummary,
  cardStatementBreakdown,
  paymentsForStatement,
  phpMoney,
  type CardsPayment,
  type CardsStatement,
} from "./cards.ts";

const statement = {
  id: "statement-1",
  user_id: "user-1",
  card_id: "card-1",
  statement_start_date: "2026-11-01",
  statement_end_date: "2026-11-30",
  payment_due_date: "2026-12-24",
  total_due: 12500,
  minimum_due: 1000,
  interest_amount: 0,
  currency: "PHP",
  created_at: "",
} satisfies CardsStatement;

function payment(id: string, amount: number, paidAt = "2026-12-02"): CardsPayment {
  return {
    id,
    user_id: "user-1",
    card_id: "card-1",
    card_name: "Card",
    amount,
    currency: "PHP",
    paid_at: paidAt,
    notes: "",
    created_at: "",
  };
}

test("statement amount remains immutable while multiple payments reduce remaining due", () => {
  const payments = [payment("p1", 2500), payment("p2", 1200)];
  assert.deepEqual(cardStatementBreakdown(statement, payments, [statement]), {
    statementAmount: 12500,
    paymentsApplied: 3700,
    remainingDue: 8800,
  });
  assert.equal(statement.total_due, 12500);
  assert.deepEqual(cardStatementBreakdown(statement, payments.slice(1), [statement]), {
    statementAmount: 12500,
    paymentsApplied: 1200,
    remainingDue: 11300,
  });
});

test("payments are valid only for the matching card, currency, and statement due window", () => {
  const otherCard = { ...payment("other-card", 500), card_id: "card-2" };
  const beforeStatement = payment("before", 400, "2026-11-29");
  const afterDue = payment("after", 400, "2026-12-25");
  const foreign = { ...payment("foreign", 400), currency: "USD" };
  assert.equal(paymentsForStatement(statement, [
    payment("valid", 100),
    otherCard,
    beforeStatement,
    afterDue,
    foreign,
  ], [statement]).length, 1);
});

test("cycle summary combines only supplied selected statements and never becomes negative", () => {
  const second = {
    ...statement,
    id: "statement-2",
    card_id: "card-2",
    total_due: 1000,
  };
  const payments = [
    payment("p1", 14000),
    { ...payment("p2", 250), card_id: "card-2" },
  ];
  assert.deepEqual(cardCycleSummary([statement], payments), {
    statementAmount: 12500,
    paymentsApplied: 14000,
    remainingDue: 0,
  });
  assert.deepEqual(cardCycleSummary([second], payments), {
    statementAmount: 1000,
    paymentsApplied: 250,
    remainingDue: 750,
  });
});

test("PHP card money stays finite, two-decimal formatted, and free of negative zero", () => {
  assert.equal(phpMoney(12500), "₱12,500.00");
  assert.equal(phpMoney(-0.001), "₱0.00");
  assert.equal(phpMoney(Number.NaN), "₱0.00");
});
