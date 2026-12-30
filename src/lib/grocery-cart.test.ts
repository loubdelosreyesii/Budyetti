import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateAtLastPrices,
  groceryItemCategory,
  lastPrices,
  priceChange,
  selectCurrentGroceryCart,
  suggestedItemNames,
} from "./grocery-cart.ts";

const carts = [
  {
    id: "before",
    start_date: "2026-11-20",
    end_date: "2026-12-05",
    status: "in_progress",
    created_at: "2026-11-20T00:00:00Z",
  },
  {
    id: "completed",
    start_date: "2026-12-01",
    end_date: "2026-12-15",
    status: "completed",
    created_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "current",
    start_date: "2026-12-06",
    end_date: "2026-12-19",
    status: "in_progress",
    created_at: "2026-12-06T00:00:00Z",
  },
];

test("selects an in-progress cart whose date range includes today, including boundaries", () => {
  assert.equal(selectCurrentGroceryCart(carts, "2026-12-06")?.id, "current");
  assert.equal(selectCurrentGroceryCart(carts, "2026-12-19")?.id, "current");
});

test("prefers an in-progress cart over a completed cart covering the same date", () => {
  assert.equal(selectCurrentGroceryCart(carts, "2026-12-10")?.id, "current");
});

test("uses a completed cart for the current period only when no in-progress cart matches", () => {
  assert.equal(selectCurrentGroceryCart(carts.slice(0, 2), "2026-12-10")?.id, "completed");
  assert.equal(selectCurrentGroceryCart(carts, "2026-12-20"), undefined);
});

test("grocery categories classify common item names for compact filters", () => {
  assert.equal(groceryItemCategory("Bananas"), "Produce");
  assert.equal(groceryItemCategory("Fresh milk"), "Dairy & Eggs");
  assert.equal(groceryItemCategory("Chicken breast"), "Meat & Poultry");
  assert.equal(groceryItemCategory("Brown rice"), "Pantry & Dry Goods");
});

const priceCarts = [
  { id: "oct", start_date: "2026-10-01" },
  { id: "nov", start_date: "2026-11-01" },
  { id: "dec", start_date: "2026-12-01" },
];
function priced(cart_id: string, name: string, unit_price: number, quantity = 1, unit = "kg") {
  return { cart_id, name, unit_price, quantity, unit, created_at: `${cart_id}-${name}` };
}
const pricedItems = [
  priced("oct", "Bananas", 80),
  priced("nov", "bananas ", 85, 2),
  priced("dec", "Bananas", 97),
  priced("nov", "Rice", 55, 5, "pack"),
  priced("oct", "Free sample", 0),
];

test("lastPrices keeps each item's latest price and the one before, case-insensitively", () => {
  const memory = lastPrices(pricedItems, priceCarts);
  assert.deepEqual(memory.get("bananas"), { name: "Bananas", unit: "kg", unitPrice: 97, date: "2026-12-01", previousPrice: 85 });
  assert.deepEqual(memory.get("rice"), { name: "Rice", unit: "pack", unitPrice: 55, date: "2026-11-01", previousPrice: null });
  assert.equal(memory.has("free sample"), false);
});

test("lastPrices leaves out the cart being edited", () => {
  const memory = lastPrices(pricedItems, priceCarts, "dec");
  assert.equal(memory.get("bananas")?.unitPrice, 85);
  assert.equal(memory.get("bananas")?.previousPrice, 80);
});

test("suggestedItemNames lists the most recently bought first", () => {
  assert.deepEqual(suggestedItemNames(lastPrices(pricedItems, priceCarts)), ["Bananas", "Rice"]);
});

test("priceChange gives the direction, amount and percent", () => {
  assert.deepEqual(priceChange(97, 85), { change: 12, percent: 14.1, direction: "up" });
  assert.deepEqual(priceChange(80, 85), { change: -5, percent: -5.9, direction: "down" });
  assert.deepEqual(priceChange(85, 85), { change: 0, percent: 0, direction: "same" });
  assert.equal(priceChange(10, 0).percent, null);
});

test("estimateAtLastPrices uses the latest known price, or the item's own", () => {
  const memory = lastPrices(pricedItems, priceCarts);
  assert.equal(estimateAtLastPrices([{ name: "BANANAS", quantity: 2, unit_price: 80 }, { name: "Eggs", quantity: 1, unit_price: 120 }], memory), 314);
});