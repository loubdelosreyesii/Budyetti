import type { Database } from "@/lib/database.types";

export type CardsStatement = Database["public"]["Tables"]["statements"]["Row"];
export type CardsPayment = Database["public"]["Tables"]["card_payments"]["Row"];

function validAmount(amount: number) {
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

export function roundCardMoney(amount: number) {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function paymentsForStatement(
  statement: CardsStatement,
  payments: CardsPayment[],
  statements: CardsStatement[] = [statement],
) {
  return payments.filter((payment) => {
    if (
      payment.card_id !== statement.card_id ||
      payment.currency !== statement.currency ||
      payment.paid_at < statement.statement_end_date ||
      payment.paid_at > statement.payment_due_date
    ) return false;

    const target = statements
      .filter((candidate) =>
        candidate.card_id === payment.card_id &&
        candidate.currency === payment.currency &&
        payment.paid_at >= candidate.statement_end_date &&
        payment.paid_at <= candidate.payment_due_date,
      )
      .sort((left, right) => left.payment_due_date.localeCompare(right.payment_due_date))[0];
    return target?.id === statement.id;
  });
}

export function cardStatementBreakdown(
  statement: CardsStatement,
  payments: CardsPayment[],
  statements: CardsStatement[] = [statement],
) {
  const statementAmount = roundCardMoney(Number(statement.total_due));
  const totalPayments = roundCardMoney(
    paymentsForStatement(statement, payments, statements)
      .reduce((total, payment) => total + validAmount(Number(payment.amount)), 0),
  );
  return {
    statementAmount,
    paymentsApplied: totalPayments,
    remainingDue: roundCardMoney(Math.max(statementAmount - totalPayments, 0)),
  };
}

export function cardCycleSummary(
  statements: CardsStatement[],
  payments: CardsPayment[],
) {
  return statements.reduce(
    (summary, statement) => {
      const breakdown = cardStatementBreakdown(statement, payments, statements);
      summary.statementAmount = roundCardMoney(summary.statementAmount + breakdown.statementAmount);
      summary.paymentsApplied = roundCardMoney(summary.paymentsApplied + breakdown.paymentsApplied);
      summary.remainingDue = roundCardMoney(summary.remainingDue + breakdown.remainingDue);
      return summary;
    },
    { statementAmount: 0, paymentsApplied: 0, remainingDue: 0 },
  );
}

export function phpMoney(amount: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(roundCardMoney(amount));
}
