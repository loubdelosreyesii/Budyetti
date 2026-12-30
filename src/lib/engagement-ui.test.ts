import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(path, "utf8");
const dashboard = read("src/components/dashboard.tsx");
const budgetModule = read("src/components/budget-module.tsx");
const quickAdd = read("src/components/quick-add-expense.tsx");
const expenseLog = read("src/components/expense-log.tsx");
const manifest = read("src/app/manifest.ts");
const layout = read("src/app/layout.tsx");
const grocery = read("src/components/grocery-module.tsx");
const gettingStarted = read("src/components/getting-started.tsx");
const styles = read("src/app/app.css");

test("Quick-add opens from a floating button, the top bar, Ctrl/⌘+K and the Home Screen shortcut", () => {
  assert.match(quickAdd, /className="quick-add-fab" aria-label="Add expense"/);
  assert.match(quickAdd, /\(event\.ctrlKey \|\| event\.metaKey\) && event\.key\.toLowerCase\(\) === "k"/);
  assert.match(quickAdd, /quickCategoryIds=\{quickIds\}/);
  assert.match(dashboard, /<QuickAddExpense/);
  assert.match(dashboard, /className="button primary topbar-quick-add"/);
  assert.match(dashboard, /params\.get\("quick"\) !== "expense"/);
  assert.match(expenseLog, /className="expense-category-chips" role="group" aria-label="Frequent categories"/);
  assert.match(expenseLog, /aria-pressed=\{category\.id === categoryId\}/);
  assert.match(expenseLog, /LAST_PAYMENT_METHOD_KEY/);
  assert.match(styles, /\.quick-add-fab \{ position: fixed; right: 16px; bottom: calc\(49px \+ env\(safe-area-inset-bottom\) \+ 16px\)/);
});

test("Overview plan actions live together in the Category Budget header", () => {
  assert.match(budgetModule, /\{budgetTab === "expenses" && <button className="button primary" type="button" disabled=\{previewMode \|\| !expenseCategories\.length\} onClick=\{\(\) => openExpense\(\)\}>/);
  const header = budgetModule.slice(budgetModule.indexOf('<div className="budget-category-header-actions">'));
  const order = ["budget-toolbar-add-expense", 'id="add-budget-category"', ">Manage Paydays<", "<CustomizeViewButton", "Delete all custom"].map((needle) => header.indexOf(needle));
  assert.ok(order.every((index, position) => index >= 0 && (position === 0 || index > order[position - 1])), String(order));
  assert.match(budgetModule, /breakdownTiles\.length === 0 && <div className="budget-plan-actions">/);
  assert.doesNotMatch(budgetModule, /budget-cutoff-toolbar/);
  assert.match(styles, /\.budget-toolbar-add-expense \{ display: none; \}/);
  assert.doesNotMatch(styles, /\.budget-tab-bar \{[^}]*margin-top: -8px/);
});

test("Budyetti can be installed to the Home Screen", () => {
  assert.match(manifest, /display: "standalone"/);
  assert.match(manifest, /start_url: "\/dashboard"/);
  assert.match(manifest, /purpose: "maskable"/);
  assert.match(manifest, /url: "\/dashboard\?quick=expense"/);
  assert.match(layout, /appleWebApp: \{ capable: true, title: "Budyetti", statusBarStyle: "default" \}/);
  assert.match(gettingStarted, /beforeinstallprompt/);
  assert.match(gettingStarted, /\(display-mode: standalone\)/);
});

test("Overview shows the checklist, health score and insights from the Highlights section", () => {
  assert.match(budgetModule, /visibleDashboardTiles\(dashboardLayout, "highlights"\)/);
  assert.match(budgetModule, /<GettingStarted key="getting-started"/);
  assert.match(budgetModule, /<HealthScoreCard key="health-score"/);
  assert.match(budgetModule, /<InsightsCard key="insights"/);
  assert.match(budgetModule, /!previewMode && !loading && !onboardingHidden/);
});

test("closing a budget shows the recap before the next budget's setup", () => {
  const closeBudget = budgetModule.slice(budgetModule.indexOf("async function closeBudget"), budgetModule.indexOf("function openBudgetSetup"));
  assert.match(closeBudget, /setPendingSetup\(/);
  assert.match(closeBudget, /openRecap\(selectedMonth\)/);
  assert.doesNotMatch(closeBudget, /setSetup\(/);
  assert.match(budgetModule, /doneLabel=\{pendingSetup \? "Set up next budget" : "Done"\}/);
  assert.match(budgetModule, /if \(recapSeen\(recapAccount, lastMonth\)\) return;/);
  assert.match(read("src/components/month-recap.tsx"), /budyetti:recap-seen:/);
});

test("the grocery item form remembers prices and suggests past items", () => {
  assert.match(grocery, /list=\{suggestions\.length \? "grocery-item-names" : undefined\}/);
  assert.match(grocery, /<datalist id="grocery-item-names">/);
  assert.match(grocery, /className=\{`grocery-price-memory \$\{change\?\.direction \?\? "same"\}`\}/);
  assert.match(grocery, /lastPrices\(items, carts, activeCart\?\.id\)/);
  assert.match(grocery, /estimateAtLastPrices\(sourceItems, allPriceMemory\)/);
});
