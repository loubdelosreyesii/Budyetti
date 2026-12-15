import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dashboardGreeting, normalizeUsername, USERNAME_MAX_LENGTH } from "./personalization.ts";

const dashboard = readFileSync("src/components/dashboard.tsx", "utf8");
const budgetModule = readFileSync("src/components/budget-module.tsx", "utf8");
const migration = readFileSync("supabase/migrations/202612140001_user_settings_username.sql", "utf8");

test("normalizeUsername trims, collapses spaces and enforces the limit", () => {
  assert.equal(normalizeUsername("  Alex  "), "Alex");
  assert.equal(normalizeUsername("Mary   Ann"), "Mary Ann");
  assert.equal(normalizeUsername("   "), "");
  assert.equal(normalizeUsername(null), "");
  assert.equal(normalizeUsername("x".repeat(50)).length, USERNAME_MAX_LENGTH);
});

test("dashboardGreeting falls back to Overview", () => {
  assert.equal(dashboardGreeting("Alex"), "Hi, Alex!");
  assert.equal(dashboardGreeting(" Alex "), "Hi, Alex!");
  assert.equal(dashboardGreeting(""), "Overview");
  assert.equal(dashboardGreeting(undefined), "Overview");
});

test("settings persists username and the dashboard uses it", () => {
  assert.match(migration, /add column if not exists username text/);
  assert.match(dashboard, /<h2>Personalization<\/h2>/);
  assert.match(dashboard, /Enter your username \(e\.g\., Alex\)/);
  assert.match(dashboard, /Set a username to greet you on the dashboard instead of 'Overview'\./);
  assert.match(dashboard, /Dashboard greeting: /);
  assert.match(dashboard, /maxLength=\{USERNAME_MAX_LENGTH\}/);
  assert.match(dashboard, /username: normalizeUsername\(usernameInput\) \|\| null/);
  assert.match(dashboard, /Personalization saved/);
  assert.match(dashboard, /username=\{username\}/);
  assert.match(budgetModule, /<h1>\{dashboardGreeting\(username\)\}<\/h1>/);
});
