import { ChevronDown, KeyRound, MapPin, ShieldCheck } from "lucide-react";
import { SectionHeading } from "./section-heading";
import { card, container, focusRing, muted, section } from "./ui";

const trust = [
  { icon: KeyRound, label: "Zero Bank Passwords Required" },
  { icon: ShieldCheck, label: "Budget & Grocery Lists Stay Separate" },
  { icon: MapPin, label: "Built for Filipino Earners" },
];

// Illustrative scenarios, not customer reviews. Replace with real quotes only with each user's permission.
const scenarios = [
  { title: "Bills on two paydays", text: "Meralco comes out of the 15th cutoff and the internet bill out of the 30th, so neither payday carries both by surprise." },
  { title: "One grocery run, two phones", text: "One partner adds rice and eggs from home while the other ticks items off at SM or Puregold." },
  { title: "Knowing what is left", text: "Before a weekend out, check the remaining balance of the current cutoff instead of guessing from the bank app." },
];

const questions = [
  { question: "Is Budyetti free to use?", answer: "Yes, it is free to start at ₱0." },
  { question: "Can my partner see my income or budget when I share a grocery list?", answer: "No. Co-authors see grocery items only, never your salary, budget or cutoff balances." },
  { question: "Do I need to connect my bank account or e-wallet?", answer: "No. You enter the figures yourself, and Budyetti never asks for bank or e-wallet passwords." },
  { question: "Does it work if I get paid on the 10th & 25th or 5th & 20th?", answer: "Yes. You plan around two cutoffs a month, and you can set the label and day range of each one under Manage Paydays." },
];

export function TrustAndFaq() {
  return (
    <>
      <section aria-label="Privacy and trust" className="border-y border-slate-200 bg-white py-6 dark:border-slate-800 dark:bg-slate-900">
        <ul className={`${container} grid gap-4 sm:grid-cols-3`}>
          {trust.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-3 text-sm font-semibold sm:justify-center">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><Icon size={18} aria-hidden /></span>
              {label}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="scenarios-title" className={section}>
        <div className={container}>
          <SectionHeading id="scenarios-title" title="How it fits a two-payday month">Example scenarios, not customer reviews.</SectionHeading>
          <ul className="grid gap-4 md:grid-cols-3">
            {scenarios.map(({ title, text }) => (
              <li key={title} className={`${card} p-5`}>
                <h3 className="font-bold">{title}</h3>
                <p className={`mt-2 text-sm ${muted}`}>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 pb-14 sm:pb-20">
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
          <SectionHeading id="faq-title" title="Frequently asked questions" />
          <div className="space-y-3">
            {questions.map(({ question, answer }) => (
              <details key={question} className={`${card} group`}>
                <summary className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-3 font-semibold [&::-webkit-details-marker]:hidden ${focusRing}`}>
                  {question}
                  <ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden />
                </summary>
                <p className={`px-5 pb-5 text-sm ${muted}`}>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
