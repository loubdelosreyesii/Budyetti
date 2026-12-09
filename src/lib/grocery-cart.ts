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
