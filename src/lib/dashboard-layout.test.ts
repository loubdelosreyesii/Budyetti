import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DASHBOARD_LAYOUT_STORAGE_KEY,
  dashboardLayoutsEqual,
  defaultDashboardLayout,
  moveDashboardTile,
  normalizeDashboardLayout,
  parseDashboardLayout,
  serializeDashboardLayout,
  setDashboardTileVisibility,
  visibleDashboardTiles,
} from "./dashboard-layout.ts";

const component = readFileSync("src/components/budget-module.tsx", "utf8");
const drawer = readFileSync("src/components/customize-dashboard-drawer.tsx", "utf8");

test("uses a versioned storage key and defaults to the original layout", () => {
  assert.equal(DASHBOARD_LAYOUT_STORAGE_KEY, "overview_dashboard_config_v1");
  const layout = defaultDashboardLayout();
  assert.equal(layout.density, "comfortable");
  assert.deepEqual(visibleDashboardTiles(layout, "summary"), ["available-income", "remaining-funds", "unallocated-income", "actual-spending"]);
  assert.deepEqual(visibleDashboardTiles(layout, "charts"), ["income-distribution", "budget-allocation", "income-vs-budget"]);
  assert.deepEqual(visibleDashboardTiles(layout, "breakdown"), ["cutoff-split", "starting-amount", "category-budget"]);
});

test("falls back to defaults for missing or malformed saved data", () => {
  assert.deepEqual(parseDashboardLayout(null), defaultDashboardLayout());
  assert.deepEqual(parseDashboardLayout("not json"), defaultDashboardLayout());
  assert.deepEqual(parseDashboardLayout("42"), defaultDashboardLayout());
  assert.deepEqual(parseDashboardLayout(JSON.stringify({ sections: { summary: "oops" } })), defaultDashboardLayout());
});

test("merges saved order with defaults, dropping unknown and duplicate tiles", () => {
  const layout = normalizeDashboardLayout({
    density: "compact",
    sections: {
      summary: [
        { id: "actual-spending", visible: false },
        { id: "retired-tile", visible: true },
        { id: "available-income", visible: true },
        { id: "actual-spending", visible: true },
        { id: "income-distribution", visible: true },
      ],
    },
  });
  assert.equal(layout.density, "compact");
  assert.deepEqual(layout.sections.summary, [
    { id: "actual-spending", visible: false },
    { id: "available-income", visible: true },
    { id: "remaining-funds", visible: true },
    { id: "unallocated-income", visible: true },
  ]);
  // A tile from another section is not moved across sections.
  assert.deepEqual(layout.sections.charts, defaultDashboardLayout().sections.charts);
});

test("a saved Allocated card becomes Remaining Funds in the same place", () => {
  const layout = normalizeDashboardLayout({
    sections: {
      summary: [
        { id: "actual-spending", visible: true },
        { id: "allocated-budget", visible: false },
        { id: "available-income", visible: true },
        { id: "unallocated-income", visible: true },
      ],
    },
  });
  assert.deepEqual(layout.sections.summary, [
    { id: "actual-spending", visible: true },
    { id: "remaining-funds", visible: false },
    { id: "available-income", visible: true },
    { id: "unallocated-income", visible: true },
  ]);
});

test("the Highlights section is on by default and added to layouts saved before it existed", () => {
  assert.deepEqual(visibleDashboardTiles(defaultDashboardLayout(), "highlights"), ["getting-started", "health-score", "insights"]);
  const saved = normalizeDashboardLayout({
    sections: { summary: [{ id: "available-income", visible: false }] },
  });
  assert.deepEqual(saved.sections.highlights, [
    { id: "getting-started", visible: true },
    { id: "health-score", visible: true },
    { id: "insights", visible: true },
  ]);
  const hidden = normalizeDashboardLayout({ sections: { highlights: [{ id: "insights", visible: false }] } });
  assert.deepEqual(visibleDashboardTiles(hidden, "highlights"), ["getting-started", "health-score"]);
});

test("toggles visibility and reorders within a section", () => {
  let layout = setDashboardTileVisibility(defaultDashboardLayout(), "charts", "budget-allocation", false);
  assert.deepEqual(visibleDashboardTiles(layout, "charts"), ["income-distribution", "income-vs-budget"]);
  layout = moveDashboardTile(layout, "charts", 2, 0);
  assert.deepEqual(layout.sections.charts.map((tile) => tile.id), ["income-vs-budget", "income-distribution", "budget-allocation"]);
  assert.equal(moveDashboardTile(layout, "charts", 0, 9), layout);
  assert.ok(dashboardLayoutsEqual(parseDashboardLayout(serializeDashboardLayout(layout)), layout));
});

test("dashboard renders sections from the layout and the drawer exposes accessible controls", () => {
  assert.match(component, /data-density=\{dashboardLayout\.density\}/);
  assert.match(component, /visibleDashboardTiles\(dashboardLayout, "summary"\)/);
  assert.match(component, /breakdownTiles\.length > 0 &&/);
  assert.match(component, /if \(!order\.length\) return null;/);
  assert.match(drawer, /Customize Dashboard/);
  assert.match(drawer, /role="switch"/);
  assert.match(drawer, /aria-checked=\{checked\}/);
  assert.match(drawer, /Reset to default/);
  assert.match(drawer, /Save Changes/);
  assert.match(drawer, /event\.key === "Escape"/);
});
