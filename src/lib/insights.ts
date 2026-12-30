// Monthly recap, Overview insights, and the budget health score. Pure functions over
// the month totals `calculateBudgetActuals` already produces, kept free of React so
// they can be tested with `node --test`.
import type { BudgetStatus } from "@/lib/budget";

export type CategoryActual = {
  category_id: string;
  category_name: string;
  amount: number;
  actual: number;
  status: BudgetStatus;
};

/** The parts of `calculateBudgetActuals(...)` these functions read. */
export type MonthActuals = {
  plan?: unknown;
  income: number;
  allocated: number;
  spent: number;
  categories: CategoryActual[];
};

export type CategoryChange = {
  categoryId: string;
  name: string;
  previous: number;
  current: number;
  change: number;
  /** Percent change from last month; null when last month was zero. */
  percent: number | null;
};

export type MonthRecap = {
  income: number;
  planned: number;
  spent: number;
  /** Income minus spending: positive is kept, negative is overspent. */
  leftover: number;
  topCategories: { categoryId: string; name: string; actual: number; amount: number }[];
  biggestIncrease: CategoryChange | null;
  biggestDecrease: CategoryChange | null;
  overBudget: { categoryId: string; name: string; overBy: number }[];
  debtPaid: number;
};

export type InsightTone = "good" | "warn" | "bad";
export type Insight = { key: string; tone: InsightTone; text: string };

export type HealthPartKey = "on-track" | "pace" | "planned" | "debt" | "habit";
export type HealthPart = { key: HealthPartKey; label: string; points: number; max: number };
export type HealthGrade = "Great" | "Good" | "Needs attention" | "At risk";
export type HealthScore = {
  score: number;
  grade: HealthGrade;
  parts: HealthPart[];
  tips: string[];
};

function round(amount: number) {
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function num(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function dayNumber(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Share of the period that has passed, 0–1, counting today as a full day. */
export function periodElapsed(today: string, periodStart: string, periodEnd: string) {
  const total = dayNumber(periodEnd) - dayNumber(periodStart) + 1;
  if (!(total > 0)) return 1;
  return clamp((dayNumber(today) - dayNumber(periodStart) + 1) / total, 0, 1);
}

/** Days left in the period after today. */
export function daysLeft(today: string, periodEnd: string) {
  return Math.max(0, dayNumber(periodEnd) - dayNumber(today));
}

/** Money that went to debt in the month: paid loan installments and card payments. */
export function debtPaidInMonth({
  month,
  currency,
  loanInstallments,
  cardPayments,
}: {
  month: string;
  currency: string;
  loanInstallments: readonly { status: string; paid_date: string | null; due_date: string; payment_amount: number }[];
  cardPayments: readonly { paid_at: string; amount: number; currency: string }[];
}) {
  const loans = loanInstallments
    .filter((row) => row.status === "PAID" && (row.paid_date ?? row.due_date).slice(0, 7) === month)
    .reduce((total, row) => total + num(row.payment_amount), 0);
  const cards = cardPayments
    .filter((row) => row.currency === currency && row.paid_at.slice(0, 7) === month)
    .reduce((total, row) => total + num(row.amount), 0);
  return round(loans + cards);
}

function categoryChanges(current: MonthActuals, previous: MonthActuals | null): CategoryChange[] {
  if (!previous) return [];
  const before = new Map(previous.categories.map((row) => [row.category_id, num(row.actual)]));
  return current.categories.flatMap((row) => {
    if (!before.has(row.category_id)) return [];
    const last = before.get(row.category_id) ?? 0;
    const now = num(row.actual);
    const change = round(now - last);
    if (change === 0) return [];
    return [{
      categoryId: row.category_id,
      name: row.category_name,
      previous: last,
      current: now,
      change,
      percent: last > 0 ? round(change / last * 100) : null,
    }];
  });
}

export function monthRecap({
  current,
  previous,
  debtPaid = 0,
}: {
  current: MonthActuals;
  previous: MonthActuals | null;
  debtPaid?: number;
}): MonthRecap {
  const changes = categoryChanges(current, previous);
  const increases = changes.filter((row) => row.change > 0).sort((left, right) => right.change - left.change);
  const decreases = changes.filter((row) => row.change < 0).sort((left, right) => left.change - right.change);
  return {
    income: round(num(current.income)),
    planned: round(num(current.allocated)),
    spent: round(num(current.spent)),
    leftover: round(num(current.income) - num(current.spent)),
    topCategories: current.categories
      .filter((row) => num(row.actual) > 0)
      .sort((left, right) => num(right.actual) - num(left.actual))
      .slice(0, 3)
      .map((row) => ({ categoryId: row.category_id, name: row.category_name, actual: num(row.actual), amount: num(row.amount) })),
    biggestIncrease: increases[0] ?? null,
    biggestDecrease: decreases[0] ?? null,
    overBudget: current.categories
      .filter((row) => num(row.amount) > 0 && num(row.actual) > num(row.amount))
      .map((row) => ({ categoryId: row.category_id, name: row.category_name, overBy: round(num(row.actual) - num(row.amount)) }))
      .sort((left, right) => right.overBy - left.overBy),
    debtPaid: round(debtPaid),
  };
}

/** A category is ahead of pace when its share used is this many points past the share of time gone. */
export const PACE_WARNING_POINTS = 15;

/**
 * Up to `limit` short insights for Overview, most urgent first: categories over budget,
 * categories spending ahead of the calendar, the biggest change from last month, and
 * what is on track to be kept.
 */
export function insightMessages({
  current,
  previous,
  previousLabel,
  today,
  periodStart,
  periodEnd,
  format,
  limit = 3,
}: {
  current: MonthActuals;
  previous: MonthActuals | null;
  /** Name of last month for "than November", e.g. "November". */
  previousLabel: string;
  today: string;
  periodStart: string;
  periodEnd: string;
  format: (amount: number) => string;
  limit?: number;
}): Insight[] {
  if (!current.plan) return [];
  const insights: (Insight & { rank: number })[] = [];
  const elapsed = periodElapsed(today, periodStart, periodEnd);
  const left = daysLeft(today, periodEnd);
  const leftLabel = `${left} ${left === 1 ? "day" : "days"} left`;

  for (const row of current.categories) {
    const amount = num(row.amount);
    const actual = num(row.actual);
    if (amount <= 0) continue;
    if (actual > amount) {
      insights.push({ key: `over-${row.category_id}`, tone: "bad", rank: 100 + (actual - amount) / amount, text: `${row.category_name} is ${format(actual - amount)} over budget.` });
      continue;
    }
    const used = actual / amount * 100;
    if (left > 0 && used >= elapsed * 100 + PACE_WARNING_POINTS && used >= 50) {
      insights.push({ key: `pace-${row.category_id}`, tone: "warn", rank: 50 + used / 100, text: `${row.category_name}: ${Math.round(used)}% used with ${leftLabel}.` });
    }
  }

  const changes = categoryChanges(current, previous).filter((row) => row.percent !== null && Math.abs(row.percent) >= 10);
  const biggest = changes.sort((left, right) => Math.abs(right.change) - Math.abs(left.change))[0];
  if (biggest && previousLabel) {
    const lower = biggest.change < 0;
    insights.push({
      key: `change-${biggest.categoryId}`,
      tone: lower ? "good" : "warn",
      rank: lower ? 20 : 30,
      text: `${biggest.name} is ${Math.round(Math.abs(biggest.percent ?? 0))}% ${lower ? "lower" : "higher"} than ${previousLabel}.`,
    });
  }

  const income = num(current.income);
  const spent = num(current.spent);
  if (income > 0) {
    const projected = elapsed > 0 ? spent / elapsed : spent;
    const kept = round(income - Math.max(spent, projected));
    if (kept > 0) {
      insights.push({ key: "keep", tone: "good", rank: 10, text: `On track to keep ${format(kept)} this month.` });
    } else if (spent < income) {
      insights.push({ key: "pace-total", tone: "warn", rank: 40, text: `At this pace you'll spend all of this month's income. ${format(round(income - spent))} is left.` });
    }
  }

  return insights
    .sort((left, right) => right.rank - left.rank)
    .slice(0, limit)
    .map(({ key, tone, text }) => ({ key, tone, text }));
}

const tipsByPart: Record<HealthPartKey, string> = {
  "on-track": "Bring over-budget categories back in line, or move money to them from categories with room.",
  pace: "Spending is ahead of the calendar. Slow down until the next payday.",
  planned: "Allocate your unallocated income to a category, and don't plan more than you earn.",
  debt: "Debt payments take a large share of income. Try the Snowball planner to clear them faster.",
  habit: "Log expenses at least weekly to keep your budget accurate.",
};

export function healthGrade(score: number): HealthGrade {
  if (score >= 80) return "Great";
  if (score >= 60) return "Good";
  if (score >= 40) return "Needs attention";
  return "At risk";
}

/**
 * A 0–100 score of how the month is going:
 * spending on track (35), pace (20), planning (15), debt load (20), logging habit (10).
 */
export function healthScore({
  current,
  today,
  periodStart,
  periodEnd,
  monthlyDebtPayments,
  lastExpenseDate,
}: {
  current: MonthActuals;
  today: string;
  periodStart: string;
  periodEnd: string;
  /** Monthly loan amortization plus card minimums due. */
  monthlyDebtPayments: number;
  /** Date of the latest logged expense, YYYY-MM-DD, or empty. */
  lastExpenseDate: string;
}): HealthScore | null {
  if (!current.plan) return null;
  const income = num(current.income);
  const allocated = num(current.allocated);
  const spent = num(current.spent);

  // Spending on track: share of the budget, by amount, in categories not over.
  const budgeted = current.categories.filter((row) => num(row.amount) > 0);
  const budgetTotal = budgeted.reduce((total, row) => total + num(row.amount), 0);
  const onTrackTotal = budgeted
    .filter((row) => num(row.actual) <= num(row.amount))
    .reduce((total, row) => total + num(row.amount), 0);
  const onTrack = budgetTotal > 0 ? 35 * onTrackTotal / budgetTotal : 0;

  // Pace: full points while spending is at or under the share of time gone; zero at 40 points ahead.
  const elapsed = periodElapsed(today, periodStart, periodEnd);
  const usedShare = allocated > 0 ? spent / allocated : spent > 0 ? 1 : 0;
  const ahead = usedShare - elapsed;
  const pace = allocated > 0 ? 20 * clamp(1 - ahead / 0.4, 0, 1) : 0;

  // Planning: nothing over-allocated is 12; a near-fully planned income earns the last 3.
  let planned = 0;
  if (income > 0) {
    if (allocated <= income) {
      planned = 12;
      if ((income - allocated) / income < 0.1) planned += 3;
    } else {
      planned = 12 * clamp(1 - (allocated - income) / income / 0.2, 0, 1);
    }
  }

  // Debt load: full at 20% of income or less, none at 50% or more.
  const ratio = income > 0 ? Math.max(0, num(monthlyDebtPayments)) / income : num(monthlyDebtPayments) > 0 ? 1 : 0;
  const debt = 20 * clamp((0.5 - ratio) / 0.3, 0, 1);

  // Logging habit: an expense in the last 7 days.
  const sinceLast = lastExpenseDate ? dayNumber(today) - dayNumber(lastExpenseDate) : Infinity;
  const habit = sinceLast <= 7 ? 10 : sinceLast <= 14 ? 5 : 0;

  const parts: HealthPart[] = [
    { key: "on-track", label: "Spending on track", points: Math.round(onTrack), max: 35 },
    { key: "pace", label: "Spending pace", points: Math.round(pace), max: 20 },
    { key: "planned", label: "Income planned", points: Math.round(planned), max: 15 },
    { key: "debt", label: "Debt load", points: Math.round(debt), max: 20 },
    { key: "habit", label: "Logging habit", points: Math.round(habit), max: 10 },
  ];
  const score = clamp(parts.reduce((total, part) => total + part.points, 0), 0, 100);
  const tips = parts
    .filter((part) => part.points < part.max * 0.75)
    .sort((left, right) => left.points / left.max - right.points / right.max)
    .slice(0, 2)
    .map((part) => tipsByPart[part.key]);
  return { score, grade: healthGrade(score), parts, tips };
}
