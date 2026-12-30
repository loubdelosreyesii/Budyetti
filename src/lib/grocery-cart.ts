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

export type PricedItem = { name: string; unit: string; unit_price: number; quantity: number; cart_id: string; created_at: string };
export type PricedCart = { id: string; start_date: string };
export type PriceMemory = {
  /** The name as last typed, for suggestions. */
  name: string;
  unit: string;
  unitPrice: number;
  /** Start date of the cart the price is from. */
  date: string;
  /** The price before that, when the item was bought in an earlier cart too. */
  previousPrice: number | null;
};

export function priceKey(name: string) {
  return name.trim().toLocaleLowerCase();
}

/**
 * The latest price of every item bought before, keyed by `priceKey(name)`.
 * Items in `excludeCartId` (the cart being edited) are left out, so a price is
 * compared with earlier shopping rather than itself.
 */
export function lastPrices(
  items: readonly PricedItem[],
  carts: readonly PricedCart[],
  excludeCartId = "",
): Map<string, PriceMemory> {
  const cartDates = new Map(carts.map((cart) => [cart.id, cart.start_date]));
  const points = items
    .filter((item) => item.cart_id !== excludeCartId && cartDates.has(item.cart_id) && priceKey(item.name) && Number(item.unit_price) > 0)
    .map((item) => ({ item, date: cartDates.get(item.cart_id) ?? "" }))
    .sort((left, right) => left.date.localeCompare(right.date) || left.item.created_at.localeCompare(right.item.created_at));
  const memory = new Map<string, PriceMemory>();
  for (const { item, date } of points) {
    const key = priceKey(item.name);
    const before = memory.get(key);
    const unitPrice = Number(item.unit_price);
    memory.set(key, {
      name: item.name.trim(),
      unit: item.unit,
      unitPrice,
      date,
      previousPrice: before ? (before.date === date ? before.previousPrice : before.unitPrice) : null,
    });
  }
  return memory;
}

/** Item names to suggest, most recently bought first. */
export function suggestedItemNames(memory: ReadonlyMap<string, PriceMemory>, limit = 200) {
  return [...memory.values()]
    .sort((left, right) => right.date.localeCompare(left.date) || left.name.localeCompare(right.name))
    .slice(0, limit)
    .map((row) => row.name);
}

export function priceChange(current: number, last: number) {
  const change = Math.round((current - last) * 100) / 100;
  return {
    change,
    percent: last > 0 ? Math.round(change / last * 1000) / 10 : null,
    direction: change > 0 ? "up" as const : change < 0 ? "down" as const : "same" as const,
  };
}

/** What a list of items would cost at the latest known prices. */
export function estimateAtLastPrices(
  items: readonly Pick<PricedItem, "name" | "quantity" | "unit_price">[],
  memory: ReadonlyMap<string, PriceMemory>,
) {
  const total = items.reduce((sum, item) => {
    const price = memory.get(priceKey(item.name))?.unitPrice ?? Number(item.unit_price);
    return sum + Number(item.quantity) * (Number.isFinite(price) ? price : 0);
  }, 0);
  return Math.round(total * 100) / 100;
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
