import assert from "node:assert/strict";
import test from "node:test";
import { countdown, normalizeAccessCode } from "./grocery-sharing.ts";

test("access codes remove ambiguous characters and normalize to six uppercase cells", () => {
  assert.equal(normalizeAccessCode("k7b2x8"), "K7B2X8");
  assert.equal(normalizeAccessCode("0o1iA B-cD9"), "ABCD9");
  assert.equal(normalizeAccessCode("abcdefghijkl"), "ABCDEF");
});

test("session countdown is stable and never becomes negative", () => {
  const now = Date.parse("2026-12-12T00:00:00Z");
  assert.equal(countdown("2026-12-12T01:44:12Z", now), "01:44:12");
  assert.equal(countdown("2026-12-11T23:59:59Z", now), "00:00:00");
});
