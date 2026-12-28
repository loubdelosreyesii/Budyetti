"use client";

import { CalendarCheck, CreditCard, HandCoins, Landmark, Percent, TrendingDown } from "lucide-react";
import { useMemo, useState, type ComponentType } from "react";
import type { CardsPayment, CardsStatement } from "@/lib/cards";
import type { Database } from "@/lib/database.types";
import { money, monthName } from "@/lib/budget-format";
import { comparePayoff, debtsFromData, type Debt, type PayoffComparison } from "@/lib/debt-payoff";
import type { Loan, LoanInstallment } from "@/lib/loans";

type CreditCard = Database["public"]["Tables"]["credit_cards"]["Row"];
type Strategy = "snowball" | "avalanche";

const strategyCopy: Record<Strategy, { title: string; summary: string }> = {
  snowball: { title: "Snowball", summary: "Smallest balance first — quick wins" },
  avalanche: { title: "Avalanche", summary: "Highest interest first — least interest" },
};

/** Debt-to-income above this share of monthly income is commonly treated as high. */
const HIGH_DEBT_TO_INCOME = 36;

function duration(months: number) {
  if (months <= 0) return "now";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years) parts.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (rest) parts.push(`${rest} ${rest === 1 ? "month" : "months"}`);
  return parts.join(" ");
}

function payoffLabel(month: string | undefined) {
  return month ? monthName(month) : "Not within 50 years";
}

function Metric({ theme, icon: Icon, label, value, badge, subtitle }: {
  theme: "debt" | "remaining" | "income" | "spending";
  icon: ComponentType<{ size?: number }>;
  label: string;
  value: string;
  badge?: string;
  subtitle: string;
}) {
  return <article className={`panel budget-metric ${theme}`}>
    <div className="budget-metric-heading">
      <span className="budget-metric-label"><i><Icon size={18} /></i>{label}</span>
      {badge && <span className="budget-metric-badge">{badge}</span>}
    </div>
    <strong>{value}</strong>
    <small>{subtitle}</small>
  </article>;
}

export function DebtAnalytics({
  loans,
  installments,
  cards,
  statements,
  cardPayments,
  currency,
  monthlyIncome,
  remainingFunds,
  currentDate,
}: {
  loans: Loan[];
  installments: LoanInstallment[];
  cards: CreditCard[];
  statements: CardsStatement[];
  cardPayments: CardsPayment[];
  currency: string;
  monthlyIncome: number;
  remainingFunds: number;
  currentDate: string;
}) {
  const [extraInput, setExtraInput] = useState("");
  const [strategy, setStrategy] = useState<Strategy>("snowball");
  const startMonth = currentDate.slice(0, 7);
  const extra = Math.max(0, Number(extraInput) || 0);

  const { debts, otherCurrencyCards } = useMemo(
    () => debtsFromData({ loans, installments, cards, statements, cardPayments, currency, today: currentDate }),
    [loans, installments, cards, statements, cardPayments, currency, currentDate],
  );
  const plans = useMemo(() => comparePayoff(debts, extra, startMonth), [debts, extra, startMonth]);

  if (!debts.length) {
    return <section className="panel loan-empty debt-empty">
      <TrendingDown size={30} />
      <h2>No debts to plan</h2>
      <p>Add a loan or a credit card statement to compare payoff strategies.</p>
      {otherCurrencyCards.length > 0 && <p>Cards in another currency are not included: {otherCurrencyCards.join(", ")}.</p>}
    </section>;
  }

  const totalDebt = debts.reduce((sum, row) => sum + row.balance, 0);
  const monthlyPayments = debts.reduce((sum, row) => sum + row.minimumPayment, 0);
  const loanCount = debts.filter((row) => row.kind === "loan").length;
  const cardCount = debts.length - loanCount;
  const debtToIncome = monthlyIncome > 0 ? monthlyPayments / monthlyIncome * 100 : 0;
  const { minimum } = plans;
  const selected = plans[strategy];
  const cheaper: Strategy = plans.avalanche.totalInterest < plans.snowball.totalInterest ? "avalanche" : "snowball";
  const sameResult = plans.avalanche.totalInterest === plans.snowball.totalInterest && plans.avalanche.months === plans.snowball.months;
  const byId = new Map(debts.map((row) => [row.id, row]));
  const countLabel = [loanCount && `${loanCount} ${loanCount === 1 ? "loan" : "loans"}`, cardCount && `${cardCount} ${cardCount === 1 ? "card" : "cards"}`].filter(Boolean).join(" · ");

  return <div className="debt-analytics">
    <section className="budget-summary-grid debt-summary-grid" aria-label="Debt summary">
      <Metric theme="debt" icon={HandCoins} label="Total Debt" value={money(totalDebt, currency)} subtitle={countLabel} />
      <Metric theme="remaining" icon={Landmark} label="Monthly Debt Payments" value={money(monthlyPayments, currency)} badge={monthlyIncome > 0 ? `${debtToIncome.toFixed(1)}% of income` : undefined} subtitle="Minimums and amortizations" />
      <Metric theme="income" icon={CalendarCheck} label="Debt-free Date" value={minimum.capped ? "50+ years" : monthName(minimum.debtFreeMonth)} subtitle={minimum.capped ? "Minimums never clear every debt" : `In ${duration(minimum.months)} on minimums`} />
      <Metric theme="spending" icon={Percent} label="Interest Still to Pay" value={money(minimum.totalInterest, currency)} subtitle="If you pay only the minimums" />
    </section>
    {monthlyIncome > 0 && debtToIncome > HIGH_DEBT_TO_INCOME && <p className="budget-currency-note debt-warning" role="status">Debt payments take {debtToIncome.toFixed(1)}% of this month&apos;s income. Above {HIGH_DEBT_TO_INCOME}% is usually considered high.</p>}

    <section className="panel debt-list-panel">
      <div className="panel-heading"><div><div className="section-title"><CreditCard size={18} /><h2>Your debts</h2></div><p>Balances today, and when each is paid off on minimums.</p></div></div>
      <ul className="debt-list">
        {debts.map((row) => <li key={row.id}>
          <div className="debt-list-name"><strong>{row.name}</strong><span className={`debt-kind ${row.kind}`}>{row.kind === "loan" ? "Loan" : "Card"}</span></div>
          <dl>
            <div><dt>Balance</dt><dd>{money(row.balance, currency)}</dd></div>
            <div><dt>Rate</dt><dd>{row.rateMissing ? <span className="debt-rate-missing" title="Add the card's APR in Cards for an accurate plan">Add APR</span> : `${row.annualRate}% a year`}</dd></div>
            <div><dt>Monthly</dt><dd>{money(row.minimumPayment, currency)}</dd></div>
            <div><dt>Paid off</dt><dd>{payoffLabel(minimum.payoffMonths[row.id])}</dd></div>
          </dl>
        </li>)}
      </ul>
      {otherCurrencyCards.length > 0 && <p className="budget-currency-note">Cards in another currency are not included: {otherCurrencyCards.join(", ")}.</p>}
    </section>

    <section className="panel debt-planner">
      <div className="panel-heading"><div><div className="section-title"><TrendingDown size={18} /><h2>Payoff planner</h2></div><p>Add an extra amount each month and compare two ways to use it.</p></div></div>
      <div className="debt-planner-controls">
        <label className="debt-extra-field">
          <span>Extra per month</span>
          <input type="number" inputMode="decimal" min="0" step="100" placeholder="0.00" value={extraInput} onChange={(event) => setExtraInput(event.target.value)} />
        </label>
        <button type="button" className="text-button debt-use-remaining" disabled={remainingFunds <= 0} onClick={() => setExtraInput(String(Math.floor(remainingFunds * 100) / 100))}>Use my Remaining Funds ({money(Math.max(remainingFunds, 0), currency)})</button>
        <div className="loan-segmented debt-strategy" role="group" aria-label="Payoff strategy">
          {(Object.keys(strategyCopy) as Strategy[]).map((key) => <button key={key} type="button" className={strategy === key ? "active" : ""} aria-pressed={strategy === key} onClick={() => setStrategy(key)}>{strategyCopy[key].title}</button>)}
        </div>
      </div>

      <div className="debt-compare">
        {(Object.keys(strategyCopy) as Strategy[]).map((key) => <StrategyCard
          key={key}
          title={strategyCopy[key].title}
          summary={strategyCopy[key].summary}
          plan={plans[key]}
          currency={currency}
          selected={strategy === key}
          best={!sameResult && cheaper === key}
          onSelect={() => setStrategy(key)}
        />)}
      </div>

      <div className="debt-order">
        <h3>{strategyCopy[strategy].title} payoff order</h3>
        <ol>
          {selected.order.map((id) => {
            const row = byId.get(id) as Debt;
            return <li key={id}><span>{row.name}</span><strong>{monthName(selected.payoffMonths[id])}</strong></li>;
          })}
          {debts.filter((row) => !selected.payoffMonths[row.id]).map((row) => <li key={row.id}><span>{row.name}</span><strong>Not within 50 years</strong></li>)}
        </ol>
      </div>
      <p className="debt-note">Assumes your lender accepts extra payments toward principal without penalty. Card balances use the latest statement, less payments made since.</p>
    </section>
  </div>;
}

function StrategyCard({ title, summary, plan, currency, selected, best, onSelect }: {
  title: string;
  summary: string;
  plan: PayoffComparison;
  currency: string;
  selected: boolean;
  best: boolean;
  onSelect: () => void;
}) {
  return <button type="button" className={`debt-strategy-card ${selected ? "selected" : ""}`} aria-pressed={selected} onClick={onSelect}>
    <span className="debt-strategy-title"><strong>{title}</strong>{best && <em>Saves the most</em>}</span>
    <small>{summary}</small>
    <span className="debt-strategy-stats">
      <span><small>Debt-free</small><strong>{plan.capped ? "50+ years" : monthName(plan.debtFreeMonth)}</strong></span>
      <span><small>Months saved</small><strong>{plan.monthsSaved}</strong></span>
      <span><small>Total interest</small><strong>{money(plan.totalInterest, currency)}</strong></span>
      <span><small>Interest saved</small><strong className="debt-saved">{money(plan.interestSaved, currency)}</strong></span>
    </span>
  </button>;
}
