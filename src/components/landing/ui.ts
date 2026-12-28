/** Shared class names for the landing page. */
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";
const button = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-center text-base font-semibold transition-colors ${focusRing}`;
export const primaryButton = `${button} bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-slate-400`;
// iOS gray button: a quiet fill with tinted text, no outline.
export const outlineButton = `${button} cursor-pointer bg-slate-200/70 text-emerald-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-emerald-400 dark:hover:bg-slate-700`;
// Inset grouped card: elevated on the grouped background, no border.
export const card = "rounded-2xl bg-white dark:bg-slate-900";
export const muted = "text-slate-600 dark:text-slate-400";
export const container = "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8";
export const section = "scroll-mt-20 py-14 sm:py-20";
export const sectionTitle = "text-3xl font-bold tracking-tight text-balance sm:text-4xl";
