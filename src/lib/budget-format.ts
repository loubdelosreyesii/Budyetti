import { roundMoney } from "@/lib/budget";

// Ordered so neighbouring slices stay distinguishable with colour-vision deficiencies.
export const chartColors = ["#1f8a66", "#d97706", "#2563eb", "#db2777", "#65a30d", "#9333ea", "#0891b2"];

export function money(amount: number, currency: string) {
  const safeAmount = Number.isFinite(amount) ? roundMoney(Object.is(amount, -0) ? 0 : amount) : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `${currency} ${safeAmount.toFixed(2)}`;
  }
}

export function monthName(month: string) {
  if (!month) return "Selected month";
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T00:00:00`));
}

export function gradient(values: { value: number; color: string }[]) {
  const total = values.reduce((sum, item) => sum + item.value, 0);
  if (!total) return "conic-gradient(var(--chart-empty) 0% 100%)";
  let position = 0;
  return `conic-gradient(${values.filter((item) => item.value > 0).map((item) => {
    const start = position;
    position += item.value / total * 100;
    return `${item.color} ${start}% ${position}%`;
  }).join(", ")})`;
}
