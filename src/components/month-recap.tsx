"use client";

import { CircleAlert, CircleCheck, Lightbulb, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { HealthBreakdown, HealthRing } from "@/components/health-score";
import { SheetHeader } from "@/components/sheet-header";
import { money, monthName } from "@/lib/budget-format";
import type { HealthScore, Insight, MonthRecap } from "@/lib/insights";

const toneIcons = { good: CircleCheck, warn: TriangleAlert, bad: CircleAlert };

/** Recaps open by themselves once per month; this browser remembers which were shown. */
function recapSeenKey(account: string, month: string) {
  return `budyetti:recap-seen:${account}:${month}`;
}

export function recapSeen(account: string, month: string) {
  try {
    return window.localStorage.getItem(recapSeenKey(account, month)) === "1";
  } catch {
    // Without storage, do not open the recap on its own every visit.
    return true;
  }
}

export function markRecapSeen(account: string, month: string) {
  try {
    window.localStorage.setItem(recapSeenKey(account, month), "1");
  } catch {
    // The recap still opens; it may be offered again next visit.
  }
}

export function InsightsCard({ insights, hasPlan, onShowRecap }: {
  insights: Insight[];
  hasPlan: boolean;
  /** Opens last month's recap, when there is one. */
  onShowRecap?: () => void;
}) {
  return <section className="panel budget-highlight-card insights-card" aria-labelledby="insights-title">
    <div className="panel-heading">
      <div className="section-title"><Lightbulb size={17} /><h2 id="insights-title">Insights</h2></div>
      {onShowRecap && <button type="button" className="text-button" onClick={onShowRecap}>Last month&apos;s recap</button>}
    </div>
    {insights.length > 0
      ? <ul className="insight-list">{insights.map((insight) => {
          const Icon = toneIcons[insight.tone];
          return <li key={insight.key} className={insight.tone}><Icon size={16} aria-hidden="true" /><span>{insight.text}</span></li>;
        })}</ul>
      : <p className="budget-empty-copy">{hasPlan ? "Nothing needs your attention right now. Log expenses to keep insights fresh." : "Create this month's budget plan to get insights."}</p>}
  </section>;
}

export function MonthRecapSheet({ month, recap, health, currency, doneLabel = "Done", onClose }: {
  month: string;
  recap: MonthRecap;
  health: HealthScore | null;
  currency: string;
  doneLabel?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const kept = recap.leftover >= 0;
  const spentShare = recap.planned > 0 ? Math.min(100, recap.spent / recap.planned * 100) : recap.spent > 0 ? 100 : 0;
  const change = recap.biggestDecrease ?? recap.biggestIncrease;
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card budget-modal recap-sheet" role="dialog" aria-modal="true" aria-labelledby="recap-title">
      <SheetHeader titleId="recap-title" title={`${monthName(month)} recap`} description="How the month went." onCancel={onClose} cancelLabel="Close" done={{ label: doneLabel, onClick: onClose }} />
      <div className={`recap-hero ${kept ? "kept" : "over"}`}>
        <small>{kept ? "You kept" : "You overspent by"}</small>
        <strong>{money(Math.abs(recap.leftover), currency)}</strong>
        <span>{money(recap.spent, currency)} spent of {money(recap.income, currency)} income</span>
      </div>

      <div className="recap-section">
        <div className="recap-row"><span>Planned</span><strong>{money(recap.planned, currency)}</strong></div>
        <div className="recap-bar" role="img" aria-label={`Spent ${spentShare.toFixed(0)}% of the plan`}><i className={recap.spent > recap.planned ? "over" : undefined} style={{ width: `${spentShare}%` }} /></div>
        <div className="recap-row"><span>Spent</span><strong className={recap.spent > recap.planned ? "budget-over-limit" : undefined}>{money(recap.spent, currency)}</strong></div>
      </div>

      {recap.topCategories.length > 0 && <div className="recap-section">
        <h3>Top spending</h3>
        <ol className="recap-top">{recap.topCategories.map((row) => <li key={row.categoryId}><span>{row.name}</span><strong>{money(row.actual, currency)}</strong></li>)}</ol>
      </div>}

      <div className="recap-stats">
        {change && <div className="recap-stat">
          {change.change < 0 ? <TrendingDown size={18} aria-hidden="true" /> : <TrendingUp size={18} aria-hidden="true" />}
          <span><strong>{change.name}</strong> {change.percent === null ? `${change.change < 0 ? "down" : "up"} ${money(Math.abs(change.change), currency)}` : `${Math.round(Math.abs(change.percent))}% ${change.change < 0 ? "lower" : "higher"}`} than the month before</span>
        </div>}
        {recap.overBudget.length > 0 && <div className="recap-stat bad">
          <CircleAlert size={18} aria-hidden="true" />
          <span><strong>{recap.overBudget.length} {recap.overBudget.length === 1 ? "category" : "categories"}</strong> over budget{recap.overBudget[0] ? `, most of all ${recap.overBudget[0].name} (${money(recap.overBudget[0].overBy, currency)})` : ""}</span>
        </div>}
        {recap.debtPaid > 0 && <div className="recap-stat good">
          <CircleCheck size={18} aria-hidden="true" />
          <span><strong>{money(recap.debtPaid, currency)}</strong> paid toward cards and loans</span>
        </div>}
      </div>

      {health && <div className="recap-section">
        <h3>Budget health</h3>
        <div className="recap-health"><HealthRing score={health.score} size={64} /><strong>{health.grade}</strong></div>
        <HealthBreakdown health={health} />
      </div>}

      <div className="modal-actions sheet-desktop-only"><button type="button" className="button primary" onClick={onClose}>{doneLabel}</button></div>
    </section>
  </div>;
}
