"use client";

import { ChevronRight, HeartPulse } from "lucide-react";
import { useEffect, useState } from "react";
import { SheetHeader } from "@/components/sheet-header";
import type { HealthScore } from "@/lib/insights";

function tone(score: number) {
  if (score >= 80) return "good";
  if (score >= 40) return "warn";
  return "bad";
}

/** A ring gauge of the 0–100 score. */
export function HealthRing({ score, size = 72 }: { score: number; size?: number }) {
  const radius = 15.5;
  const circumference = 2 * Math.PI * radius;
  return <span className={`health-ring ${tone(score)}`} style={{ width: size, height: size }}>
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle className="health-ring-track" cx="18" cy="18" r={radius} />
      <circle className="health-ring-value" cx="18" cy="18" r={radius} strokeDasharray={`${circumference * score / 100} ${circumference}`} />
    </svg>
    <strong>{score}</strong>
  </span>;
}

export function HealthBreakdown({ health }: { health: HealthScore }) {
  return <>
    <ul className="health-parts">
      {health.parts.map((part) => <li key={part.key}>
        <span>{part.label}</span>
        <span className="health-part-bar" aria-hidden="true"><i className={tone(part.points / part.max * 100)} style={{ width: `${part.points / part.max * 100}%` }} /></span>
        <strong>{part.points}/{part.max}</strong>
      </li>)}
    </ul>
    {health.tips.length > 0 && <div className="health-tips"><h3>How to raise it</h3><ul>{health.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></div>}
  </>;
}

export function HealthScoreCard({ health }: { health: HealthScore | null }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return <section className="panel budget-highlight-card health-score-card" aria-labelledby="health-score-title">
    <div className="section-title"><HeartPulse size={17} /><h2 id="health-score-title">Budget health</h2></div>
    {health ? <button type="button" className="health-score-summary" onClick={() => setOpen(true)} aria-label={`Budget health ${health.score} out of 100, ${health.grade}. Show breakdown`}>
      <HealthRing score={health.score} />
      <span className="health-score-copy">
        <strong className={`health-grade ${tone(health.score)}`}>{health.grade}</strong>
        <small>{health.tips[0] ?? "Everything looks on track. Keep it up!"}</small>
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </button> : <p className="budget-empty-copy">Create this month&apos;s budget plan to see your score.</p>}

    {open && health && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="modal-card budget-modal health-sheet" role="dialog" aria-modal="true" aria-labelledby="health-sheet-title">
        <SheetHeader titleId="health-sheet-title" title="Budget health" description="How this month is going, out of 100." onCancel={() => setOpen(false)} cancelLabel="Close" done={{ label: "Done", onClick: () => setOpen(false) }} />
        <div className="health-sheet-hero"><HealthRing score={health.score} size={96} /><strong className={`health-grade ${tone(health.score)}`}>{health.grade}</strong></div>
        <HealthBreakdown health={health} />
      </section>
    </div>}
  </section>;
}
