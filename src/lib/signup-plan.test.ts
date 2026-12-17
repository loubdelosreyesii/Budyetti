import assert from "node:assert/strict";
import test from "node:test";
import { parseSignupPlan, peso, planIncomeRows, signupHref, splitIncome } from "./signup-plan.ts";

test("a plan survives the round trip through the signup link", () => {
  const plan = { income: 90817.79, schedule: "15-30", split: "50-50" } as const;
  const href = signupHref(plan);
  assert.equal(href, "/signup?income=90817.79&schedule=15-30&split=50-50");
  assert.deepEqual(parseSignupPlan(Object.fromEntries(new URL(href, "https://budyetti.com").searchParams)), plan);
});

test("invalid or tampered plan values are ignored", () => {
  const valid = { income: "50000", schedule: "10-25", split: "55-45" };
  assert.notEqual(parseSignupPlan(valid), null);
  for (const change of [
    { income: "" }, { income: "999" }, { income: "1e12" }, { income: "abc" },
    { schedule: "1-2" }, { schedule: "toString" }, { split: "99-1" }, { split: ["50-50"] },
  ]) assert.equal(parseSignupPlan({ ...valid, ...change }), null, JSON.stringify(change));
});

test("cutoff amounts always add up to the income", () => {
  for (const split of ["50-50", "55-45", "45-55"] as const) {
    const { first, second } = splitIncome(90817.79, split);
    assert.equal(Math.round((first + second) * 100), 9081779);
  }
  assert.deepEqual(planIncomeRows({ income: 10000, schedule: "5-20", split: "55-45" }), [
    { name: "1st Cutoff pay (5th)", amount: "5500.00" },
    { name: "2nd Cutoff pay (20th)", amount: "4500.00" },
  ]);
});

test("amounts are formatted as Philippine pesos", () => {
  assert.equal(peso(90817.79), "₱90,817.79");
});
