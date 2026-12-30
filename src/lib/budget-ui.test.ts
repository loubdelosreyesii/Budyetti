import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const component = readFileSync("src/components/budget-module.tsx", "utf8");
const expenseLog = readFileSync("src/components/expense-log.tsx", "utf8");
const expenseMigration = readFileSync("supabase/migrations/202612170001_budget_expenses.sql", "utf8");
const styles = ["globals.css", "app.css"].map((file) => readFileSync(`src/app/${file}`, "utf8")).join("\n");
const migration = readFileSync("supabase/migrations/202612080001_budget_subcategories.sql", "utf8");
const compatibilityMigration = readFileSync("supabase/migrations/202612080002_budget_subcategory_save_compat.sql", "utf8");
const deleteCompatibilityMigration = readFileSync("supabase/migrations/202612080003_budget_category_delete_compat.sql", "utf8");
const deleteFixMigration = readFileSync("supabase/migrations/202612080004_budget_category_delete_fix.sql", "utf8");
const removeDeleteGuardMigration = readFileSync("supabase/migrations/202612080005_remove_system_category_delete_guard.sql", "utf8");
const periodMigration = readFileSync("supabase/migrations/202612120001_budget_period_setup.sql", "utf8");
const nearLimitMigration = readFileSync("supabase/migrations/202612120002_budget_near_limit_setting.sql", "utf8");
const loanMigration = readFileSync("supabase/migrations/202612120003_loan_management.sql", "utf8");
const cutoffMigration = readFileSync("supabase/migrations/202612130002_budget_payday_cutoffs.sql", "utf8");
const splitSaveFixMigration = readFileSync("supabase/migrations/202612130003_fix_budget_split_save.sql", "utf8");
const loanSyncSplitFixMigration = readFileSync("supabase/migrations/202612280001_fix_loan_sync_cutoff_split.sql", "utf8");
const loanManagement = readFileSync("src/components/loan-management.tsx", "utf8");
const loanPaymentMigration = readFileSync("supabase/migrations/202612150001_loan_payment_income_source.sql", "utf8");
const incomeManagement = readFileSync("src/components/income-management.tsx", "utf8");
const incomeRoute = readFileSync("src/app/income/page.tsx", "utf8");
const setupWizard = readFileSync("src/components/budget-setup-wizard.tsx", "utf8");
const dashboard = readFileSync("src/components/dashboard.tsx", "utf8");
const loansRoute = readFileSync("src/app/loans/page.tsx", "utf8");

test("category budget exposes accessible table and expandable card controls", () => {
  assert.match(component, /<table className=\{`budget-category-table cutoff-view-\$\{cutoffView\}`\}>/);
  assert.match(component, /<caption className="sr-only">/);
  assert.match(component, /<th scope="col">Category \/ Subcategory<\/th>/);
  assert.match(component, /aria-expanded=\{expandedCategories\.has\(category\.id\)\}/);
  assert.match(component, /handleCategoryDoubleTap\(category\.id, hasSubcategories, event\)/);
  assert.match(component, /lastCategoryTapRef\.current\.at <= 450/);
  assert.match(component, /Add Subcategory/);
  assert.match(component, /Apply Changes/);
  assert.match(component, /Remove Subcategory/);
  assert.match(component, /Delete all custom/);
  assert.match(component, /budget-icon-picker/);
  assert.match(component, /function CategoryDeleteDialog/);
  assert.match(component, /Remove category/);
  assert.match(component, /Historical monthly plans will keep their saved snapshots/);
  assert.match(component, /disabled=\{processing\}/);
  assert.doesNotMatch(component, /Remove the \$\{categoryKind\} category/);
  assert.doesNotMatch(component, /window\.confirm\(`Delete all/);
  assert.match(incomeManagement, /aria-label=\{`Remove \$\{source\.name\}`\}/);
  assert.doesNotMatch(incomeManagement, /onClick=\{\(\) => void deleteIncome\(source\)\}>Remove<\/button>/);
  assert.match(component, /Actual Spent/);
  assert.match(component, /Synced from Cards/);
  assert.match(component, /Credit card actuals update automatically from payments dated within the selected budget period\./);
  assert.doesNotMatch(component, /Credit card budget monitoring/);
  assert.doesNotMatch(styles, /budget-card-monitor/);
  assert.doesNotMatch(component, /localStorage\.setItem/);
  assert.match(component, /From subcategories/);
  assert.match(component, /budget-calculated-value/);
  assert.match(component, /calculatedFromSubcategories && <span className="budget-subcategory-badge">/);
  assert.match(component, /calculatedFromSubcategories && !loanSynced\s+\? <span className="budget-calculated-value">/);
  assert.match(component, /additionalChildAllocations: category\.system_key === "credit_cards"\s+\? activeCards\.map/);
  assert.match(component, /additionalChildActualAllocations: \[\.\.\.syncedCardActuals, direct\]/);
  assert.match(component, /Edit subcategory amounts to update the \{category\.name\} totals\./);
  assert.match(component, /<AllocationInput currency=\{actuals\.currency\} aria-label=\{`Edit \$\{subcategory\.name\} allocation`\}/);
  assert.match(component, /<AllocationInput currency=\{actuals\.currency\} id=\{`allocation-\$\{category\.id\}`\}/);
  assert.match(component, /className="budget-amount-display" aria-hidden="true">\{money\(Number\(value\), currency\)\}/);
  assert.match(component, /setSubcategoryDraftState\(\{\s*month: selectedMonth,\s*values: subcategoryDrafts\.map/);
  assert.match(component, /role="alert"/);
  assert.match(component, /role="alertdialog"/);
  assert.match(component, /event\.key !== "Tab"/);
  assert.match(component, /requestAnimationFrame/);
});

test("budget category feedback distinguishes completion and keeps cutoff summary sticky", () => {
  assert.match(styles, /\.budget-cutoff-overview \{ position: sticky; top: 58px; z-index: 7;/);
  assert.match(styles, /\.budget-category-cell\.expandable \{ cursor: pointer; touch-action: manipulation;/);
  assert.match(styles, /\.budget-status\.limit-reached \{ background: var\(--sys-fill\); color: var\(--sys-label\);/);
  assert.match(component, /if \(!expandable\) return;/);
  assert.match(component, /toggleCategoryExpansion\(category\.id\)/);
});

test("budget mobile cutoff cards and actual controls stay visible without overflow", () => {
  assert.match(styles, /\.budget-cutoff-overview \{ display: flex; gap: 8px;[^}]*overflow-x: auto;[^}]*scroll-snap-type: x mandatory;/);
  assert.match(styles, /\.budget-cutoff-overview \.budget-cutoff-card \{ flex: 0 0 calc\(100% - 12px\); scroll-snap-align: center;/);
  assert.doesNotMatch(styles, /\.budget-cutoff-overview\.active-\w+ \.budget-cutoff-card:not\([^}]+\) \{ display: none;/);
  assert.match(styles, /\.budget-actual-value \{ flex-wrap: wrap; justify-content: flex-start;/);
  assert.match(styles, /\.expense-row \.icon-button \{ width: 40px; height: 40px;/);
});

test("budget cutoff cards use a compact three-column layout below 640px", () => {
  assert.match(styles, /@media \(max-width: 639px\)/);
  assert.match(styles, /\.budget-cutoff-overview \{ display: grid; grid-template-columns: repeat\(3,minmax\(0,1fr\)\);[^}]*overflow: visible;[^}]*scroll-snap-type: none;/);
  assert.match(styles, /\.budget-cutoff-card-heading small \{ display: none;/);
  assert.match(styles, /\.budget-cutoff-icon \{ width: 22px; height: 22px;/);
  assert.match(styles, /\.budget-cutoff-row > strong \{ font-size: 13px;/);
  assert.doesNotMatch(styles, /\.budget-cutoff-card > div:last-child/);
});

test("cutoff cards show icon rows for income, allocated and remaining", () => {
  // Wallet, pie and piggy-bank icons replace the text labels, which stay for hover and screen readers.
  assert.match(component, /<CutoffRow kind="income" icon=\{Wallet\} label=\{view === "all" \? "Available Income" : "Income"\}/);
  assert.match(component, /<CutoffRow kind="allocated" icon=\{ChartPie\} label="Allocated"/);
  assert.match(component, /<CutoffRow kind="remaining" icon=\{PiggyBank\} label=\{remaining < 0 \? "Over-allocated" : "Unallocated \/ Remaining"\}/);
  // Hover, focus or tap on an icon shows what the amount means.
  assert.match(component, /<button type="button" className="budget-cutoff-icon" aria-label=\{label\} aria-describedby=\{tipId\}>/);
  assert.match(component, /<span className="budget-cutoff-tip" id=\{tipId\} role="tooltip">/);
  assert.match(component, /Income not yet assigned to a category\./);
  assert.match(component, /You planned more than this income\./);
  assert.match(styles, /\.budget-cutoff-icon:hover \.budget-cutoff-tip,\.budget-cutoff-icon:focus \.budget-cutoff-tip \{ opacity: 1; visibility: visible; \}/);
  assert.match(styles, /\.budget-cutoff-icon \{ position: relative; display: grid; width: 32px; height: 32px;[^}]*background: var\(--sys-tint-soft\); color: var\(--sys-tint\);/);
  // Only the heading has a divider; the three rows sit together without lines between them.
  assert.match(styles, /\.budget-cutoff-row \{ display: flex; min-width: 0; align-items: center; gap: 10px; padding: 8px 0 0; \}/);
  assert.match(styles, /\.budget-cutoff-row\.over \.budget-cutoff-icon \{ background: var\(--sys-red-soft\); color: var\(--sys-red\); \}/);
});

test("budget item cards collapse into two compact rows below 640px", () => {
  const mobile = styles.slice(styles.indexOf("@media (max-width: 639px)"));
  assert.match(component, /className=\{`budget-category-row-card\$\{expandedCategories\.has\(category\.id\) \? " is-expanded" : ""\}\$\{openSplitDetails\.has\(category\.id\) \? " splits-open" : ""\}`\}/);
  assert.match(component, /budget-status budget-status-inline/);
  assert.match(styles, /\.budget-status\.budget-status-inline \{ display: none; \}/);
  assert.match(mobile, /tr\.budget-category-row-card \{ grid-template-areas: "category[^"]*" "allocated[^"]*actual[^"]*remaining[^"]*" "toggle[^"]*"; grid-template-columns: repeat\(12,minmax\(0,1fr\)\)/);
  assert.match(mobile, /tr\.budget-category-row-card > td:nth-child\(8\) \{ display: none; \}/);
  assert.match(mobile, /\.budget-category-row-card:not\(\.splits-open\) > td:nth-child\(3\),[\s\S]*td:nth-child\(5\) \{ display: none; \}/);
  assert.match(component, /"Hide cutoff splits" : `Cutoff splits \(\$\{hasSubcategories \? "From items"/);
  assert.match(styles, /tr\.budget-category-row-card > td\.budget-split-toggle-cell \{ display: none; \}/);
  assert.match(mobile, /td\.budget-split-toggle-cell \{ display: flex; grid-area: toggle;/);
  assert.match(mobile, /tr\.budget-category-row-card\.splits-open \{ grid-template-areas: [^}]*"splitfirst/);
  assert.match(mobile, /tr\.budget-subcategory-row \{ grid-template-areas: "name name name allocated" "mode mode mode remaining"/);
  assert.match(mobile, /font-variant-numeric: tabular-nums; text-align: left;/);
  assert.match(mobile, /td:nth-child\(7\) \{ color: var\(--sys-tint\) !important; font-size: 17px; font-weight: 700; \}/);
  assert.doesNotMatch(mobile.slice(0, mobile.indexOf("@media (max-width: 520px)")), /font-weight: 800/);
});

test("typography follows the Facebook-like scale: nothing under 12px or heavier than 700", () => {
  const sizes = [...styles.matchAll(/font-size:\s*(\d+)px/g)].map((match) => Number(match[1]));
  const weights = [...styles.matchAll(/font-weight:\s*(\d+)/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length > 0 && weights.length > 0);
  assert.deepEqual(sizes.filter((size) => size < 12), []);
  assert.deepEqual(weights.filter((weight) => weight > 700), []);
  assert.match(styles, /body \{[^}]*font-family: -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;[^}]*font-size: var\(--font-body\);/);
});

test("design tokens follow Apple's Human Interface Guidelines in light and dark mode", () => {
  const globals = readFileSync("src/app/globals.css", "utf8");
  // Grouped backgrounds, labels and the Budyetti tint, with hand-written dark values.
  assert.match(globals, /:root \{[^}]*--sys-bg: #f2f2f7;[^}]*--sys-bg-elevated: #ffffff;[^}]*--sys-label: #000000;/);
  assert.match(globals, /--sys-tint: #0b6e4f;/);
  assert.match(globals, /:root\.dark \{[^}]*--sys-bg: #000000;[^}]*--sys-bg-elevated: #1c1c1e;[^}]*--sys-tint: #30c48d;/);
  // Touch screens get iOS text sizes and 44pt hit areas.
  assert.match(globals, /@media \(pointer: coarse\) \{\s*:root \{[^}]*--tap: 44px;[^}]*--font-body: 1\.0625rem;/);
  // Older names alias the system tokens, so unconverted rules follow the palette.
  assert.match(globals, /--accent: var\(--sys-tint\);/);
});

test("dark mode comes from the hand-written tokens alone", () => {
  // The generated app-dark.css and theme-dark.css are gone; app.css colours read --sys-* tokens.
  assert.equal(existsSync("scripts/generate-dark-theme.mjs"), false);
  assert.equal(existsSync("src/app/app-dark.css"), false);
  assert.equal(existsSync("src/app/theme-dark.css"), false);
  assert.doesNotMatch(readFileSync("package.json", "utf8"), /generate-dark-theme/);
  const styles = readFileSync("src/app/app.css", "utf8");
  // Only the bank-card artwork keeps literal hex colours: it looks the same in both themes.
  const hexRules = styles.split("\n").filter((line) => /#[0-9a-fA-F]{3,8}\b/.test(line));
  assert.ok(hexRules.length > 0);
  for (const line of hexRules) assert.match(line, /^\s*\.card-(dot|visual)[\s.{]/, `literal colour outside the card artwork: ${line.trim().slice(0, 80)}`);
  const outsideArtwork = styles.split("\n").filter((line) => !/^\s*\.card-(dot|visual)[\s.{]/.test(line)).join("\n");
  assert.doesNotMatch(outsideArtwork, /:\s*(white|black)\b|\s(white|black);/);
});

test("phone shell uses a five-tab bar, Settings in the navigation bar and bottom sheets", () => {
  // At most five tabs: Settings leaves the phone tab bar.
  assert.match(dashboard, /const mobileNavItems = navItems\.filter\(\(item\) => item\.id !== "settings"\);/);
  assert.match(dashboard, /className="mobile-nav" aria-label="Mobile navigation">\{mobileNavItems\.map/);
  assert.match(dashboard, /className=\{`icon-button topbar-settings[^`]*`\} aria-label="Settings"/);
  assert.match(dashboard, /className="settings-sign-out-button" onClick=\{\(\) => setConfirmSignOut\(true\)\}/);
  assert.match(styles, /@media \(max-width: 790px\) \{\s*\.topbar-settings \{ display: grid; \}\s*\.topbar-settings\.active[^}]*\}\s*\.topbar-sign-out \{ display: none; \}/);
  // Dialogs become bottom sheets with a grabber and stacked actions.
  assert.match(styles, /> \.modal-card \{ width: 100%;[^}]*border-radius: var\(--radius-sheet\) var\(--radius-sheet\) 0 0;/);
  assert.match(styles, /\.modal-actions \{ flex-direction: column-reverse;/);
  assert.match(styles, /@keyframes sheet-up/);
  // Text fields stay at 16px or more on touch screens, so iOS Safari does not zoom.
  assert.match(styles, /select, textarea \{ font-size: max\(16px, var\(--font-callout\)\) !important; \}/);
  // Edit sheets: on phones the heading becomes a Cancel / title / Done navigation bar.
  const sheetHeader = readFileSync("src/components/sheet-header.tsx", "utf8");
  assert.match(sheetHeader, /className="sheet-nav-button sheet-nav-cancel"/);
  assert.match(sheetHeader, /type=\{done\.form \? "submit" : "button"\} form=\{done\.form\}/);
  assert.match(sheetHeader, /className="icon-button sheet-close"[^>]*aria-label=\{closeLabel\}/);
  for (const file of ["loan-management", "income-management", "one-time-income", "expense-log", "dashboard", "budget-module", "grocery-module", "shared-grocery-workspace"]) {
    const source = readFileSync(`src/components/${file}.tsx`, "utf8");
    assert.match(source, /<SheetHeader titleId="/, `${file} uses SheetHeader`);
    assert.match(source, /sheet-desktop-only/, `${file} hides its bottom actions on phones`);
  }
  assert.match(loanManagement, /<SheetHeader titleId="loan-form-title".*?done=\{\{ label: saving \? "Saving…" : draft\.id \? "Save" : "Add", form: "loan-form"/);
  assert.match(loanManagement, /<form id="loan-form" className="form-stack"/);
  assert.match(styles, /\.sheet-nav-button, \.sheet-nav-spacer \{ display: none; \}/);
  assert.match(styles, /\.sheet-heading \{ position: sticky;[^}]*grid-template-columns: minmax\(0,1fr\) minmax\(0,2\.2fr\) minmax\(0,1fr\);/);
  assert.match(styles, /\.sheet-desktop-only \{ display: none !important; \}/);
  // Short confirmations are iOS alerts on phones, not bottom sheets.
  assert.match(dashboard, /className="modal-card delete-modal ios-alert" role="alertdialog"[^>]*aria-labelledby="sign-out-title"/);
  assert.match(component, /budget-category-delete ios-alert" role="alertdialog"/);
  assert.match(styles, /:not\(:has\(> \.ios-alert\)\) > \.modal-card \{ width: 100%;/);
  assert.match(styles, /\.modal-backdrop:has\(> \.ios-alert\) \{ align-items: center;/);
  assert.match(styles, /\.ios-alert \.modal-actions \{ flex-direction: row;/);
  // Safe-area insets need viewport-fit=cover on every page.
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  assert.match(layout, /viewportFit: "cover"/);
});

test("category budget includes stacked mobile cards and visible save state", () => {
  assert.ok(
    component.indexOf('className="budget-summary-grid"') <
      component.indexOf('className="budget-charts-grid"') &&
      component.indexOf('className="budget-charts-grid"') <
      component.indexOf('className="budget-main-grid"'),
  );
  assert.match(styles, /@media \(max-width: 700px\)/);
  assert.match(styles, /grid-template-areas: "category status" "splitfirst splitsecond" "splitmode splitmode" "allocated actual" "remaining actions"/);
  assert.match(styles, /budget-subcategory-row/);
  assert.match(styles, /budget-subcategory-badge/);
  assert.match(styles, /budget-calculated-value/);
  assert.match(styles, /\.budget-subcategory-summary td > \.text-button \{ display: inline-flex; align-items: center;/);
  assert.match(styles, /budget-active-toggle input\[type="checkbox"\] \{ width: 15px; min-width: 15px; height: 15px; margin: 0; padding: 0;/);
  assert.match(styles, /min-height: 44px/);
  assert.match(styles, /\.budget-summary-grid \{ display: grid; grid-template-columns: repeat\(4,minmax\(0,1fr\)\); gap: 16px;/);
  assert.match(styles, /\.budget-metric\.income/);
  assert.match(styles, /\.budget-metric\.remaining > strong \{ color: var\(--sys-blue\); \}/);
  assert.match(styles, /\.budget-metric\.unallocated/);
  assert.match(styles, /\.budget-metric\.spending/);
  assert.match(styles, /@media \(max-width: 520px\)/);
  assert.match(styles, /\.budget-summary-grid \{ grid-template-columns: repeat\(2,minmax\(0,1fr\)\); gap: 8px; \}/);
  assert.match(component, /budget-metric-heading/);
  assert.match(component, /Total monthly earnings/);
  assert.match(component, /label="Remaining Funds"\s+value=\{money\(displayRemaining, actuals\.currency\)\}/);
  assert.match(component, /const displayRemaining = roundMoney\(displayIncome - actualSpendingTotal\);/);
  assert.doesNotMatch(component, /"allocated-budget"/);
  const tokens = readFileSync("src/app/globals.css", "utf8");
  assert.match(tokens, /--sys-blue: #0040dd;/);
  assert.match(tokens, /--sys-blue: #409cff;/);
  assert.match(component, /Unassigned funds/);
  assert.match(component, /Recorded expenses/);
  assert.match(component, /Unsaved Changes/);
  assert.match(component, /Discard Changes/);
  assert.match(component, /Save Monthly Plan/);
});

test("budget save feedback stays visible and dismissible while scrolling", () => {
  assert.match(component, /className="toast toast-error" role="alert"/);
  assert.match(component, /aria-label="Dismiss error"/);
  assert.match(component, /className="toast" role="status"/);
  assert.match(component, /aria-label="Dismiss notification"/);
  assert.match(component, /const timer = window\.setTimeout\(\(\) => setNotice\(""\), 4000\)/);
  assert.match(component, /return \(\) => window\.clearTimeout\(timer\)/);
  assert.match(styles, /\.toast \{ position: fixed;/);
  assert.match(styles, /\.toast-error \{[^}]*color: var\(--sys-red\);/);
});

test("budget charts expose accessible expanded views", () => {
  assert.match(component, /onExpand=\{\(trigger\) => openExpandedChart\("income-distribution", trigger\)\}/);
  assert.match(component, /onExpand=\{\(trigger\) => openExpandedChart\("budget-allocation", trigger\)\}/);
  assert.match(component, /onExpand=\{\(trigger\) => openExpandedChart\("income-vs-budget", trigger\)\}/);
  assert.match(component, /function ExpandedBudgetChartDialog/);
  assert.match(component, /aria-modal="true" aria-labelledby="expanded-budget-chart-title"/);
  assert.match(component, /event\.key === "Escape"/);
  assert.match(component, /event\.key !== "Tab"/);
  assert.match(component, /requestAnimationFrame\(\(\) => chartTriggerRef\.current\?\.focus\(\)\)/);
  assert.match(component, /document\.body\.style\.overflow = "hidden"/);
  assert.match(component, /Total income/);
  assert.match(component, /Total allocated/);
  assert.match(component, /Selected category/);
  assert.match(component, /Selected income source/);
  assert.match(component, /remains after actual spending/);
  assert.match(component, /role="group" aria-label=/);
  assert.match(styles, /budget-chart-modal/);
  assert.match(styles, /budget-expanded-donut/);
  assert.match(styles, /budget-expanded-bars/);
  assert.match(styles, /@media \(max-width: 790px\)/);
  assert.match(styles, /budget-chart-modal \{ width: 100%; max-height: calc\(100vh - 16px\)/);
});

test("budget plan exposes payday cutoff filters, split controls, and compact mobile save summary", () => {
  const categoryBudgetStart = component.indexOf('<h2>Category Budget</h2>');
  const cutoffOverviewStart = component.indexOf('className={`budget-cutoff-overview active-${cutoffView}`}');
  // Their on-screen order comes from the dashboard layout; its default keeps this order.
  const startingBehaviorStart = component.indexOf('<label key="starting-amount" className="form-field budget-starting-mode">Starting amount behavior');
  assert.ok(categoryBudgetStart >= 0);
  assert.ok(cutoffOverviewStart > categoryBudgetStart);
  assert.ok(startingBehaviorStart > cutoffOverviewStart);
  assert.match(component, /Cutoff Split Enabled/);
  assert.match(component, /All Month/);
  assert.match(component, /1st Cutoff Only/);
  assert.match(component, /2nd Cutoff Only/);
  assert.match(component, /Manage Paydays/);
  assert.match(component, /1st Cutoff Split/);
  assert.match(component, /2nd Cutoff Split/);
  assert.match(component, /Payday Split/);
  assert.match(component, /Save Split/);
  assert.match(component, /budget-cutoff-save-summary/);
  assert.match(styles, /budget-cutoff-overview/);
  assert.match(styles, /budget-save-bar \{ position: sticky; bottom: 0/);
  assert.match(cutoffMigration, /cutoff_1_amount/);
  assert.match(cutoffMigration, /save_budget_cutoff_plan/);
  assert.match(cutoffMigration, /copy_budget_allocation_split/);
});

test("payday splits use the saved allocation instead of rejecting valid preset totals", () => {
  assert.match(splitSaveFixMigration, /security definer/);
  assert.match(splitSaveFixMigration, /current_user_id uuid := auth\.uid\(\)/);
  assert.match(splitSaveFixMigration, /plan\.user_id = current_user_id/);
  assert.match(splitSaveFixMigration, /select round\(allocation\.amount, 2\), allocation\.category_name/);
  assert.match(splitSaveFixMigration, /split_first := round\(saved_allocation \/ 2, 2\)/);
  assert.match(splitSaveFixMigration, /split_second := round\(saved_allocation - split_first, 2\)/);
  assert.match(splitSaveFixMigration, /payday split must stay within its saved allocation/);
  assert.doesNotMatch(splitSaveFixMigration, /round\(amount, 2\) = split_total/);
});

test("loan budget sync rescales the existing payday split when the amount changes", () => {
  assert.match(loanSyncSplitFixMigration, /create or replace function public\.sync_loan_budget_allocations\(\)/);
  assert.match(loanSyncSplitFixMigration, /security definer/);
  const upsert = loanSyncSplitFixMigration.split(/on conflict \(plan_id, category_id\) do update/)[1] ?? "";
  assert.match(upsert, /set amount = excluded\.amount/);
  assert.match(upsert, /cutoff_1_amount = case/);
  assert.match(upsert, /cutoff_2_amount = case/);
  assert.match(upsert, /allocation\.split_mode = 'SPLIT_50_50' then round\(excluded\.amount \/ 2, 2\)/);
  assert.match(upsert, /allocation\.cutoff_1_amount \/ allocation\.amount/);
});

test("subcategory persistence enforces authenticated ownership and draft payloads", () => {
  assert.match(component, /p_subcategories:/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /Subcategory names must be unique within a category/);
  assert.match(migration, /budget subcategory is not owned by the current user/);
  assert.match(migration, /Subcategory allocations cannot exceed their parent category budget/);
  assert.doesNotMatch(migration, /Default budget categories cannot be removed/);
  assert.match(compatibilityMigration, /save_budget_plan\(date,text,text,text,jsonb,jsonb,jsonb\)/);
  assert.match(compatibilityMigration, /p_subcategories jsonb/);
  assert.match(compatibilityMigration, /return public\.save_budget_plan\(/);
  assert.match(deleteCompatibilityMigration, /create or replace function public\.delete_budget_categories/);
  assert.match(deleteCompatibilityMigration, /grant execute on function public\.delete_budget_categories/);
  assert.match(deleteFixMigration, /subcategory\.user_id = requesting_user_id/);
  assert.match(deleteFixMigration, /category\.user_id = requesting_user_id/);
  assert.match(removeDeleteGuardMigration, /drop trigger if exists budget_categories_soft_delete_guard/);
  assert.match(removeDeleteGuardMigration, /drop function if exists public\.guard_budget_category_deletion/);
});

test("cards page owns payment state and keeps due breakdown within Cards UI", () => {
  assert.match(dashboard, /supabase\.from\("card_payments"\)\.select/);
  assert.match(dashboard, /className="page-content cards-page"/);
  assert.match(dashboard, /Statement amount/);
  assert.match(dashboard, /Payments applied/);
  assert.match(dashboard, /Remaining due/);
  assert.match(dashboard, /onPaymentsChange=\{async \(updater\) =>/);
  assert.match(component, /const visiblePayments = payments\.filter/);
  assert.match(component, /Payment applied/);
  assert.doesNotMatch(dashboard, /cardStatementBreakdown\(statement, budget\.cardPayments/);
});

test("budget closing and setup flow stays inside the budget module", () => {
  assert.match(component, /Close &amp; start next budget/);
  assert.match(component, /Carry forward unallocated funds/);
  assert.match(component, /close_budget_period/);
  assert.match(component, /Closed budget plans are read-only/);
  assert.match(component, /<BudgetSetupWizard/);
  assert.doesNotMatch(component, /sign-in|authentication/i);
  assert.match(setupWizard, /const steps = \["Period", "Income", "Allocations", "Review", "Finish"\]/);
  assert.match(setupWizard, /Use existing income/);
  assert.match(setupWizard, /Enter income manually/);
  assert.match(setupWizard, /Carry forward existing allocations/);
  assert.match(setupWizard, /Start from scratch/);
  assert.match(setupWizard, /From subcategories/);
  assert.match(setupWizard, /create_budget_period_from_setup/);
  assert.match(setupWizard, /aria-current=\{index === step \? "step"/);
  assert.match(setupWizard, /event\.key === "Escape"/);
  assert.match(setupWizard, /Create budget/);
  assert.match(setupWizard, /Your budget has been created and is now available in your Overview/);
});

test("budget period persistence archives instead of overwriting plans", () => {
  assert.match(periodMigration, /add column closed_at timestamptz/);
  assert.match(periodMigration, /period_start_date/);
  assert.match(periodMigration, /income_source_mode/);
  assert.match(periodMigration, /Closed budget periods are read-only/);
  assert.match(periodMigration, /This budget period is already closed/);
  assert.match(periodMigration, /This period overlaps an existing active budget/);
  assert.match(periodMigration, /A budget already exists for this month/);
  assert.match(periodMigration, /and plan\.closed_at is null/);
  assert.match(periodMigration, /public\.save_budget_plan/);
});

test("budget setup has responsive full-screen mobile behavior and focusable controls", () => {
  assert.match(styles, /budget-setup-modal/);
  assert.match(styles, /grid-template-columns: repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(styles, /@media \(max-width: 700px\)/);
  assert.match(styles, /\.budget-setup-modal \{ width: 100%; max-height: 100vh; border-radius: 0; \}/);
  assert.match(styles, /\.budget-setup-actions \{ position: sticky; bottom: 0;/);
  assert.match(setupWizard, /aria-label="Budget setup progress"/);
  assert.match(setupWizard, /aria-live="polite"/);
  assert.match(setupWizard, /aria-label=\{`Allocation for/);
});

test("Category Budget uses Actual Spent and configured remaining-percent statuses", () => {
  assert.match(component, /<th scope="col" className="budget-money-cell">Used \/ Actual<\/th>/);
  assert.match(component, /data-label="Actual Spent"/);
  assert.match(component, /nearLimitPercentage/);
  assert.match(component, /categoryActualAllocation\(\s*allocationRows\.map/);
  assert.doesNotMatch(component, /Actual Allocation/);
  assert.match(nearLimitMigration, /near_limit_percentage numeric\(5, 2\) not null default 20/);
  assert.match(nearLimitMigration, /between 0 and 100/);
  assert.match(component, /aria-label=\{`Add expense for \$\{category\.name\}`\}/);
  assert.match(component, /aria-label=\{`Add expense for \$\{subcategory\.name\}`\}/);
  assert.match(component, /openExpense\(category\.id, subcategory\.id\)/);
  assert.doesNotMatch(component, /Use allocation|budget-use-allocation/);
  assert.doesNotMatch(styles, /budget-use-allocation|budget-actual-control/);
});

test("expenses are saved to the account and card purchases are kept out", () => {
  assert.match(expenseLog, /from\("budget_expenses"\)\.insert/);
  assert.match(expenseLog, /Don&apos;t add credit card purchases here/);
  assert.match(expenseLog, /onConflict: "user_id,import_key", ignoreDuplicates: true/);
  assert.match(component, /category\.system_key !== "credit_cards" && !loanCategoryIds\.has\(category\.id\)/);
  assert.match(expenseMigration, /alter table public\.budget_expenses enable row level security/);
  assert.match(expenseMigration, /unique \(user_id, import_key\)/);
  assert.match(dashboard, /spent: groceryCategoryBudget\?\.actual \?\? currentBudget\.grocerySpend/);
});

test("settings persists and immediately applies Near Limit percentage", () => {
  assert.match(dashboard, /Near Limit percentage/);
  assert.match(dashboard, /Show Near Limit when the remaining budget is at or below this percentage of the allocation\./);
  assert.match(dashboard, /select\("default_currency,near_limit_percentage,username"\)/);
  assert.match(dashboard, /near_limit_percentage: normalizeNearLimitPercentage\(nearLimitPercentageInput\)/);
  assert.match(dashboard, /if \(!validationError\) setNearLimitPercentage/);
  assert.match(dashboard, /nearLimitPercentage=\{nearLimitPercentage\}/);
  assert.match(styles, /settings-percentage-input/);
});

test("Income vs Budget uses the same authoritative category actual-spending rollup", () => {
  assert.match(component, /actualSpendingTotal = categoryActualAllocation/);
  assert.match(component, /modalActualSpendingTotal = categoryActualAllocation/);
  assert.match(component, /\["Actual spending", actualSpendingTotal/);
  assert.match(component, /actual: modalCategoryRow\?\.actual \?\? modalActualSpendingTotal/);
  assert.match(component, /modalDisplayIncome - modalActualSpendingTotal/);
  assert.match(component, /value=\{money\(actualSpendingTotal/);
});

test("marking a loan installment paid asks for the income source to deduct", () => {
  assert.equal(loanManagement.match(/openPayment\(installment\)\}?>/g)?.length, 2);
  assert.doesNotMatch(loanManagement, /onClick=\{[^}]*changeInstallment\(installment, true\)/);
  assert.match(loanManagement, /paid_income_source_id: paid \? incomeSourceId : null/);
  assert.match(loanManagement, /Mark as paid without deducting/);
  assert.match(incomeManagement, /Left after loan payments/);
  assert.match(loanPaymentMigration, /add column paid_income_source_id uuid\s+references public\.budget_income_sources \(id\) on delete set null/);
  assert.match(loanPaymentMigration, /source\.user_id = \(select auth\.uid\(\)\)/);
});

test("income has its own page and menu item instead of a section in Overview", () => {
  assert.doesNotMatch(component, /<h2>Income sources<\/h2>/);
  assert.doesNotMatch(component, /budget_income_sources/);
  assert.match(dashboard, /\{ id: "overview"[^\n]+\r?\n    \{ id: "income", title: "Income", icon: TrendingUp \},\r?\n    \{ id: "cards"/);
  assert.match(dashboard, /income: "\/income"/);
  assert.match(dashboard, /<IncomeManagement/);
  assert.match(incomeRoute, /<DashboardRoute initialTab="income"/);
  for (const heading of ["Income distribution", "Monthly income history", "Income sources", "Saved income snapshot"]) {
    assert.match(incomeManagement, new RegExp(`<h2>${heading}</h2>`));
  }
});

test("statement import runs in a dialog opened from the Cards statements section", () => {
  assert.doesNotMatch(dashboard, /"import"/);
  const statementsSection = dashboard.slice(
    dashboard.indexOf('className="panel statement-panel"'),
    dashboard.indexOf('className="dashboard-lower"'),
  );
  assert.equal(statementsSection.match(/onClick=\{openImport\}/g)?.length, 2);
  const dialog = dashboard.slice(dashboard.indexOf("{showImport && <div"), dashboard.indexOf("{deleteTarget && <div"));
  assert.match(dialog, /role="dialog" aria-modal="true"/);
  assert.match(dialog, /className="import-steps"/);
  assert.match(dialog, /<ReviewForm/);
});

test("loans live on their own /loans page while Budget keeps the synced loan allocations", () => {
  assert.doesNotMatch(component, /Loan Management/);
  assert.doesNotMatch(component, /<LoanManagement/);
  assert.doesNotMatch(component, /loan-management/);
  assert.match(component, /Budget Plan<\/button>/);
  assert.match(component, /Debt Snowball \/ Analytics<\/button>/);
  assert.match(component, /Synced from Loans/);
  assert.match(component, /loanAllocationForCategory/);
  assert.match(component, /loanActualForCategoryMonth/);
  assert.match(dashboard, /\{ id: "cards", title: "Cards", icon: CreditCard \},\r?\n    \{ id: "loans", title: "Loans", icon: Landmark \},\r?\n    \{ id: "groceries"/);
  assert.match(dashboard, /id === "loans" && activeLoanCount > 0 && <span className="nav-count"/);
  assert.match(dashboard, /<LoanManagement/);
  assert.match(dashboard, /loans: "\/loans"/);
  assert.match(loansRoute, /<DashboardRoute initialTab="loans"/);
  assert.match(loanManagement, /<h1>Loan Management<\/h1>/);
  assert.match(loanManagement, /Track active loan balances, durations, and recurring payment schedules\./);
  assert.match(loanManagement, /Add Loan/);
  for (const label of ["Total Loan Balance", "Monthly Obligation", "Paid This Month", "Remaining Due"]) {
    assert.match(loanManagement, new RegExp(`<span>${label}</span>`));
  }
  for (const label of ["Loan Name / Lender", "Total Loan Amount", "Duration &amp; Progress", "Payment Date", "Cutoff Assignment", "Monthly Amount", "Status"]) {
    assert.match(loanManagement, new RegExp(`<th>${label}</th>`));
  }
  assert.doesNotMatch(loanManagement, /<th>(Principal|Interest)/);
  assert.match(loanManagement, /1st Cutoff Only/);
  assert.match(loanManagement, /2nd Cutoff Only/);
  assert.match(loanManagement, /className=\{`loan-status-toggle \$\{paid \? "paid" : "scheduled"\}`\}/);
  assert.match(loanManagement, /View entire \$\{selectedLoan\.duration_months\}-month schedule/);
  assert.match(loanManagement, /Automatically sync monthly installment/);
  assert.match(styles, /\.loan-metric\.balance \{ background: var\(--sys-bg-elevated\); \}/);
  assert.match(styles, /\.loan-metric\.remaining > strong \{ color: var\(--sys-orange\); \}/);
  assert.match(styles, /\.mobile-nav \{[^}]*grid-auto-flow: column;/);
  assert.match(loanMigration, /create table public\.loans/);
  assert.match(loanMigration, /create table public\.loan_installments/);
  assert.match(loanMigration, /loans_sync_budget_allocations/);
  assert.match(loanMigration, /enable row level security/);
  assert.match(component, /aria-label=\{comparisonRows\.map/);
});

test("logging out asks for confirmation first", () => {
  assert.doesNotMatch(dashboard, /onClick=\{signOut\}|: signOut\}/);
  assert.match(dashboard, /aria-labelledby="sign-out-title"/);
  assert.match(dashboard, /onClick=\{\(\) => void confirmLogOut\(\)\}/);
});

test("one-time income is private, refreshes open budgets, and stays apart from recurring sources", () => {
  const migration = readFileSync("supabase/migrations/202612170002_one_time_income.sql", "utf8");
  const dialog = readFileSync("src/components/one-time-income.tsx", "utf8");
  assert.match(migration, /alter table public\.budget_one_time_income enable row level security/);
  assert.match(migration, /after insert or update or delete on public\.budget_one_time_income/);
  assert.match(migration, /new\.received_on > current_date \+ 1/);
  assert.match(dialog, /from\("budget_one_time_income"\)\.insert/);
  assert.match(dialog, /already assigned in your budget/);
  assert.doesNotMatch(dialog, /budget_income_sources/);
});

test("credit card artwork keeps its dark gradients in dark mode", () => {
  const styles = readFileSync("src/app/app.css", "utf8");
  for (const network of ["mastercard", "american-express"]) {
    // Literal gradients, not tokens: the card looks the same in both themes.
    assert.match(styles, new RegExp(`\\.card-visual\\.${network} \\{ background: linear-gradient\\(128deg,#[0-9a-f]{6},#[0-9a-f]{6}\\); \\}`));
  }
});

test("income summary cards keep their two-by-two order", () => {
  const labels = [...incomeManagement.matchAll(/className="loan-metric [a-z]+"><span>([^<]+)<\/span>/g)].map((match) => match[1]);
  assert.deepEqual(labels, ["Active Sources", "Recurring Monthly Income", "Starting Amounts", "One-time Income"]);
});

test("income form offers a starting amount only for sources saved with one", () => {
  assert.match(incomeManagement, /source\.id === incomeDraft\.id && source\.starting_amount_enabled/);
  assert.match(incomeManagement, /\{hasSavedStartingAmount && <label className="budget-active-toggle">/);
  assert.match(incomeManagement, /\{hasSavedStartingAmount && incomeDraft\.starting_amount_enabled && <label/);
});

test("Debt Snowball / Analytics tab plans payoff from loans and card statements", () => {
  const budgetModule = readFileSync("src/components/budget-module.tsx", "utf8");
  const analytics = readFileSync("src/components/debt-analytics.tsx", "utf8");
  const dashboard = readFileSync("src/components/dashboard.tsx", "utf8");
  assert.doesNotMatch(budgetModule, /coming soon/);
  assert.match(budgetModule, /budgetTab === "analytics" && <DebtAnalytics/);
  assert.match(budgetModule, /remainingFunds=\{displayRemaining\}/);
  assert.match(dashboard, /statements=\{statements\}/);
  assert.match(analytics, /comparePayoff\(debts, extra, startMonth\)/);
  assert.match(analytics, /Use my Remaining Funds/);
  assert.match(analytics, /useState\(""\)/);
  assert.match(analytics, /Saves the most/);
  assert.match(analytics, /without penalty/);
});

