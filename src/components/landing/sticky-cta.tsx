"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { heroCtaId } from "./hero";
import { primaryButton } from "./ui";

/** Phone-only bottom bar that appears once the hero button has scrolled out of view. */
export function StickyCta() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById(heroCtaId);
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  if (!visible) return null;
  return (
    <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pt-3 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-950/95">
      <Link href="/signup" className={`${primaryButton} w-full`}>Start Your Free Budget — ₱0 <ArrowRight size={16} aria-hidden /></Link>
    </div>
  );
}
