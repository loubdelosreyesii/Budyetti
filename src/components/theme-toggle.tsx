"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { themeOrder, themeStorageKey, type ThemePreference } from "@/lib/theme";

const labels: Record<ThemePreference, string> = {
  system: "System theme",
  light: "Light theme",
  dark: "Dark theme",
};

declare global {
  interface Window { __budyettiApplyTheme?: () => void }
}

/** Cycles System → Light → Dark. The boot script in the root layout does the applying. */
export function ThemeToggle({ className = "icon-button" }: { className?: string }) {
  const [theme, setTheme] = useState<ThemePreference>("system");

  useEffect(() => {
    const read = () => {
      const value = document.documentElement.dataset.theme;
      setTheme(value === "light" || value === "dark" ? value : "system");
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  function cycle() {
    const next = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
    try {
      if (next === "system") localStorage.removeItem(themeStorageKey);
      else localStorage.setItem(themeStorageKey, next);
    } catch {
      // Storage can be unavailable (private mode); the change still applies to this page.
      document.documentElement.dataset.theme = next;
    }
    window.__budyettiApplyTheme?.();
    setTheme(next);
  }

  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const nextLabel = labels[themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length]];
  return (
    <button
      type="button"
      className={className}
      onClick={cycle}
      aria-label={`${labels[theme]}. Switch to ${nextLabel.toLowerCase()}`}
      title={`${labels[theme]} (click for ${nextLabel.toLowerCase()})`}
    >
      <Icon size={18} />
    </button>
  );
}
