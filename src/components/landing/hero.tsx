import Link from "next/link";
import { ArrowDown } from "lucide-react";
import { container, muted, outlineButton, primaryButton } from "./ui";

export const heroCtaId = "hero-cta";

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="pt-10 pb-6 text-center sm:pt-16">
      <div className={container}>
        <p className="inline-block rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1.5 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
          Crafted for 15th &amp; 30th Paydays
        </p>
        <h1 id="hero-title" className="mx-auto mt-5 max-w-3xl text-4xl leading-[1.08] font-bold tracking-tight text-balance sm:text-6xl">
          Stop running out of budget before the next payday.
        </h1>
        <p className={`mx-auto mt-5 max-w-2xl text-base text-balance sm:text-lg ${muted}`}>
          Keep your All Month, 1st Cutoff, and 2nd Cutoff balances side by side in Philippine Pesos (₱)—so every paycheck has a clear job without spreadsheet headaches.
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-start">
          <div className="flex w-full flex-col items-center gap-2 sm:w-auto">
            <Link id={heroCtaId} href="/signup" className={`${primaryButton} w-full sm:w-auto`}>Start Your Free Budget — ₱0</Link>
            <p className={`text-xs ${muted}`}>Free to start • No bank account linking required • Setup in 30 seconds</p>
          </div>
          <a href="#live-tour" className={`${outlineButton} w-full sm:w-auto`}>Try Interactive Tour <ArrowDown size={16} aria-hidden /></a>
        </div>
      </div>
    </section>
  );
}
