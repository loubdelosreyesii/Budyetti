import assert from "node:assert/strict";
import test from "node:test";
import { normalizeGroceryRows, parseGroceryCsv } from "./grocery-import.ts";

test("parses quoted CSV fields, embedded commas, BOMs, and Windows newlines", () => {
  const rows = parseGroceryCsv('\uFEFFItem Name,Qty,Price,Unit\r\n"Eggs, large",2,"₱150.00",pack\r\n');

  assert.deepEqual(rows, [
    ["Item Name", "Qty", "Price", "Unit"],
    ["Eggs, large", "2", "₱150.00", "pack"],
  ]);
});

test("flags invalid rows and reports duplicates by item name and unit", () => {
  const rows = normalizeGroceryRows([
    ["Item", "Quantity", "Price", "Unit"],
    ["Rice", "2", "₱320", "kg"],
    ["Rice", "-1", "320", "kg"],
    ["", "1", "-5", "pc"],
    ["Rice", "1", "320", "pc"],
  ], [{ id: "rice-kg", name: "rice", unit: "KG" }]);

  assert.equal(rows[0].duplicateItemId, "rice-kg");
  assert.equal(rows[0].quantity, 2);
  assert.equal(rows[0].unit_price, 320);
  assert.deepEqual(rows[1].warnings, ["Quantity cannot be negative."]);
  assert.deepEqual(rows[2].warnings, ["Item name is required.", "Price cannot be negative."]);
  assert.equal(rows[3].duplicateItemId, null);
});

test("rejects CSV files without the required column headers", () => {
  assert.throws(
    () => normalizeGroceryRows([["Product", "Amount"]], []),
    /Include column headers for Item, Quantity, and Price/,
  );
});

test("rejects an unclosed quoted CSV field", () => {
  assert.throws(() => parseGroceryCsv('Item,Qty,Price\n"Rice,1,320'), /unclosed quoted field/);
});
