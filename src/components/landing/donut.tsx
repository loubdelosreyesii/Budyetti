import { peso } from "@/lib/signup-plan";
import { muted } from "./ui";

export type Slice = { name: string; value: number; color: string };

export function DonutPanel({ title, subtitle, center, caption, slices, total }: { title: string; subtitle: string; center: string; caption: string; slices: Slice[]; total: number }) {
  const circumference = 2 * Math.PI * 46;
  const sum = slices.reduce((value, slice) => value + Math.max(0, slice.value), 0);
  const length = (value: number) => (sum > 0 ? (Math.max(0, value) / sum) * circumference : 0);
  const arcs = slices.map((slice, index) => ({
    ...slice,
    length: length(slice.value),
    offset: slices.slice(0, index).reduce((value, item) => value + length(item.value), 0),
  }));

  return (
    <div className="@container rounded-2xl bg-slate-50 p-4 dark:bg-slate-950">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">{title}</h3>
        <span className={`text-xs ${muted}`}>{subtitle}</span>
      </div>
      <div className="flex flex-col items-center gap-4 @min-[360px]:flex-row">
        <div className="relative size-32 shrink-0">
          <svg viewBox="0 0 120 120" className="size-full" aria-hidden>
            <circle cx="60" cy="60" r="46" fill="none" strokeWidth="14" className="stroke-slate-200 dark:stroke-slate-800" />
            {arcs.map((arc) => <circle key={arc.name} cx="60" cy="60" r="46" fill="none" stroke={arc.color} strokeWidth="14" strokeDasharray={`${arc.length} ${circumference}`} strokeDashoffset={-arc.offset} transform="rotate(-90 60 60)" />)}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <b className="text-lg">{center}</b>
            <span className={`text-xs ${muted}`}>{caption}</span>
          </div>
        </div>
        <ul className="w-full min-w-0 flex-1 divide-y divide-slate-200 text-sm dark:divide-slate-800">
          {slices.map((slice) => (
            <li key={slice.name} className="flex flex-wrap items-center justify-between gap-x-2 py-1.5">
              <span className="flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ background: slice.color }} />{slice.name}</span>
              <span className="ml-auto whitespace-nowrap tabular-nums"><b>{peso(slice.value)}</b> <span className={muted}>{(total > 0 ? (slice.value / total) * 100 : 0).toFixed(1)}%</span></span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
