import Link from "next/link";
import { container, focusRing, muted, primaryButton, sectionTitle } from "./ui";

export function Closing() {
  return (
    <>
      <section aria-labelledby="closing-title" className="bg-slate-900 py-14 text-center text-white sm:py-20">
        <div className={container}>
          <h2 id="closing-title" className={sectionTitle}>Give your next paycheck a clear job.</h2>
          <p className="mx-auto mt-3 max-w-xl text-slate-300">Plan each payday, track every category and know what remains.</p>
          <Link href="/signup" className={`${primaryButton} mt-6`}>Start Your Free Budget — ₱0</Link>
        </div>
      </section>
      <footer className={`pt-8 pb-28 text-center text-sm md:pb-8 ${muted}`}>
        <div className={container}>
          <strong className="block text-base text-slate-900 dark:text-slate-100">Budyetti</strong>
          Payday and cutoff budget planner. Figures on this page are sample amounts in Philippine pesos.
          <span className="mt-2 flex justify-center gap-4">
            <Link href="/terms" className={`rounded underline ${focusRing}`}>Terms</Link>
            <Link href="/privacy" className={`rounded underline ${focusRing}`}>Privacy</Link>
          </span>
        </div>
      </footer>
    </>
  );
}
