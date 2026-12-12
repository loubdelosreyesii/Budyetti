import assert from "node:assert/strict";
import test from "node:test";
import { groceryItemCategory, selectCurrentGroceryCart } from "./grocery-cart.ts";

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
