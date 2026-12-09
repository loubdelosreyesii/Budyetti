import { strFromU8, unzipSync } from "fflate";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_XML_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_XML_BYTES = 5 * 1024 * 1024;
const RELATIONSHIP_NAMESPACE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function isSpreadsheetXml(path: string) {
  return path === "xl/workbook.xml" ||
    path === "xl/_rels/workbook.xml.rels" ||
    path === "xl/sharedStrings.xml" ||
    /^xl\/worksheets\/sheet\d+\.xml$/.test(path);
}

function normalizedTarget(target: string) {
  const path = target.startsWith("/")
    ? target.slice(1)
    : target.startsWith("xl/")
      ? target
      : `xl/${target}`;
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return segments.join("/");
}

function parseXml(source: string, label: string) {
  const document = new DOMParser().parseFromString(source, "application/xml");
  if (document.querySelector("parsererror")) {
    throw new Error(`The Excel workbook contains invalid ${label} XML.`);
  }
  return document;
}

function columnIndex(reference: string) {
  const letters = reference.match(/^[A-Z]+/i)?.[0].toUpperCase();
  if (!letters) throw new Error("The Excel workbook contains an invalid cell reference.");
  let index = 0;
  for (const character of letters) {
    index = index * 26 + character.charCodeAt(0) - 64;
  }
  return index - 1;
}

function cellValue(cell: Element, sharedStrings: string[]) {
  const type = cell.getAttribute("t");
  if (type === "inlineStr") {
    const inline = cell.getElementsByTagNameNS("*", "is").item(0);
    return inline
      ? Array.from(inline.getElementsByTagNameNS("*", "t"))
          .map((text) => text.textContent ?? "")
          .join("")
      : "";
  }
  const value = cell.getElementsByTagNameNS("*", "v").item(0)?.textContent ?? "";
  if (type === "s") return sharedStrings[Number(value)] ?? "";
  return value;
}

export async function parseGroceryXlsx(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Excel files must be 10 MB or smaller.");
  }
  const archive = new Uint8Array(await file.arrayBuffer());
  let totalXmlBytes = 0;
  let entryCount = 0;
  let tooLarge = false;
  const files = unzipSync(archive, {
    filter(entry) {
      entryCount += 1;
      if (entryCount > 5000) return false;
      if (!isSpreadsheetXml(entry.name)) return false;
      const size = entry.originalSize ?? 0;
      if (size > MAX_XML_BYTES || totalXmlBytes + size > MAX_TOTAL_XML_BYTES) {
        tooLarge = true;
        return false;
      }
      totalXmlBytes += size;
      return true;
    },
  });
  if (entryCount > 5000) throw new Error("The Excel workbook contains too many files.");
  if (tooLarge) throw new Error("The Excel workbook contains too much worksheet data.");

  const workbookXml = files["xl/workbook.xml"];
  const relationshipsXml = files["xl/_rels/workbook.xml.rels"];
  if (!workbookXml || !relationshipsXml) {
    throw new Error("This is not a supported Excel workbook.");
  }
  const workbook = parseXml(strFromU8(workbookXml), "workbook");
  const relationships = parseXml(strFromU8(relationshipsXml), "relationship");
  const firstSheet = workbook.getElementsByTagNameNS("*", "sheet").item(0);
  const relationshipId = firstSheet?.getAttributeNS(RELATIONSHIP_NAMESPACE, "id") ??
    firstSheet?.getAttribute("r:id");
  if (!relationshipId) throw new Error("The Excel workbook does not contain a worksheet.");

  const relationship = Array.from(relationships.getElementsByTagNameNS("*", "Relationship"))
    .find((entry) => entry.getAttribute("Id") === relationshipId);
  const target = relationship?.getAttribute("Target");
  if (!target) throw new Error("The first Excel worksheet could not be located.");
  const sheetPath = normalizedTarget(target);
  const sheetXml = files[sheetPath];
  if (!sheetXml) throw new Error("The first Excel worksheet could not be read.");

  const sharedStringsXml = files["xl/sharedStrings.xml"];
  const sharedStrings = sharedStringsXml
    ? Array.from(parseXml(strFromU8(sharedStringsXml), "shared string").getElementsByTagNameNS("*", "si"))
        .map((entry) => Array.from(entry.getElementsByTagNameNS("*", "t"))
          .map((text) => text.textContent ?? "")
          .join(""))
    : [];
  const sheet = parseXml(strFromU8(sheetXml), "worksheet");

  return Array.from(sheet.getElementsByTagNameNS("*", "row")).map((row) => {
    const values: string[] = [];
    for (const cell of Array.from(row.getElementsByTagNameNS("*", "c"))) {
      const index = columnIndex(cell.getAttribute("r") ?? "");
      values[index] = cellValue(cell, sharedStrings);
    }
    return values.map((value) => value ?? "");
  });
}
