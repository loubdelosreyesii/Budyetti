"use client";

import {
  CalendarSync,
  ChartBar,
  ChartColumn,
  ChartPie,
  PiggyBank,
  Donut,
  GripVertical,
  HeartPulse,
  Lightbulb,
  ListChecks,
  LayoutGrid,
  LayoutList,
  ListTree,
  ReceiptText,
  RotateCcw,
  Rows3,
  Scale,
  Settings2,
  Sparkles,
  Split,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  DASHBOARD_SECTIONS,
  DASHBOARD_TILE_LABELS,
  moveDashboardTile,
  setDashboardTileVisibility,
  type DashboardLayout,
  type DashboardSectionId,
  type DashboardTileId,
  type DashboardTilePreference,
} from "@/lib/dashboard-layout";

const TILE_ICONS: Record<DashboardTileId, typeof WalletCards> = {
  "getting-started": ListChecks,
  "health-score": HeartPulse,
  insights: Lightbulb,
  "available-income": WalletCards,
  "remaining-funds": PiggyBank,
  "unallocated-income": Scale,
  "actual-spending": ReceiptText,
  "income-distribution": ChartPie,
  "budget-allocation": Donut,
  "income-vs-budget": ChartBar,
  "category-budget": LayoutList,
  "cutoff-split": Split,
  "starting-amount": CalendarSync,
};

const SECTION_ICONS: Record<DashboardSectionId, typeof WalletCards> = {
  highlights: Sparkles,
  summary: LayoutGrid,
  charts: ChartColumn,
  breakdown: ListTree,
};

// Matches the drawer's slide-out animation in app.css.
const CLOSE_ANIMATION_MS = 200;

/** The "Customize View" toolbar button. */
export function CustomizeViewButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return <button type="button" className={`button secondary small customize-view-button${open ? " active" : ""}`} aria-haspopup="dialog" aria-expanded={open} onClick={onClick}>
    <Settings2 size={14} aria-hidden="true" /> Customize View
  </button>;
}

export function CustomizeDashboardDrawer({
  open,
  layout,
  onChange,
  onSave,
  onReset,
  onClose,
}: {
  open: boolean;
  /** The draft being edited; the dashboard previews it while the drawer is open. */
  layout: DashboardLayout;
  onChange: (layout: DashboardLayout) => void;
  onSave: () => void;
  onReset: () => void;
  /** Closes without saving. */
  onClose: () => void;
}) {
  // Stays mounted briefly after closing so the slide-out can play.
  const [rendered, setRendered] = useState(open);
  if (open && !rendered) setRendered(true);
  const [announcement, setAnnouncement] = useState("");
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (open || !rendered) return;
    const timer = window.setTimeout(() => setRendered(false), CLOSE_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;
      const focusable = [...drawerRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), [tabindex]:not([tabindex='-1'])")];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previous?.focus();
    };
  }, [open]);

  if (!rendered) return null;
  const compact = layout.density === "compact";

  return <div className={`customize-backdrop${open ? "" : " is-closing"}`} role="presentation" onMouseDown={(event) => { if (open && event.target === event.currentTarget) onClose(); }}>
    <aside ref={drawerRef} className="customize-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="customize-header">
        <span className="customize-header-icon" aria-hidden="true"><Settings2 size={18} /></span>
        <div>
          <h2 id={titleId}>Customize Dashboard</h2>
          <p>Show/hide tiles and adjust layout density.</p>
        </div>
        <button ref={closeButtonRef} className="icon-button" type="button" onClick={onClose} aria-label="Close without saving"><X size={18} /></button>
      </header>

      <div className="customize-body">
        <section className="customize-section" aria-labelledby={`${titleId}-density`}>
          <h3 id={`${titleId}-density`}>View density</h3>
          <div className="customize-card">
            <div className="customize-row customize-density-row">
              <span className="customize-row-icon" aria-hidden="true"><Rows3 size={16} /></span>
              <span className="customize-row-copy">
                <span className="customize-row-title" id={`${titleId}-compact`}>Compact View {compact && <span className="customize-active-pill">Active</span>}</span>
                <small>Reduces card padding &amp; margins for higher density</small>
              </span>
              <ToggleSwitch
                checked={compact}
                labelledBy={`${titleId}-compact`}
                onChange={(checked) => onChange({ ...layout, density: checked ? "compact" : "comfortable" })}
              />
            </div>
          </div>
        </section>

        <section className="customize-section" aria-labelledby={`${titleId}-tiles`}>
          <h3 id={`${titleId}-tiles`}>Tiles &amp; modules</h3>
          {DASHBOARD_SECTIONS.map((section) => <TileGroup
            key={section.id}
            section={section.id}
            label={section.label}
            tiles={layout.sections[section.id]}
            onToggle={(id, visible) => onChange(setDashboardTileVisibility(layout, section.id, id, visible))}
            onMove={(from, to) => {
              onChange(moveDashboardTile(layout, section.id, from, to));
              const tile = layout.sections[section.id][from];
              setAnnouncement(`${DASHBOARD_TILE_LABELS[tile.id]} moved to position ${to + 1} of ${layout.sections[section.id].length} in ${section.label}.`);
            }}
          />)}
        </section>
      </div>

      <footer className="customize-footer">
        <button type="button" className="button secondary" onClick={onReset}><RotateCcw size={14} aria-hidden="true" /> Reset to default</button>
        <button type="button" className="button primary" onClick={onSave}>Save Changes</button>
      </footer>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    </aside>
  </div>;
}

function ToggleSwitch({ checked, label, labelledBy, onChange }: { checked: boolean; label?: string; labelledBy?: string; onChange: (checked: boolean) => void }) {
  return <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    aria-labelledby={label ? undefined : labelledBy}
    className={`customize-switch${checked ? " checked" : ""}`}
    onClick={() => onChange(!checked)}
  ><span aria-hidden="true" /></button>;
}

type DragState = {
  from: number;
  to: number;
  offset: number;
  startY: number;
  pointerId: number;
  /** Row positions relative to the list, measured when the drag starts. */
  rows: { top: number; height: number }[];
  gap: number;
};

function TileGroup({
  section,
  label,
  tiles,
  onToggle,
  onMove,
}: {
  section: DashboardSectionId;
  label: string;
  tiles: DashboardTilePreference[];
  onToggle: (id: DashboardTileId, visible: boolean) => void;
  onMove: (from: number, to: number) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const SectionIcon = SECTION_ICONS[section];
  const shown = tiles.filter((tile) => tile.visible).length;

  function focusHandle(id: DashboardTileId) {
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-tile-handle="${id}"]`)?.focus());
  }

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (event.button !== 0 || !listRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const listTop = listRef.current.getBoundingClientRect().top;
    const rows = [...listRef.current.children].map((row) => {
      const rect = row.getBoundingClientRect();
      return { top: rect.top - listTop, height: rect.height };
    });
    const gap = rows.length > 1 ? Math.max(0, rows[1].top - rows[0].top - rows[0].height) : 0;
    setDrag({ from: index, to: index, offset: 0, startY: event.clientY, pointerId: event.pointerId, rows, gap });
  }

  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const offset = event.clientY - drag.startY;
    const dragged = drag.rows[drag.from];
    const center = dragged.top + dragged.height / 2 + offset;
    let to = drag.from;
    drag.rows.forEach((row, index) => {
      const middle = row.top + row.height / 2;
      if (index < drag.from && center < middle) to = Math.min(to, index);
      if (index > drag.from && center > middle) to = Math.max(to, index);
    });
    setDrag({ ...drag, offset, to });
  }

  function endDrag(event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!cancelled && drag.to !== drag.from) {
      onMove(drag.from, drag.to);
      focusHandle(tiles[drag.from].id);
    }
    setDrag(null);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const target = event.key === "ArrowUp" ? index - 1
      : event.key === "ArrowDown" ? index + 1
        : event.key === "Home" ? 0
          : event.key === "End" ? tiles.length - 1
            : null;
    if (target === null) return;
    event.preventDefault();
    if (target < 0 || target >= tiles.length || target === index) return;
    onMove(index, target);
    focusHandle(tiles[index].id);
  }

  function rowShift(index: number) {
    if (!drag || index === drag.from) return 0;
    const space = drag.rows[drag.from].height + drag.gap;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -space;
    if (drag.to < drag.from && index >= drag.to && index < drag.from) return space;
    return 0;
  }

  // Where the dragged row will land, shown as a dashed slot.
  const dropSlot = drag && drag.to !== drag.from
    ? drag.to < drag.from
      ? drag.rows[drag.to].top
      : drag.rows[drag.to].top + drag.rows[drag.to].height - drag.rows[drag.from].height
    : null;

  return <div className="customize-card customize-tile-group">
    <div className="customize-group-heading">
      <span><SectionIcon size={14} aria-hidden="true" /> {label}</span>
      <small>{shown} of {tiles.length} shown</small>
    </div>
    <ol ref={listRef} className={`customize-tile-list${drag ? " is-dragging" : ""}`} aria-label={`${label} tiles`}>
      {tiles.map((tile, index) => {
        const Icon = TILE_ICONS[tile.id];
        const name = DASHBOARD_TILE_LABELS[tile.id];
        const isDragged = drag?.from === index;
        const shift = isDragged ? drag.offset : rowShift(index);
        return <li
          key={tile.id}
          className={`customize-row customize-tile-row${tile.visible ? "" : " is-hidden"}${isDragged ? " is-dragged" : ""}`}
          style={shift ? { transform: `translateY(${shift}px)` } : undefined}
        >
          <span className="customize-row-icon" aria-hidden="true"><Icon size={16} /></span>
          <span className="customize-row-copy"><span className="customize-row-title">{name}</span></span>
          <ToggleSwitch checked={tile.visible} label={`Show ${name}`} onChange={(visible) => onToggle(tile.id, visible)} />
          <button
            type="button"
            className="customize-drag-handle"
            data-tile-handle={tile.id}
            aria-label={`Reorder ${name}, position ${index + 1} of ${tiles.length}. Drag, or use the arrow keys.`}
            aria-roledescription="drag handle"
            onPointerDown={(event) => startDrag(event, index)}
            onPointerMove={moveDrag}
            onPointerUp={(event) => endDrag(event)}
            onPointerCancel={(event) => endDrag(event, true)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          ><GripVertical size={16} aria-hidden="true" /></button>
        </li>;
      })}
      {dropSlot !== null && drag && <li className="customize-drop-slot" aria-hidden="true" style={{ top: dropSlot, height: drag.rows[drag.from].height }} />}
    </ol>
  </div>;
}
