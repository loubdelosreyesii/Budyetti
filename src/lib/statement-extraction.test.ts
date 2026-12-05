import assert from "node:assert/strict";
import test from "node:test";
import { parseStatementText } from "./statement-extraction.ts";

test("extracts statement balances, dates, currency, and transaction rows", () => {
  const result = parseStatementText(`
    Billing period from 05/01/2026 to 05/31/2026
    Statement date 05/31/2026
    Payment due date 06/20/2026
    Total amount due PHP 1,234.50
    Minimum amount due PHP 75.00
    Interest charges PHP 45.25
    Transactions
    05/08/2026 Grocery Store 125.75
  `);

  assert.equal(result.total_due, 1234.5);
  assert.equal(result.minimum_due, 75);
  assert.equal(result.interest_amount, 45.25);
  assert.equal(result.currency, "PHP");
  assert.equal(result.statement_end_date, "2026-05-31");
  assert.equal(result.payment_due_date, "2026-06-20");
  assert.equal(result.transactions.length, 1);
  assert.equal(result.transactions[0].description, "Grocery Store");
  assert.equal(result.transactions[0].amount, 125.75);
});

test("does not guess between currencies that share the dollar symbol", () => {
  const result = parseStatementText("Total amount due $320.00");

  assert.equal(result.currency, "");
  assert.ok(result.warnings.some((warning) => warning.includes("Currency")));
});

test("parses month-name dates and takes the end of a billing period", () => {
  const result = parseStatementText(`
    Billing period June 01, 2026 to June 30, 2026
    Payment due date July 20, 2026
    Total amount due USD 320.00
    Minimum amount due USD 25.00
    Interest charges USD 8.00
    June 03, 2026 Local Market 12.30
  `);

  assert.equal(result.statement_start_date, "2026-06-01");
  assert.equal(result.statement_end_date, "2026-06-30");
  assert.equal(result.payment_due_date, "2026-07-20");
  assert.equal(result.transactions[0].transaction_date, "2026-06-03");
});

test("extracts Metrobank transactions with short dates and credit markers", () => {
  const result = parseStatementText(`
    Statement Date Payment Due Date
    10 November 2026 1 December 2026
    Total Amount Due PHP 250,793.86
    Minimum Amount Due PHP 8,777.79
    Finance Charges PHP 4,928.88
    TRANSACTION DETAILS
    Post Date Tran Date Description Amount
    Previous Balance 240,458.55
    PESO ACCOUNT DETAILS
    11/10 11/10 FINANCE CHARGES 4,928.88
    10/19 01/19 INSTL 22/48 C2G MBOA 3,462.33
    10/27 10/23 PUREGOLD MERCEDES, PASIG, PHL 6,552.83
    10/26 10/25 JOLLIBEE JB0764, MAKATI CITY, PHL 622.00
    10/30 10/29 MITSUKOSHI BGC PARKING, TAGUIG CITY, PHL 85.00
    10/31 10/30 GRAB, MAKATI, PHL 317.00
    10/30 10/30 GRAB, PASIG CITY, 608 25.00
    11/01 10/31 UNIOIL MERCEDES, PASIG CITY, PHL 3,042.27
    11/04 11/04 CASH PAYMENT - THANK YOU - MB 8,700.00 C
    TOTAL AMOUNT DUE 250,793.86
  `, "Metrobank");

  assert.equal(result.transactions.length, 9);
  assert.equal(result.statement_end_date, "2026-11-10");
  assert.equal(result.payment_due_date, "2026-12-01");
  assert.deepEqual(result.transactions[0], {
    transaction_date: "2026-11-10",
    description: "FINANCE CHARGES",
    amount: 4928.88,
  });
  assert.deepEqual(result.transactions[1], {
    transaction_date: "2026-10-19",
    description: "INSTL 22/48 C2G MBOA",
    amount: 3462.33,
  });
  assert.deepEqual(result.transactions.at(-1), {
    transaction_date: "2026-11-04",
    description: "CASH PAYMENT - THANK YOU - MB",
    amount: -8700,
  });
});

test("extracts UnionBank transactions and statement totals", () => {
  const result = parseStatementText(`
    UnionBank U Platinum Mastercard
    Statement Date : Nov 05, 2026
    Payment Due Date : Nov 26, 2026
    Statement Balance : PHP 179,843.51
    Minimum Amount Due : PHP 10,431.13
    TRANSACTION DATE POST DATE TRANSACTION DESCRIPTION AMOUNT
    PREVIOUS BALANCE P 171,246.76
    11/05/26 11/05/26 Interest Rebate PHP -29.68
    11/05/26 11/05/26 Installment Interest Charges PHP 3,115.51
    11/05/26 11/05/26 Merchant Installment Interest Charges PHP 1,739.63
    11/05/26 11/05/26 Interest Charges PHP 301.56
    SUBTOTAL 5,127.02
    10/13/26 11/05/26 Installment Principal (32/36) [805099] PHP 1,269.76
    10/14/26 11/05/26 Installment Principal (09/60) [7997524] PHP 414.95
    10/19/26 11/05/26 Installment Principal (49/60) [870224] PHP 3,019.34
    10/21/26 11/05/26 Installment Principal (06/12) [8726517] PHP 523.99
    10/21/26 11/05/26 Annual Fee Principal PHP 2,500.00
    10/22/26 10/22/26 YOUR MEMBERSHIP FEE HAS BEEN WAIVED :) - PHP -2,500.00
    10/22/26 11/05/26 (12/24) ABENSON-SM EAST PASIG PHP 1,020.79
    10/26/26 11/05/26 BANCNET PAYMENT -10,300.00
    10/26/26 11/05/26 Installment Principal (09/24) [8075790] PHP 239.73
    10/29/26 11/05/26 Installment Principal (47/60) [968874] PHP 3,836.35
    10/29/26 11/05/26 (12/24) PMC-EAST ORTIGAS PHP 2,613.96
    10/30/26 11/05/26 Installment Principal (07/60) [8580862] PHP 830.86
    SUBTOTAL 3,409.73
    TOTAL BALANCE P 179,843.51
  `, "UnionBank");

  assert.equal(result.statement_end_date, "2026-11-05");
  assert.equal(result.payment_due_date, "2026-11-26");
  assert.equal(result.total_due, 179843.51);
  assert.equal(result.minimum_due, 10431.13);
  assert.equal(result.interest_amount, 5127.02);
  assert.equal(result.transactions.length, 16);
  assert.deepEqual(result.transactions[0], {
    transaction_date: "2026-11-05",
    description: "Interest Rebate",
    amount: -29.68,
  });
  assert.deepEqual(result.transactions[11], {
    transaction_date: "2026-10-26",
    description: "BANCNET PAYMENT",
    amount: -10300,
  });
  assert.deepEqual(result.transactions.at(-1), {
    transaction_date: "2026-10-30",
    description: "Installment Principal (07/60) [8580862]",
    amount: 830.86,
  });
});

test("detects UnionBank and extracts rows when PDF text wraps table columns", () => {
  const result = parseStatementText(`
    UnionBank U Platinum Mastercard
    TRANSACTION DATE POST DATE TRANSACTION DESCRIPTION AMOUNT
    11/05/26
    11/05/26
    Interest Rebate
    PHP
    -29.68
    10/13/26
    11/05/26
    Installment Principal (32/36) [805099]
    PHP
    1,269.76
  `);

  assert.deepEqual(result.transactions, [
    {
      transaction_date: "2026-11-05",
      description: "Interest Rebate",
      amount: -29.68,
    },
    {
      transaction_date: "2026-10-13",
      description: "Installment Principal (32/36) [805099]",
      amount: 1269.76,
    },
  ]);
});
