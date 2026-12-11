import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const component = readFileSync("src/components/budget-module.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");
const migration = readFileSync("supabase/migrations/202612080001_budget_subcategories.sql", "utf8");
const compatibilityMigration = readFileSync("supabase/migrations/202612080002_budget_subcategory_save_compat.sql", "utf8");
const deleteCompatibilityMigration = readFileSync("supabase/migrations/202612080003_budget_category_delete_compat.sql", "utf8");
const deleteFixMigration = readFileSync("supabase/migrations/202612080004_budget_category_delete_fix.sql", "utf8");
const removeDeleteGuardMigration = readFileSync("supabase/migrations/202612080005_remove_system_category_delete_guard.sql", "utf8");
const dashboard = readFileSync("src/components/dashboard.tsx", "utf8");

test("category budget exposes accessible table and expandable card controls", () => {
  assert.match(component, /<table className="budget-category-table">/);
  assert.match(component, /<caption className="sr-only">/);
  assert.match(component, /<th scope="col">Category \/ Subcategory<\/th>/);
  assert.match(component, /aria-expanded=\{expandedCategories\.has\(category\.id\)\}/);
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
  assert.match(component, /Actual Allocation/);
  assert.match(component, /Synced from Cards/);
  assert.match(component, /Credit card actuals update automatically from payments dated within the selected budget period\./);
  assert.match(component, /budyetti:budget-actuals:/);
  assert.match(component, /saveActualAllocation\(subcategory\.id\)/);
  assert.match(component, /saveActualAllocation\(category\.id\)/);
  assert.match(component, /!hasSubcategories && !autoTracked/);
  assert.match(component, /From subcategories/);
  assert.match(component, /budget-calculated-value/);
  assert.match(component, /calculatedFromSubcategories && <span className="budget-subcategory-badge">/);
  assert.match(component, /calculatedFromSubcategories\s+\? <span className="budget-calculated-value">/);
  assert.match(component, /additionalChildAllocations: category\.system_key === "credit_cards"\s+\? activeCards\.map/);
  assert.match(component, /additionalChildActualAllocations: syncedCardActuals/);
  assert.match(component, /Edit subcategory amounts to update the \{category\.name\} totals\./);
  assert.match(component, /aria-label=\{`Edit \$\{subcategory\.name\} allocation`\}/);
  assert.match(component, /setSubcategoryDraftState\(\{\s*month: selectedMonth,\s*values: subcategoryDrafts\.map/);
  assert.match(component, /role="alert"/);
  assert.match(component, /role="alertdialog"/);
  assert.match(component, /event\.key !== "Tab"/);
  assert.match(component, /requestAnimationFrame/);
});

test("category budget includes stacked mobile cards and visible save state", () => {
  assert.ok(
    component.indexOf('className="budget-summary-grid"') <
      component.indexOf('className="budget-charts-grid"') &&
      component.indexOf('className="budget-charts-grid"') <
      component.indexOf('className="budget-main-grid"'),
  );
  assert.match(styles, /@media \(max-width: 700px\)/);
  assert.match(styles, /grid-template-areas: "category status" "allocated actual" "remaining actions"/);
  assert.match(styles, /budget-subcategory-row/);
  assert.match(styles, /budget-subcategory-badge/);
  assert.match(styles, /budget-calculated-value/);
  assert.match(styles, /budget-active-toggle input\[type="checkbox"\] \{ width: 15px; min-width: 15px; height: 15px; margin: 0; padding: 0;/);
  assert.match(styles, /min-height: 44px/);
  assert.match(component, /Unsaved Changes/);
  assert.match(component, /Discard Changes/);
  assert.match(component, /Save Monthly Plan/);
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
