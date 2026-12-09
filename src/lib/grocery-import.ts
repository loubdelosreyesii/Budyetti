export type GroceryImportStrategy = "add" | "update" | "merge" | "skip";

export type GroceryImportRow = {
  id: string;
  name: string;
  quantity: number | null;
  unit: string;
  unit_price: number | null;
  warnings: string[];
  duplicateItemId: string | null;
  duplicateStrategy: Exclude<GroceryImportStrategy, "add">;
};

function isBlankRow(row: string[]) {
  return row.every((cell) => !cell.trim());
}

export function parseGroceryCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      row.push(cell);
      if (!isBlankRow(row)) rows.push(row);
      row = [];
      cell = "";
      if (character === "\r" && input[index + 1] === "\n") index += 1;
    } else {
      cell += character;
    }
  }

  if (quoted) throw new Error("The CSV file contains an unclosed quoted field.");
  row.push(cell);
  if (!isBlankRow(row)) rows.push(row);
  return rows;
}

function headerKey(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseNumber(value: string, allowCurrency: boolean) {
  const normalized = value.trim().replace(/,/g, "");
  const cleaned = allowCurrency
    ? normalized.replace(/(?:PHP|₱)/gi, "").trim()
    : normalized;
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeGroceryRows(
  rows: string[][],
  existingItems: { id: string; name: string; unit: string }[],
): GroceryImportRow[] {
  if (!rows.length) throw new Error("The file does not contain any grocery rows.");
  const headers = rows[0].map(headerKey);
  const itemIndex = headers.findIndex((header) => ["item", "itemname", "name", "groceryitem"].includes(header));
  const quantityIndex = headers.findIndex((header) => ["qty", "quantity"].includes(header));
  const priceIndex = headers.findIndex((header) => ["price", "unitprice", "unitcost"].includes(header));
  const unitIndex = headers.findIndex((header) => header === "unit");

  if (itemIndex < 0 || quantityIndex < 0 || priceIndex < 0) {
    throw new Error("Include column headers for Item, Quantity, and Price in the first row.");
  }

  return rows.slice(1).filter((row) => !isBlankRow(row)).map((row, index) => {
    const name = (row[itemIndex] ?? "").trim();
    const unit = (unitIndex < 0 ? "pc" : row[unitIndex] ?? "pc").trim() || "pc";
    const quantity = parseNumber(row[quantityIndex] ?? "", false);
    const unitPrice = parseNumber(row[priceIndex] ?? "", true);
    const warnings: string[] = [];

    if (!name) warnings.push("Item name is required.");
    else if (name.length > 100) warnings.push("Item name cannot exceed 100 characters.");
    if (quantity === null) warnings.push("Quantity must be a number.");
    else if (quantity < 0) warnings.push("Quantity cannot be negative.");
    else if (quantity === 0) warnings.push("Quantity must be greater than zero.");
    if (unitPrice === null) warnings.push("Price must be a number.");
    else if (unitPrice < 0) warnings.push("Price cannot be negative.");
    if (unit.length > 20) warnings.push("Unit cannot exceed 20 characters.");

    const duplicate = name && !warnings.some((warning) => warning.includes("Item name"))
      ? existingItems.find((item) =>
          item.name.trim().toLowerCase() === name.toLowerCase() &&
          item.unit.trim().toLowerCase() === unit.toLowerCase(),
        )
      : undefined;

    return {
      id: `row-${index + 2}`,
      name,
      quantity,
      unit,
      unit_price: unitPrice,
      warnings,
      duplicateItemId: duplicate?.id ?? null,
      duplicateStrategy: "skip",
    };
  });
}
