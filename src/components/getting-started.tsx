"use client";

import { Check, ListChecks, Share, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  HOME_SCREEN_DONE_KEY,
  ONBOARDING_DISMISSED_PREFIX,
  onboardingProgress,
  type OnboardingAction,
  type OnboardingStep,
} from "@/lib/onboarding";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const storageEvent = "budyetti:local-storage";

function readFlag(key: string) {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Without storage the choice lasts until the page reloads.
  }
  window.dispatchEvent(new Event(storageEvent));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(storageEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(storageEvent, onChange);
  };
}

/** A browser-only flag, read without a hydration mismatch (false on the server). */
function useLocalFlag(key: string) {
  return useSyncExternalStore(subscribe, () => readFlag(key), () => false);
}

/** True when Budyetti runs from the Home Screen, or the user said they added it. */
export function useInstalledToHomeScreen() {
  const marked = useLocalFlag(HOME_SCREEN_DONE_KEY);
  const standalone = useSyncExternalStore(
    subscribe,
    () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    () => false,
  );
  return marked || standalone;
}

/** Whether the checklist was hidden on this browser, per account, and a way to hide it. */
export function useOnboardingHidden(accountKey: string) {
  const key = `${ONBOARDING_DISMISSED_PREFIX}${accountKey}`;
  const hidden = useLocalFlag(key);
  return [hidden, () => writeFlag(key)] as const;
}

export function GettingStarted({ steps, onHide, onAction }: {
  steps: OnboardingStep[];
  onHide: () => void;
  onAction: (action: OnboardingAction) => void;
}) {
  const [showHomeHelp, setShowHomeHelp] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const progress = onboardingProgress(steps);

  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    setInstallPrompt(null);
    if (outcome === "accepted") writeFlag(HOME_SCREEN_DONE_KEY);
  }

  if (progress.complete) {
    return <section className="panel budget-highlight-card getting-started done" aria-labelledby="getting-started-title">
      <div className="getting-started-head">
        <div className="section-title"><ListChecks size={17} /><h2 id="getting-started-title">You&apos;re all set 🎉</h2></div>
        <button type="button" className="icon-button" aria-label="Hide checklist" onClick={onHide}><X size={16} /></button>
      </div>
      <p className="budget-empty-copy">Every setup step is done. Keep logging expenses to keep your budget accurate.</p>
    </section>;
  }

  return <section className="panel budget-highlight-card getting-started" aria-labelledby="getting-started-title">
    <div className="getting-started-head">
      <div className="section-title"><ListChecks size={17} /><h2 id="getting-started-title">Get set up</h2><span className="getting-started-count">{progress.done} of {progress.total} done</span></div>
      <button type="button" className="text-button" onClick={onHide}>Hide</button>
    </div>
    <div className="getting-started-progress" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}><i style={{ width: `${progress.done / progress.total * 100}%` }} /></div>
    <ol className="getting-started-steps">
      {steps.map((step) => <li key={step.id} className={step.done ? "done" : undefined}>
        <span className="getting-started-check" aria-hidden="true">{step.done && <Check size={14} />}</span>
        <span className="getting-started-copy"><strong>{step.title}</strong><small>{step.description}</small></span>
        {step.done
          ? <span className="visually-hidden">Done</span>
          : <button type="button" className="button secondary small" onClick={() => {
              if (step.action === "home-screen") {
                if (installPrompt) void install();
                else setShowHomeHelp((value) => !value);
              } else {
                onAction(step.action);
              }
            }}>{step.action === "home-screen" && installPrompt ? "Install" : step.actionLabel}</button>}
        {step.id === "home-screen" && showHomeHelp && !step.done && <div className="getting-started-help">
          <p><strong>iPhone or iPad (Safari):</strong> tap <Share size={14} aria-label="Share" /> Share, then <em>Add to Home Screen</em>.</p>
          <p><strong>Android or desktop (Chrome, Edge):</strong> open the browser menu, then <em>Install app</em> or <em>Add to Home screen</em>.</p>
          <button type="button" className="text-button" onClick={() => writeFlag(HOME_SCREEN_DONE_KEY)}>I&apos;ve added it</button>
        </div>}
      </li>)}
    </ol>
  </section>;
}
