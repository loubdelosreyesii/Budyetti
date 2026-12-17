import { peso } from "@/lib/signup-plan";
import type { Summary } from "./demo-data";
import { focusRing, muted } from "./ui";

export function HorizonCard({ summary, active = false, badge, onSelect }: { summary: Summary; active?: boolean; badge?: string; onSelect: () => void }) {
  const over = summary.remaining < 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex h-full w-full cursor-pointer flex-col gap-3 rounded-2xl border p-5 text-left transition-colors ${focusRing} ${active ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950" : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-600"}`}
    >
      {badge && <span className="self-start rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">{badge}</span>}
      <span className="text-lg font-bold">{summary.label}</span>
      <span className="flex flex-col gap-1.5">
        <span className={`text-sm font-medium ${muted}`}>{summary.rate.toFixed(1)}% allocated</span>
        <span className="block h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden>
          <span className={`block h-full rounded-full ${over ? "bg-red-600" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, summary.rate)}%` }} />
        </span>
      </span>
      <span className="flex flex-col">
        <span className={`text-xs ${muted}`}>{over ? "Over by" : "Remaining, safe to spend"}</span>
        <span className={`text-2xl font-bold tabular-nums ${over ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>{peso(Math.abs(summary.remaining))}</span>
      </span>
      <span className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
        <span><span className={muted}>{summary.horizon === "all" ? "Available " : "Income "}</span><b className="tabular-nums">{peso(summary.income)}</b></span>
        <span><span className={muted}>Allocated </span><b className="tabular-nums">{peso(summary.allocated)}</b></span>
      </span>
    </button>
  );
}
