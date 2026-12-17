"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import { minimumIncome, peso, schedules, signupHref, splits, type ScheduleKey, type SplitKey } from "@/lib/signup-plan";
import { CategoryCard } from "./category-card";
import { categories, categoryAllocated, horizonLabels, horizons } from "./demo-data";
import { useDemo } from "./demo-provider";
import { DonutPanel } from "./donut";
import { HorizonCard } from "./horizon-card";
import { SectionHeading } from "./section-heading";
import { card, container, focusRing, muted, outlineButton, primaryButton, section } from "./ui";

function Choice<Key extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: Key; options: Record<Key, { label: string }>; onChange: (value: Key) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className={`mb-1.5 text-xs font-medium ${muted}`}>{legend}</legend>
      <div className="flex flex-wrap gap-1 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(Object.keys(options) as Key[]).map((key) => (
          <label key={key} className="relative flex-1">
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} className="peer sr-only" />
            <span className="flex min-h-10 cursor-pointer items-center justify-center rounded-xl px-2 text-xs font-medium whitespace-nowrap sm:text-sm peer-checked:bg-white peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-emerald-600 dark:peer-checked:bg-slate-950">{options[key].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LiveTour() {
  const demo = useDemo();
  const { horizon, setHorizon, summaries, schedule, split, income } = demo;
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [showPaydays, setShowPaydays] = useState(true);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [openCategories, setOpenCategories] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = summaries[horizon];
  const unallocatedShare = current.income > 0 ? Math.max(0, (current.remaining / current.income) * 100) : 0;
  const spentShare = current.allocated > 0 ? (current.spent / current.allocated) * 100 : 0;

  function moveTab(event: React.KeyboardEvent, index: number) {
    const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? horizons.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const wrapped = (next + horizons.length) % horizons.length;
    setHorizon(horizons[wrapped]);
    tabs.current[wrapped]?.focus();
  }

  const tiles = [
    ["Available income", peso(current.income), horizon === "all" ? "1st + 2nd Cutoff combined" : `${horizon === "c1" ? splits[split].firstShare : 100 - splits[split].firstShare}% of monthly income`],
    ["Allocated", peso(current.allocated), `${current.rate.toFixed(1)}% planned`],
    ["Unallocated", peso(current.remaining), current.remaining >= 0 ? `${unallocatedShare.toFixed(1)}% still free` : `Over income by ${peso(-current.remaining)}`],
    ["Actual spending", peso(current.spent), `${spentShare.toFixed(1)}% of allocation used`],
  ];

  return (
    <section id="live-tour" aria-labelledby="tour-title" className={`${section} bg-slate-100 dark:bg-slate-900/40`}>
      <div className={container}>
        <SectionHeading id="tour-title" title="Try your own payday split.">
          Enter your income, pick your paydays and watch every figure follow.
        </SectionHeading>
        <div className="mb-4 flex justify-center gap-1" role="group" aria-label="Preview device">
          {(["desktop", "mobile"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={device === value} onClick={() => setDevice(value)} className={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-medium capitalize aria-pressed:bg-slate-900 aria-pressed:text-white dark:aria-pressed:bg-white dark:aria-pressed:text-slate-900 ${focusRing}`}>{value}</button>
          ))}
        </div>

        <div className={device === "mobile" ? "mx-auto max-w-sm overflow-hidden rounded-[2rem] border-4 border-slate-900 sm:border-8 dark:border-slate-700" : ""}>
          <div className={`@container flex flex-col gap-4 ${device === "mobile" ? "bg-white p-3 dark:bg-slate-900" : `${card} p-4 sm:p-6`}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex flex-wrap items-center gap-2 text-lg font-bold">Budget overview <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium dark:bg-slate-800">{schedules[schedule].label} paydays</span></p>
              <button type="button" className={outlineButton} aria-expanded={showPaydays} aria-controls="payday-panel" onClick={() => setShowPaydays((value) => !value)}><CalendarDays size={16} aria-hidden /> Manage Paydays</button>
            </div>

            <div id="payday-panel" hidden={!showPaydays} className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-950">
              <div className="grid gap-4 @min-[720px]:grid-cols-3">
                <div className="min-w-0">
                  <label htmlFor="demo-income" className={`mb-1.5 block text-xs font-medium ${muted}`}>Monthly available income (₱)</label>
                  <input id="demo-income" type="number" inputMode="decimal" min={minimumIncome} step="0.01" value={demo.incomeInput} onChange={(event) => demo.changeIncome(event.target.value)} aria-invalid={!demo.incomeValid} aria-describedby={demo.incomeValid ? undefined : "demo-income-error"} className="min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base tabular-nums focus:border-emerald-600 focus:outline-2 focus:outline-emerald-600 dark:border-slate-700 dark:bg-slate-900" />
                </div>
                <Choice<ScheduleKey> legend="Payday schedule" name="demo-schedule" value={schedule} options={schedules} onChange={demo.setSchedule} />
                <Choice<SplitKey> legend="Split, 1st / 2nd cutoff" name="demo-split" value={split} options={splits} onChange={demo.setSplit} />
              </div>
              {!demo.incomeValid && <p id="demo-income-error" role="alert" className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">Enter a monthly income from {peso(minimumIncome)} to ₱100,000,000.00 to calculate the cutoff split.</p>}
              <button type="button" className={`mt-3 min-h-10 cursor-pointer rounded-full px-3 text-sm font-medium underline ${muted} ${focusRing}`} onClick={demo.reset}>Reset defaults</button>
            </div>

            <div role="tablist" aria-label="Budget horizon" className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
              {horizons.map((key, index) => (
                <button key={key} ref={(element) => { tabs.current[index] = element; }} type="button" role="tab" id={`tab-${key}`} aria-selected={horizon === key} aria-controls="horizon-panel" tabIndex={horizon === key ? 0 : -1} onClick={() => setHorizon(key)} onKeyDown={(event) => moveTab(event, index)} className={`min-h-10 flex-1 cursor-pointer rounded-xl px-3 text-sm font-medium whitespace-nowrap aria-selected:bg-white aria-selected:shadow-sm dark:aria-selected:bg-slate-950 ${focusRing}`}>{horizonLabels[key]}</button>
              ))}
            </div>

            <div id="horizon-panel" role="tabpanel" aria-labelledby={`tab-${horizon}`} className="flex min-w-0 flex-col gap-4">
              <div className="grid gap-3 @min-[560px]:grid-cols-2">
                {(["c1", "c2"] as const).map((key) => <HorizonCard key={key} summary={summaries[key]} active={horizon === key} onSelect={() => setHorizon(key)} />)}
              </div>
              <div className="grid grid-cols-1 gap-2 @min-[320px]:grid-cols-2 @min-[760px]:grid-cols-4">
                {tiles.map(([label, value, note]) => (
                  <div key={label} className="min-w-0 rounded-2xl bg-slate-50 p-3 dark:bg-slate-950">
                    <span className={`block text-xs font-medium ${muted}`}>{label}</span>
                    <b className={`block text-lg break-words tabular-nums ${label === "Unallocated" ? current.remaining < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400" : ""}`}>{value}</b>
                    <span className={`block text-xs ${muted}`}>{note}</span>
                  </div>
                ))}
              </div>
              <div className="grid gap-3 @min-[760px]:grid-cols-2">
                <DonutPanel title="Income distribution" subtitle={current.label} center={`${current.rate.toFixed(1)}%`} caption="allocated" total={current.income} slices={[{ name: "Allocated", value: current.allocated, color: "#1f8a66" }, { name: "Unallocated", value: Math.max(0, current.remaining), color: "#94a3b8" }]} />
                <DonutPanel title="Budget allocation" subtitle={`${current.label} by category`} center={`₱${(current.allocated / 1000).toFixed(1)}k`} caption={`${categories.length} categories`} total={current.allocated} slices={categories.map((category) => ({ name: category.name, value: categoryAllocated(category, horizon), color: category.color }))} />
              </div>
              <button type="button" className={`min-h-10 cursor-pointer self-center rounded-full px-3 text-sm font-semibold text-emerald-700 underline dark:text-emerald-400 ${focusRing}`} aria-expanded={showBreakdown} aria-controls="breakdown" onClick={() => setShowBreakdown((value) => !value)}>{showBreakdown ? "Hide breakdown" : "Show breakdown"}</button>
              <div id="breakdown" hidden={!showBreakdown} className="relative max-w-full overflow-x-auto rounded-2xl bg-slate-50 dark:bg-slate-950" tabIndex={0} role="region" aria-label="Category breakdown">
                <table className="w-full text-sm whitespace-nowrap tabular-nums">
                  <thead><tr className={`text-xs ${muted}`}>{["Category", "Split mode", "1st Cutoff", "2nd Cutoff", "Allocated", "Spent", "Remaining"].map((heading, index) => <th key={heading} scope="col" className={`px-3 py-2 font-medium ${index < 2 ? "text-left" : "text-right"}`}>{heading}</th>)}</tr></thead>
                  <tbody>{categories.map((category) => (
                    <tr key={category.id} className="border-t border-slate-200 dark:border-slate-800">
                      <th scope="row" className="px-3 py-2 text-left">{category.name}</th>
                      <td className="px-3 py-2">{category.mode}</td>
                      {[category.c1, category.c2, category.c1 + category.c2, category.spent1 + category.spent2, category.c1 + category.c2 - category.spent1 - category.spent2].map((amount, index) => <td key={index} className="px-3 py-2 text-right">{peso(amount)}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="flex flex-col gap-2">
                {categories.map((category) => <CategoryCard key={category.id} category={category} horizon={horizon} open={openCategories.includes(category.id)} onToggle={() => setOpenCategories((open) => open.includes(category.id) ? open.filter((id) => id !== category.id) : [...open, category.id])} onMessage={setMessage} />)}
              </div>
              <p className={`min-h-5 text-sm ${muted}`} aria-live="polite">{message}</p>
            </div>

            <div className="border-t border-slate-200 pt-4 text-center dark:border-slate-800">
              <Link href={signupHref({ income, schedule, split })} className={`${primaryButton} w-full`}>Save my {peso(income)} plan to my account <ArrowRight size={16} aria-hidden /></Link>
              <p className={`mt-2 text-xs ${muted}`}>{schedules[schedule].label} paydays, {splits[split].label} split</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
