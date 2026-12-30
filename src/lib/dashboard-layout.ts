// Overview dashboard layout preferences: which tiles show, their order within
// each section, and the spacing density. Kept free of React so it can be tested
// with `node --test`.

export const DASHBOARD_LAYOUT_STORAGE_KEY = "overview_dashboard_config_v1";

export type DashboardDensity = "comfortable" | "compact";
export type DashboardSectionId = "highlights" | "summary" | "charts" | "breakdown";

export type DashboardTileId =
  | "getting-started"
  | "health-score"
  | "insights"
  | "available-income"
  | "remaining-funds"
  | "unallocated-income"
  | "actual-spending"
  | "income-distribution"
  | "budget-allocation"
  | "income-vs-budget"
  | "category-budget"
  | "cutoff-split"
  | "starting-amount";

export type DashboardTilePreference = { id: DashboardTileId; visible: boolean };

export type DashboardLayout = {
  version: 1;
  density: DashboardDensity;
  sections: Record<DashboardSectionId, DashboardTilePreference[]>;
};

export const DASHBOARD_SECTIONS: { id: DashboardSectionId; label: string }[] = [
  { id: "highlights", label: "Highlights" },
  { id: "summary", label: "Summary Cards" },
  { id: "charts", label: "Charts & Analytics" },
  { id: "breakdown", label: "Detailed Breakdown" },
];

export const DASHBOARD_TILE_LABELS: Record<DashboardTileId, string> = {
  "getting-started": "Getting Started Checklist",
  "health-score": "Budget Health Score",
  insights: "Insights",
  "available-income": "Available Income",
  "remaining-funds": "Remaining Funds",
  "unallocated-income": "Unallocated Income",
  "actual-spending": "Actual Spending",
  "income-distribution": "Income Distribution",
  "budget-allocation": "Budget Allocation",
  "income-vs-budget": "Income vs Budget",
  "category-budget": "Category Budget Cards",
  "cutoff-split": "Cutoff Split Breakdown",
  "starting-amount": "Starting Amount Behavior",
};

// Default order follows the dashboard's original layout, so the first visit
// looks exactly as it did before preferences existed.
const DEFAULT_ORDER: Record<DashboardSectionId, DashboardTileId[]> = {
  highlights: ["getting-started", "health-score", "insights"],
  summary: ["available-income", "remaining-funds", "unallocated-income", "actual-spending"],
  charts: ["income-distribution", "budget-allocation", "income-vs-budget"],
  breakdown: ["cutoff-split", "starting-amount", "category-budget"],
};

export function defaultDashboardLayout(): DashboardLayout {
  return {
    version: 1,
    density: "comfortable",
    sections: {
      highlights: DEFAULT_ORDER.highlights.map((id) => ({ id, visible: true })),
      summary: DEFAULT_ORDER.summary.map((id) => ({ id, visible: true })),
      charts: DEFAULT_ORDER.charts.map((id) => ({ id, visible: true })),
      breakdown: DEFAULT_ORDER.breakdown.map((id) => ({ id, visible: true })),
    },
  };
}

/**
 * Merges saved preferences with the defaults: unknown or duplicate tiles are
 * dropped, tiles added since the preferences were saved are appended visible,
 * and anything malformed falls back to the default.
 */
export function normalizeDashboardLayout(value: unknown): DashboardLayout {
  const defaults = defaultDashboardLayout();
  if (!value || typeof value !== "object") return defaults;
  const saved = value as { density?: unknown; sections?: unknown };
  const savedSections = saved.sections && typeof saved.sections === "object"
    ? saved.sections as Record<string, unknown>
    : {};
  const sections = {} as DashboardLayout["sections"];
  for (const { id: sectionId } of DASHBOARD_SECTIONS) {
    const known = DEFAULT_ORDER[sectionId];
    const rows = Array.isArray(savedSections[sectionId]) ? savedSections[sectionId] as unknown[] : [];
    const seen = new Set<DashboardTileId>();
    const merged: DashboardTilePreference[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const { id: savedId, visible } = row as { id?: unknown; visible?: unknown };
      // The Allocated card was replaced by Remaining Funds: keep its place and visibility.
      const id = savedId === "allocated-budget" ? "remaining-funds" : savedId;
      if (typeof id !== "string" || !known.includes(id as DashboardTileId) || seen.has(id as DashboardTileId)) continue;
      seen.add(id as DashboardTileId);
      merged.push({ id: id as DashboardTileId, visible: visible !== false });
    }
    for (const id of known) if (!seen.has(id)) merged.push({ id, visible: true });
    sections[sectionId] = merged;
  }
  return { version: 1, density: saved.density === "compact" ? "compact" : "comfortable", sections };
}

export function parseDashboardLayout(raw: string | null): DashboardLayout {
  if (!raw) return defaultDashboardLayout();
  try {
    return normalizeDashboardLayout(JSON.parse(raw));
  } catch {
    return defaultDashboardLayout();
  }
}

export function serializeDashboardLayout(layout: DashboardLayout) {
  return JSON.stringify(normalizeDashboardLayout(layout));
}

export function setDashboardTileVisibility(layout: DashboardLayout, section: DashboardSectionId, id: DashboardTileId, visible: boolean): DashboardLayout {
  return {
    ...layout,
    sections: { ...layout.sections, [section]: layout.sections[section].map((tile) => tile.id === id ? { ...tile, visible } : tile) },
  };
}

/** Moves the tile at `from` so it ends up at index `to` of the same section. */
export function moveDashboardTile(layout: DashboardLayout, section: DashboardSectionId, from: number, to: number): DashboardLayout {
  const tiles = layout.sections[section];
  if (from === to || from < 0 || from >= tiles.length || to < 0 || to >= tiles.length) return layout;
  const next = [...tiles];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return { ...layout, sections: { ...layout.sections, [section]: next } };
}

/** Ids of the visible tiles of a section, in the chosen order. */
export function visibleDashboardTiles(layout: DashboardLayout, section: DashboardSectionId): DashboardTileId[] {
  return layout.sections[section].filter((tile) => tile.visible).map((tile) => tile.id);
}

export function dashboardLayoutsEqual(a: DashboardLayout, b: DashboardLayout) {
  return serializeDashboardLayout(a) === serializeDashboardLayout(b);
}
