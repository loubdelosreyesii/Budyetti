"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  DASHBOARD_LAYOUT_STORAGE_KEY,
  parseDashboardLayout,
  serializeDashboardLayout,
  type DashboardLayout,
} from "@/lib/dashboard-layout";

const listeners = new Set<() => void>();
// Used when localStorage is blocked (private mode, disabled site data), so a
// save still applies for the rest of the visit.
let memoryValue: string | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === DASHBOARD_LAYOUT_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot() {
  try {
    return window.localStorage.getItem(DASHBOARD_LAYOUT_STORAGE_KEY) ?? memoryValue;
  } catch {
    return memoryValue;
  }
}

// The server has no saved preferences, so it renders the default layout; the
// saved one is applied during hydration.
function getServerSnapshot() {
  return null;
}

/** The saved Overview dashboard layout, and a function that persists a new one. */
export function useDashboardLayout() {
  const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const layout = useMemo(() => parseDashboardLayout(raw), [raw]);
  const saveLayout = useCallback((next: DashboardLayout) => {
    const value = serializeDashboardLayout(next);
    memoryValue = value;
    try {
      window.localStorage.setItem(DASHBOARD_LAYOUT_STORAGE_KEY, value);
    } catch {
      // Kept in memory only.
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [layout, saveLayout] as const;
}
