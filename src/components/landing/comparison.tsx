import { Check, X } from "lucide-react";
import { SectionHeading } from "./section-heading";
import { card, container, muted, section } from "./ui";

const columns = [
  { title: "Spreadsheets & Notes", highlighted: false, points: ["Manual math", "Easily forgotten between cutoffs", "Messy mobile editing", "No live grocery sync"] },
  { title: "Foreign Budget Apps (such as YNAB)", highlighted: false, points: ["Designed around US monthly and weekly cycles", "Subscriptions priced in USD", "Not designed around 15th and 30th splits"] },
  { title: "Budyetti", highlighted: true, points: ["Automatic 1st and 2nd cutoff splits", "Built for ₱ and local payday schedules", "Free shared grocery codes", "Zero bank passwords needed"] },
];

export function Comparison() {
  return (
    <section id="why-budyetti" aria-labelledby="why-title" className={`${section} bg-slate-100 dark:bg-slate-900/40`}>
      <div className={container}>
        <SectionHeading id="why-title" title="Why Budyetti Fits Your Cutoff Routine Better" />
        <div className="grid gap-4 md:grid-cols-3">
          {columns.map(({ title, highlighted, points }) => (
            <div key={title} className={highlighted ? "rounded-2xl border-2 border-emerald-600 bg-emerald-50 p-5 dark:bg-emerald-950" : `${card} p-5`}>
              <h3 className="text-lg font-bold">{title}</h3>
              <ul className="mt-4 space-y-3 text-sm">
                {points.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    {highlighted
                      ? <Check size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Advantage:" />
                      : <X size={18} className={`shrink-0 ${muted}`} aria-label="Drawback:" />}
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
