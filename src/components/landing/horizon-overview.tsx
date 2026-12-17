"use client";

import { horizons, type Horizon } from "./demo-data";
import { useDemo } from "./demo-provider";
import { HorizonCard } from "./horizon-card";
import { SectionHeading } from "./section-heading";
import { container, muted, section } from "./ui";

const badges: Record<Horizon, string> = {
  all: "Spot which cutoff is tight",
  c1: "See how much is already spoken for",
  c2: "Know your safe-to-spend balance",
};

export function HorizonOverview() {
  const { summaries, setHorizon } = useDemo();

  function open(horizon: Horizon) {
    setHorizon(horizon);
    document.getElementById("live-tour")?.scrollIntoView();
  }

  return (
    <section id="payday-splits" aria-labelledby="splits-title" className={section}>
      <div className={container}>
        <SectionHeading id="splits-title" title="Your month and both paydays, in one row.">
          Read left to right to see where the month stands and which payday still has room.
        </SectionHeading>
        <ul className="relative -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
          {horizons.map((horizon) => (
            <li key={horizon} className="w-[82%] shrink-0 snap-start sm:w-[55%] md:w-auto">
              <HorizonCard summary={summaries[horizon]} badge={badges[horizon]} onSelect={() => open(horizon)} />
            </li>
          ))}
        </ul>
        <p className={`mt-4 text-center text-sm ${muted}`}>Sample household budget, shown for illustration. Tap a card to open it in the live tour.</p>
      </div>
    </section>
  );
}
