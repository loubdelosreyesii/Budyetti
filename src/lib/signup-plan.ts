/** The plan a visitor configures on the landing page, carried to signup and budget setup. */

export const schedules = {
  "15-30": { label: "15th & 30th", first: "15th", second: "30th" },
  "10-25": { label: "10th & 25th", first: "10th", second: "25th" },
  "5-20": { label: "5th & 20th", first: "5th", second: "20th" },
} as const;

export const splits = {
  "50-50": { label: "50 / 50", firstShare: 50 },
  "55-45": { label: "55 / 45", firstShare: 55 },
  "45-55": { label: "45 / 55", firstShare: 45 },
} as const;

export type ScheduleKey = keyof typeof schedules;
export type SplitKey = keyof typeof splits;
export type SignupPlan = { income: number; schedule: ScheduleKey; split: SplitKey };

export const minimumIncome = 1000;
export const maximumIncome = 100_000_000;
export const pendingPlanStorageKey = "budyetti:pending-plan";

const pesoFormat = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function peso(amount: number) {
  return pesoFormat.format(Number.isFinite(amount) && Math.abs(amount) >= 0.005 ? amount : 0);
}

export function splitIncome(income: number, split: SplitKey) {
  const cents = Math.round(income * 100);
  const first = Math.round((cents * splits[split].firstShare) / 100);
  return { first: first / 100, second: (cents - first) / 100 };
}

export function parseIncome(value: unknown) {
  const income = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(income) || income < minimumIncome || income > maximumIncome) return null;
  return Math.round(income * 100) / 100;
}

/** Returns null unless all three values are valid, so a tampered link is ignored. */
export function parseSignupPlan(input: { income?: unknown; schedule?: unknown; split?: unknown }): SignupPlan | null {
  const income = parseIncome(input.income);
  const { schedule, split } = input;
  if (income === null) return null;
  if (typeof schedule !== "string" || !Object.hasOwn(schedules, schedule)) return null;
  if (typeof split !== "string" || !Object.hasOwn(splits, split)) return null;
  return { income, schedule: schedule as ScheduleKey, split: split as SplitKey };
}

export function signupHref(plan: SignupPlan) {
  const query = new URLSearchParams({ income: plan.income.toFixed(2), schedule: plan.schedule, split: plan.split });
  return `/signup?${query}`;
}

/** The two income rows that budget setup starts with. */
export function planIncomeRows(plan: SignupPlan) {
  const amounts = splitIncome(plan.income, plan.split);
  const { first, second } = schedules[plan.schedule];
  return [
    { name: `1st Cutoff pay (${first})`, amount: amounts.first.toFixed(2) },
    { name: `2nd Cutoff pay (${second})`, amount: amounts.second.toFixed(2) },
  ];
}

export function savePendingPlan(plan: SignupPlan) {
  try {
    window.localStorage.setItem(pendingPlanStorageKey, JSON.stringify(plan));
  } catch {
    // Storage can be unavailable (private mode); setup then starts empty.
  }
}

export function readPendingPlan() {
  try {
    const saved = window.localStorage.getItem(pendingPlanStorageKey);
    return saved ? parseSignupPlan(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}

export function clearPendingPlan() {
  try {
    window.localStorage.removeItem(pendingPlanStorageKey);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
