export type DatedGroceryCart = {
  start_date: string;
  end_date: string;
  status: string;
  created_at: string;
};

export function selectCurrentGroceryCart<T extends DatedGroceryCart>(
  carts: readonly T[],
  currentDate: string,
): T | undefined {
  return carts
    .filter((cart) => cart.start_date <= currentDate && currentDate <= cart.end_date)
    .sort((left, right) => {
      const activeFirst =
        Number(right.status === "in_progress") - Number(left.status === "in_progress");
      return activeFirst ||
        right.start_date.localeCompare(left.start_date) ||
        right.created_at.localeCompare(left.created_at);
    })[0];
}

export type GroceryItemCategory =
  | "Produce"
  | "Dairy & Eggs"
  | "Meat & Poultry"
  | "Pantry & Dry Goods";

export function groceryItemCategory(name: string): GroceryItemCategory {
  const normalized = name.trim().toLocaleLowerCase();
  if (/(milk|cheese|egg|yogurt|butter|cream)/.test(normalized)) return "Dairy & Eggs";
  if (/(chicken|beef|pork|fish|meat|turkey|seafood|sausage)/.test(normalized)) return "Meat & Poultry";
  if (/(rice|bread|flour|sugar|salt|oil|pasta|noodle|cereal|can|sauce|coffee|tea|snack)/.test(normalized)) {
    return "Pantry & Dry Goods";
  }
  return "Produce";
}
