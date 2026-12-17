"use client";

import { Car, ChevronDown, CreditCard, Pencil, ShoppingBag, Trash2, Zap } from "lucide-react";
import { peso } from "@/lib/signup-plan";
import { categoryAllocated, categorySpent, type DemoCategory, type Horizon } from "./demo-data";
import { card, focusRing, muted } from "./ui";

const icons = { cards: CreditCard, car: Car, utilities: Zap, living: ShoppingBag };
const iconButton = `inline-flex size-10 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 ${muted} ${focusRing}`;

function status(allocated: number, spent: number) {
  if (allocated - spent < -0.004) return ["Over budget", "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"];
  if (allocated === 0 && spent === 0) return ["Not due this cutoff", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"];
  if (allocated > 0 && spent / allocated >= 0.85) return ["Nearly full", "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300"];
  return ["On track", "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"];
}

function Figure({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <span className={`block text-xs ${muted}`}>{label}</span>
      <b className={`block text-sm break-words tabular-nums ${strong ? "text-emerald-600 dark:text-emerald-400" : ""}`}>{value}</b>
    </div>
  );
}

export function CategoryCard({ category, horizon, open, onToggle, onMessage }: { category: DemoCategory; horizon: Horizon; open: boolean; onToggle: () => void; onMessage: (message: string) => void }) {
  const Icon = icons[category.id];
  const allocated = categoryAllocated(category, horizon);
  const spent = categorySpent(category, horizon);
  const [statusLabel, statusStyle] = status(allocated, spent);
  const detailsId = `category-${category.id}`;

  return (
    <article className={`${card} flex flex-col gap-3 p-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ color: category.color, background: `${category.color}1a` }}><Icon size={18} aria-hidden /></span>
        <div className="min-w-32 flex-1">
          <h3 className="font-bold">{category.name}</h3>
          <div className="mt-1 flex flex-wrap gap-1 text-xs">
            {category.tags.map((tag) => <span key={tag} className="hidden rounded-full bg-slate-100 px-2 py-0.5 @min-[520px]:inline dark:bg-slate-800">{tag}</span>)}
            <span className={`rounded-full px-2 py-0.5 ${statusStyle}`}>{statusLabel}</span>
          </div>
        </div>
        <div className="ml-auto flex">
          <button type="button" className={iconButton} aria-expanded={open} aria-controls={detailsId} aria-label={`${open ? "Collapse" : "Expand"} ${category.name} cutoff split`} onClick={onToggle}><ChevronDown size={18} className={open ? "rotate-180" : ""} aria-hidden /></button>
          <button type="button" className={iconButton} aria-label={`Edit ${category.name}`} onClick={() => onMessage(`In the app, Edit opens ${category.name}'s allocation, split mode and subcategories.`)}><Pencil size={16} aria-hidden /></button>
          <button type="button" className={iconButton} aria-label={`Delete ${category.name}`} onClick={() => onMessage(`In the app, Delete asks you to confirm before removing ${category.name}. This preview keeps it.`)}><Trash2 size={16} aria-hidden /></button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Figure label="Allocated" value={peso(allocated)} />
        <Figure label="Actual Spent" value={peso(spent)} />
        <Figure label="Remaining" value={peso(allocated - spent)} strong />
      </div>
      <div id={detailsId} hidden={!open} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
        <div className="grid grid-cols-3 gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
          <Figure label="1st Cutoff" value={peso(category.c1)} />
          <Figure label="2nd Cutoff" value={peso(category.c2)} />
          <Figure label="Split Mode" value={category.mode} />
        </div>
        <ul className="mt-2 space-y-1 text-sm">
          {category.items.map(([name, amount]) => <li key={name} className="flex justify-between gap-2"><span>{name}</span><b className="tabular-nums">{peso(amount)}</b></li>)}
        </ul>
      </div>
    </article>
  );
}
