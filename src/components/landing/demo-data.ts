import { splitIncome, type SplitKey } from "@/lib/signup-plan";

export type Horizon = "all" | "c1" | "c2";
export const horizons: Horizon[] = ["all", "c1", "c2"];
export const horizonLabels: Record<Horizon, string> = { all: "All Month", c1: "1st Cutoff", c2: "2nd Cutoff" };

export const defaultIncome = 90817.79;

export type DemoCategory = {
  id: "cards" | "car" | "utilities" | "living";
  name: string;
  color: string;
  mode: string;
  tags: string[];
  c1: number;
  c2: number;
  spent1: number;
  spent2: number;
  items: [string, number][];
};

export const categories: DemoCategory[] = [
  { id: "cards", name: "Credit Cards", color: "#2563eb", mode: "From items", tags: ["From subcategories", "Auto-tracked"], c1: 27500, c2: 0, spent1: 0, spent2: 0, items: [["Metrobank Platinum", 16200], ["BPI Rewards Card", 11300]] },
  { id: "car", name: "MG ZS Car Loan", color: "#d97706", mode: "2nd Cutoff", tags: ["Fixed schedule", "Auto-tracked"], c1: 0, c2: 18500, spent1: 0, spent2: 0, items: [["Monthly amortization", 18500]] },
  { id: "utilities", name: "Utilities", color: "#1f8a66", mode: "From items", tags: ["From subcategories", "Auto-tracked"], c1: 4375.58, c2: 5833, spent1: 1899, spent2: 0, items: [["Fiber internet", 1899], ["Water & condo dues", 3776.58], ["Electricity", 4533]] },
  { id: "living", name: "Living & Essentials", color: "#9333ea", mode: "Payday rule", tags: ["From subcategories"], c1: 8000, c2: 17500, spent1: 3270, spent2: 0, items: [["Groceries & pantry", 14000], ["Fuel & transport", 6500], ["Household", 5000]] },
];

export type Summary = { horizon: Horizon; label: string; income: number; allocated: number; spent: number; remaining: number; rate: number };

export function categoryAllocated(category: DemoCategory, horizon: Horizon) {
  return horizon === "all" ? category.c1 + category.c2 : category[horizon];
}

export function categorySpent(category: DemoCategory, horizon: Horizon) {
  return horizon === "all" ? category.spent1 + category.spent2 : horizon === "c1" ? category.spent1 : category.spent2;
}

export function summarize(income: number, split: SplitKey): Record<Horizon, Summary> {
  const { first, second } = splitIncome(income, split);
  const build = (horizon: Horizon, amount: number): Summary => {
    const allocated = categories.reduce((total, category) => total + categoryAllocated(category, horizon), 0);
    return {
      horizon,
      label: horizonLabels[horizon],
      income: amount,
      allocated,
      spent: categories.reduce((total, category) => total + categorySpent(category, horizon), 0),
      remaining: amount - allocated,
      rate: amount > 0 ? (allocated / amount) * 100 : 0,
    };
  };
  return { all: build("all", income), c1: build("c1", first), c2: build("c2", second) };
}
