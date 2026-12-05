"use client";

export type ExtractedTransaction = {
  transaction_date: string;
  description: string;
  amount: number;
};

export type ExtractedStatement = {
  statement_start_date: string;
  statement_end_date: string;
  payment_due_date: string;
  total_due: number;
  minimum_due: number;
  interest_amount: number;
  currency: string;
  transactions: ExtractedTransaction[];
  warnings: string[];
};

const dateToken =
  String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})`;

function toISODate(raw: string) {
  let year: number;
  let month: number;
  let day: number;
  if (/^\d{4}-/.test(raw)) {
    [year, month, day] = raw.split("-").map(Number);
  } else if (/[A-Za-z]/.test(raw)) {
    const monthFirst = raw.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
    const dayFirst = raw.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
    const monthName = monthFirst?.[1] ?? dayFirst?.[2];
    if (!monthName) return "";
    const monthIndex = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
      .indexOf(monthName.slice(0, 3).toLowerCase());
    if (monthIndex < 0) return "";
    month = monthIndex + 1;
    day = Number(monthFirst?.[2] ?? dayFirst?.[1]);
    year = Number(monthFirst?.[3] ?? dayFirst?.[3]);
  } else {
    [month, day, year] = raw.split(/[/-]/).map(Number);
  }
  const fullYear = year < 100 ? 2000 + year : year;
  const candidate = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    candidate.getUTCFullYear() !== fullYear ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) return "";
  return `${fullYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function toStatementDate(raw: string, statementEndDate: string) {
  const shortDate = raw.match(/^(\d{1,2})[/-](\d{1,2})$/);
  const statementDate = statementEndDate.match(/^(\d{4})-(\d{2})-/);
  if (!shortDate || !statementDate) return toISODate(raw);

  const month = Number(shortDate[1]);
  const day = Number(shortDate[2]);
  const statementYear = Number(statementDate[1]);
  const statementMonth = Number(statementDate[2]);
  const year = month > statementMonth ? statementYear - 1 : statementYear;
  return toISODate(`${month}/${day}/${year}`);
}

function findAmount(text: string, labels: string[]) {
  for (const label of labels) {
    const expression = new RegExp(
      `${label}[^\\d$₱€£¥₹-]{0,30}(?:PHP|USD|EUR|GBP|₱|\\$|€|£)?\\s*(-?[\\d,]+(?:\\.\\d{1,2})?)`,
      "i",
    );
    const match = text.match(expression);
    if (match?.[1]) return Number(match[1].replaceAll(",", ""));
  }
  return null;
}

function findDate(text: string, labels: string[]) {
  for (const label of labels) {
    const match = text.match(
      new RegExp(`${label}[^\\d]{0,24}(${dateToken})`, "i"),
    );
    if (match?.[1]) return toISODate(match[1]);
  }
  return "";
}

function findMetrobankStatementDates(text: string) {
  const match = text.match(
    new RegExp(
      `statement date\\s+payment due date[\\s\\S]{0,80}?(${dateToken})\\s+(${dateToken})`,
      "i",
    ),
  );
  return {
    statementDate: match?.[1] ? toISODate(match[1]) : "",
    paymentDueDate: match?.[2] ? toISODate(match[2]) : "",
  };
}

function findStatementPeriodEnd(text: string) {
  const match = text.match(
    new RegExp(`(?:statement|billing) period[^\\d]{0,12}(${dateToken})[^\\d]{0,20}(?:to|through|[-–])[^\\d]{0,5}(${dateToken})`, "i"),
  );
  return match?.[2] ? toISODate(match[2]) : "";
}

function findMetrobankTransactions(
  text: string,
  statementEndDate: string,
): ExtractedTransaction[] {
  const rows: ExtractedTransaction[] = [];
  if (!/transaction details/i.test(text)) return rows;

  const pattern =
    /(?:^|\s)(\d{1,2}[/-]\d{1,2})\s+(\d{1,2}[/-]\d{1,2})\s+(.{2,100}?)\s+(-?[\d,]+\.\d{2})\s*(C)?(?=\s|$)/g;
  for (const line of text.split(/\r?\n/)) {
    for (const match of line.matchAll(pattern)) {
      const transactionDate = toStatementDate(match[1], statementEndDate);
      if (!transactionDate) continue;
      const amount = Number(match[4].replaceAll(",", ""));
      rows.push({
        transaction_date: transactionDate,
        description: match[3].trim(),
        amount: match[5] ? -amount : amount,
      });
    }
  }

  return rows;
}

function findUnionBankTransactions(text: string): ExtractedTransaction[] {
  if (
    !/transaction\s+date/i.test(text) ||
    !/post\s+date/i.test(text) ||
    !/transaction\s+description/i.test(text)
  ) return [];

  const rows: ExtractedTransaction[] = [];
  const pattern = new RegExp(
    `^[ \\t]*(${dateToken})\\s+(${dateToken})\\s+([\\s\\S]{2,160}?)\\s+(?:(?:PHP|P|₱)\\s*)?(-?[\\d,]+\\.\\d{2})(?=\\s|$)`,
    "gm",
  );
  for (const match of text.matchAll(pattern)) {
    const transactionDate = toISODate(match[1]);
    if (!transactionDate) continue;
    rows.push({
      transaction_date: transactionDate,
      description: match[3].trim(),
      amount: Number(match[4].replaceAll(",", "")),
    });
  }
  return rows;
}

function findDefaultTransactions(text: string): ExtractedTransaction[] {
  const rows: ExtractedTransaction[] = [];
  const pattern = new RegExp(
    `^[ \\t]*(${dateToken})[ \\t]+(.{2,90}?)[ \\t]+(?:₱|\\$|€|£)?[ \\t]*(-?[\\d,]+\\.\\d{2})[ \\t]*$`,
    "gm",
  );
  for (const match of text.matchAll(pattern)) {
    const transactionDate = toISODate(match[1]);
    if (!transactionDate) continue;
    rows.push({
      transaction_date: transactionDate,
      description: match[2].trim(),
      amount: Number(match[3].replaceAll(",", "")),
    });
  }
  return rows;
}

function getReaderForIssuer(issuer: string, text: string) {
  const normalizedSource = `${issuer} ${text}`.toLowerCase().replace(/[^a-z]/g, "");
  if (normalizedSource.includes("metrobank") || normalizedSource.includes("metropolitanbank")) {
    return "metrobank";
  }
  if (normalizedSource.includes("unionbank")) return "unionbank";
  return "default";
}

function findTransactions(
  text: string,
  statementEndDate: string,
  reader: string,
): ExtractedTransaction[] {
  if (reader === "metrobank") {
    const transactions = findMetrobankTransactions(text, statementEndDate);
    return transactions.length > 0 ? transactions : findDefaultTransactions(text);
  }
  if (reader === "unionbank") {
    const transactions = findUnionBankTransactions(text);
    return transactions.length > 0 ? transactions : findDefaultTransactions(text);
  }
  return findDefaultTransactions(text);
}

export function parseStatementText(text: string, issuer = ""): ExtractedStatement {
  const reader = getReaderForIssuer(issuer, text);
  const metrobankDates = findMetrobankStatementDates(text);
  const total = findAmount(text, ["total amount due", "statement balance", "new balance", "total due"]);
  const minimum = findAmount(text, ["minimum amount due", "minimum payment", "minimum due"]);
  const start = findDate(text, ["statement period(?: from)?", "billing period(?: from)?", "from"]);
  const end =
    metrobankDates.statementDate ||
    findDate(text, ["statement date", "closing date", "period ending"]) ||
    findStatementPeriodEnd(text) ||
    findDate(text, ["statement period(?: to)?", "billing period(?: to)?"]);
  const due =
    metrobankDates.paymentDueDate ||
    findDate(text, ["payment due date", "due date", "pay by"]);
  const currencyMatch = text.match(/\b(PHP|USD|EUR|GBP|JPY|INR|AUD|CAD|SGD|MYR|AED|CNY)\b/i);
  const currency = currencyMatch
    ? currencyMatch[1].toUpperCase()
    : /₱/.test(text)
      ? "PHP"
      : /€/.test(text)
        ? "EUR"
        : /£/.test(text)
          ? "GBP"
          : /₹/.test(text)
            ? "INR"
            : "";
  const transactions = findTransactions(text, end, reader);
  const unionBankInterest = transactions
    .filter((transaction) => /interest/i.test(transaction.description))
    .reduce((total, transaction) => total + Math.round(transaction.amount * 100), 0) / 100;
  const interest = reader === "unionbank" && transactions.some((transaction) => /interest/i.test(transaction.description))
    ? unionBankInterest
    : findAmount(text, ["interest charges", "interest amount", "finance charge"]);
  const warnings: string[] = [];
  if (total === null) warnings.push("Total amount due was not confidently found. Enter it manually.");
  if (minimum === null) warnings.push("Minimum amount due was not confidently found. Enter it manually.");
  if (interest === null) warnings.push("Interest amount was not confidently found. Enter it manually.");
  if (!end) warnings.push("Statement end date was not confidently found. Enter it manually.");
  if (!due) warnings.push("Payment due date was not confidently found. Enter it manually.");
  if (!currency) warnings.push("Currency was not confidently identified. Choose the currency shown on your statement.");
  if (transactions.length === 0) {
    warnings.push("No transactions were confidently extracted. Add or correct transactions in the review step.");
  }

  return {
    statement_start_date: start,
    statement_end_date: end,
    payment_due_date: due,
    total_due: total ?? 0,
    minimum_due: minimum ?? 0,
    interest_amount: interest ?? 0,
    currency,
    transactions,
    warnings,
  };
}

export async function extractStatement(
  file: File,
  issuer = "",
  password = "",
): Promise<ExtractedStatement> {
  let text = "";

  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    let document;
    try {
      document = await pdfjs.getDocument({
        data: await file.arrayBuffer(),
        ...(password ? { password } : {}),
        useWorkerFetch: false,
      }).promise;
    } catch (error) {
      if (error instanceof Error && error.name === "PasswordException") {
        throw new Error("The PDF password is required or incorrect. Check it and try again.");
      }
      throw error;
    }

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const positionedItems = content.items.flatMap((item) =>
        "str" in item && item.str.trim()
          ? [{ text: item.str, x: item.transform[4], y: item.transform[5] }]
          : [],
      );
      const lines: { y: number; items: typeof positionedItems }[] = [];

      for (const item of positionedItems.sort((left, right) => right.y - left.y)) {
        const line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 1.5);
        if (line) line.items.push(item);
        else lines.push({ y: item.y, items: [item] });
      }

      text += `${lines
        .sort((left, right) => right.y - left.y)
        .map((line) =>
          line.items
            .sort((left, right) => left.x - right.x)
            .map((item) => item.text)
            .join(" ")
            .replace(/[ \t]+/g, " ")
            .trim(),
        )
        .join("\n")}\n`;
    }

    if (
      text.trim().length < 40 ||
      parseStatementText(text, issuer).transactions.length === 0
    ) {
      const worker = await (await import("tesseract.js")).createWorker("eng");
      try {
        for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1.8 });
          const canvas = window.document.createElement("canvas");
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Could not initialize the local OCR canvas.");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          text += `${result.data.text}\n`;
          canvas.width = 0;
          canvas.height = 0;
        }
      } finally {
        await worker.terminate();
      }
    }
  } else if (file.type.startsWith("image/")) {
    const worker = await (await import("tesseract.js")).createWorker("eng");
    try {
      const result = await worker.recognize(file);
      text = result.data.text;
    } finally {
      await worker.terminate();
    }
  } else {
    throw new Error("Choose a PDF or image file.");
  }

  if (!text.trim()) throw new Error("No readable text was found. Enter statement details manually.");
  return parseStatementText(text, issuer);
}
