// Debt payoff planning: turns loans and credit card statements into debts, then
// simulates paying them off month by month with the Snowball (smallest balance
// first) or Avalanche (highest interest first) strategy. Kept free of React so it
// can be tested with `node --test`.
import type { Database } from "@/lib/database.types";
import { cardStatementBreakdown, type CardsPayment, type CardsStatement } from "./cards.ts";
import { loanSummary, type Loan, type LoanInstallment } from "./loans.ts";

type CreditCard = Database["public"]["Tables"]["credit_cards"]["Row"];

export type DebtKind = "loan" | "card";
export type PayoffStrategy = "snowball" | "avalanche" | "minimum";

export type Debt = {
  id: string;
  name: string;
  kind: DebtKind;
  balance: number;
  /** Yearly interest rate in percent, e.g. 24 for 24% a year. */
  annualRate: number;
  minimumPayment: number;
  /** A card without an APR is planned at 0% and flagged so the user can add it. */
  rateMissing?: boolean;
};

export type DebtPayoffResult = {
  strategy: PayoffStrategy;
  months: number;
  /** Month the last debt is paid off, as YYYY-MM; empty when there is no debt. */
  debtFreeMonth: string;
  totalInterest: number;
  totalPaid: number;
  /** Payoff month (YYYY-MM) of each debt; missing when it is not paid off within the cap. */
  payoffMonths: Record<string, string>;
  /** Debt ids in the order they are paid off. */
  order: string[];
  /** True when some debt is still owed after MAX_PAYOFF_MONTHS. */
  capped: boolean;
};

export const MAX_PAYOFF_MONTHS = 600;

function roundMoney(amount: number) {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function positive(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** Adds whole months to a YYYY-MM month. */
export function addMonths(month: string, count: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const index = year * 12 + (monthNumber - 1) + count;
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
}

function monthlyInterest(balance: number, annualRate: number) {
  return roundMoney(balance * annualRate / 12 / 100);
}

/** The debts to plan: active loans with a balance, and card statements still owed in `currency`. */
export function debtsFromData({
  loans,
  installments,
  cards,
  statements,
  cardPayments,
  currency,
  today,
}: {
  loans: Loan[];
  installments: LoanInstallment[];
  cards: CreditCard[];
  statements: CardsStatement[];
  cardPayments: CardsPayment[];
  currency: string;
  today: string;
}): { debts: Debt[]; otherCurrencyCards: string[] } {
  const debts: Debt[] = [];
  for (const loan of loans) {
    if (loan.status !== "ACTIVE") continue;
    const balance = roundMoney(loanSummary(loan, installments, today).remaining);
    if (balance <= 0) continue;
    debts.push({
      id: `loan:${loan.id}`,
      name: loan.name,
      kind: "loan",
      balance,
      annualRate: positive(loan.interest_rate_pa),
      minimumPayment: roundMoney(positive(loan.monthly_amortization)),
    });
  }

  const otherCurrencyCards: string[] = [];
  for (const card of cards) {
    if (card.deleted_at) continue;
    const cardStatements = statements.filter((statement) => statement.card_id === card.id);
    const latest = [...cardStatements].sort((a, b) => b.statement_end_date.localeCompare(a.statement_end_date))[0];
    if (!latest) continue;
    const balance = cardStatementBreakdown(latest, cardPayments, cardStatements).remainingDue;
    if (balance <= 0) continue;
    if (card.currency !== currency || latest.currency !== currency) {
      otherCurrencyCards.push(card.name);
      continue;
    }
    const rateMissing = card.apr === null || card.apr === undefined;
    const annualRate = rateMissing ? 0 : positive(card.apr);
    // Never plan a minimum that only covers interest: the card would never be paid off.
    const floor = roundMoney(monthlyInterest(balance, annualRate) + balance * 0.01);
    debts.push({
      id: `card:${card.id}`,
      name: card.name,
      kind: "card",
      balance,
      annualRate,
      minimumPayment: Math.min(balance, Math.max(roundMoney(positive(latest.minimum_due)), floor)),
      ...(rateMissing ? { rateMissing: true } : {}),
    });
  }
  return { debts, otherCurrencyCards };
}

/** Debt ids in the order a strategy sends extra money to them. */
function targetOrder(debts: Debt[], strategy: PayoffStrategy) {
  const sorted = [...debts];
  if (strategy === "avalanche") {
    sorted.sort((a, b) => b.annualRate - a.annualRate || a.balance - b.balance || a.name.localeCompare(b.name));
  } else {
    sorted.sort((a, b) => a.balance - b.balance || b.annualRate - a.annualRate || a.name.localeCompare(b.name));
  }
  return sorted.map((debt) => debt.id);
}

/**
 * Simulates paying every debt from `startMonth` on. Each month interest accrues,
 * each debt gets its minimum, and the pool (the extra amount plus the minimums of
 * debts already paid off) goes to the strategy's next target. "minimum" is the
 * baseline: no extra and no rollover.
 */
export function simulatePayoff(
  debts: Debt[],
  { strategy, extra = 0, startMonth }: { strategy: PayoffStrategy; extra?: number; startMonth: string },
): DebtPayoffResult {
  const balances = new Map(debts.map((debt) => [debt.id, roundMoney(debt.balance)]));
  const priority = targetOrder(debts, strategy);
  const rollover = strategy !== "minimum";
  const monthlyExtra = rollover ? roundMoney(positive(extra)) : 0;
  const payoffMonths: Record<string, string> = {};
  const order: string[] = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let months = 0;

  const owed = () => [...balances.values()].some((balance) => balance > 0);
  while (owed() && months < MAX_PAYOFF_MONTHS) {
    const month = addMonths(startMonth, months);
    months += 1;
    let pool = monthlyExtra;
    for (const debt of debts) {
      const balance = balances.get(debt.id) ?? 0;
      if (balance <= 0) {
        // A paid-off debt's minimum keeps working on the next target.
        if (rollover) pool += debt.minimumPayment;
        continue;
      }
      const interest = monthlyInterest(balance, debt.annualRate);
      totalInterest += interest;
      const due = roundMoney(balance + interest);
      const payment = Math.min(due, debt.minimumPayment);
      totalPaid += payment;
      balances.set(debt.id, roundMoney(due - payment));
      // Whatever the minimum did not need this month also rolls on.
      if (rollover) pool += roundMoney(debt.minimumPayment - payment);
    }
    for (const id of priority) {
      if (pool <= 0) break;
      const balance = balances.get(id) ?? 0;
      if (balance <= 0) continue;
      const payment = Math.min(balance, roundMoney(pool));
      pool = roundMoney(pool - payment);
      totalPaid += payment;
      balances.set(id, roundMoney(balance - payment));
    }
    for (const debt of debts) {
      if (!payoffMonths[debt.id] && (balances.get(debt.id) ?? 0) <= 0) {
        payoffMonths[debt.id] = month;
        order.push(debt.id);
      }
    }
  }

  const capped = owed();
  return {
    strategy,
    months: capped ? MAX_PAYOFF_MONTHS : months,
    debtFreeMonth: capped || months === 0 ? "" : addMonths(startMonth, months - 1),
    totalInterest: roundMoney(totalInterest),
    totalPaid: roundMoney(totalPaid),
    payoffMonths,
    order,
    capped,
  };
}

export type PayoffComparison = DebtPayoffResult & { interestSaved: number; monthsSaved: number };

/** Minimum-only baseline, plus Snowball and Avalanche with the extra amount and what each saves. */
export function comparePayoff(debts: Debt[], extra: number, startMonth: string) {
  const minimum = simulatePayoff(debts, { strategy: "minimum", startMonth });
  const withSavings = (result: DebtPayoffResult): PayoffComparison => ({
    ...result,
    interestSaved: roundMoney(Math.max(0, minimum.totalInterest - result.totalInterest)),
    monthsSaved: Math.max(0, minimum.months - result.months),
  });
  return {
    minimum,
    snowball: withSavings(simulatePayoff(debts, { strategy: "snowball", extra, startMonth })),
    avalanche: withSavings(simulatePayoff(debts, { strategy: "avalanche", extra, startMonth })),
  };
}
