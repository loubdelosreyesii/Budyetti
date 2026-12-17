"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { container, focusRing, muted, primaryButton } from "./ui";

const links = [
  ["#payday-splits", "Payday Splits"],
  ["#live-tour", "Live Tour"],
  ["#shared-groceries", "Shared Groceries"],
  ["#why-budyetti", "Why Budyetti"],
  ["#faq", "FAQ"],
] as const;

const linkStyle = `rounded-full px-3 py-2 text-sm font-medium hover:text-slate-900 dark:hover:text-white ${muted} ${focusRing}`;
const iconStyle = `inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 ${focusRing}`;

export function Navbar() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
      <nav aria-label="Primary" className={`${container} flex h-16 items-center justify-between gap-2`}>
        <a href="#top" className={`flex shrink-0 items-center gap-2 rounded-lg text-xl font-bold tracking-tight ${focusRing}`}>
          <Image src="/brand/budyetti-icon-128.png" alt="" width={32} height={32} priority />
          Budyetti
        </a>
        <div className="hidden items-center lg:flex">
          {links.map(([href, label]) => <a key={href} href={href} className={linkStyle}>{label}</a>)}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <span className="hidden lg:inline-flex"><ThemeToggle className={iconStyle} /></span>
          <Link href="/auth" className={`${linkStyle} whitespace-nowrap max-sm:px-2 max-[359px]:hidden`}>Sign In</Link>
          <Link href="/signup" className={`${primaryButton} whitespace-nowrap max-sm:px-3.5`}>Start Free</Link>
          <button type="button" className={`${iconStyle} lg:hidden`} aria-expanded={open} aria-controls="landing-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((value) => !value)}>
            {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
          </button>
        </div>
      </nav>
      <div id="landing-menu" hidden={!open} className="border-t border-slate-200 lg:hidden dark:border-slate-800">
        <div className={`${container} flex flex-col py-2`}>
          {links.map(([href, label]) => <a key={href} href={href} className={`${linkStyle} py-3`} onClick={() => setOpen(false)}>{label}</a>)}
          <Link href="/auth" className={`${linkStyle} py-3`}>Sign In</Link>
          <div className={`flex items-center gap-2 px-3 py-1 text-sm ${muted}`}>Theme <ThemeToggle className={iconStyle} /></div>
        </div>
      </div>
    </header>
  );
}
