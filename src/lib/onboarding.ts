// Getting-started checklist for new users. Every step is worked out from data the
// app already loads, so nothing new is saved except "hide" and "added to Home Screen",
// which stay in this browser.

export type OnboardingStepId = "income" | "budget" | "expense" | "debt" | "grocery" | "home-screen";
export type OnboardingAction = "income" | "budget" | "quick-add" | "cards" | "groceries" | "home-screen";

export type OnboardingStep = {
  id: OnboardingStepId;
  title: string;
  description: string;
  done: boolean;
  action: OnboardingAction;
  actionLabel: string;
};

export const ONBOARDING_DISMISSED_PREFIX = "budyetti:onboarding-dismissed:";
export const HOME_SCREEN_DONE_KEY = "budyetti:home-screen-added";

export function onboardingSteps({
  incomeSources,
  plans,
  expenses,
  cards,
  loans,
  groceryCarts,
  installedToHomeScreen,
}: {
  incomeSources: number;
  plans: number;
  expenses: number;
  cards: number;
  loans: number;
  groceryCarts: number;
  installedToHomeScreen: boolean;
}): OnboardingStep[] {
  return [
    { id: "income", title: "Add an income source", description: "Your salary or other regular income.", done: incomeSources > 0, action: "income", actionLabel: "Add income" },
    { id: "budget", title: "Create your budget plan", description: "Split your income into categories.", done: plans > 0, action: "budget", actionLabel: "Set up budget" },
    { id: "expense", title: "Log your first expense", description: "Tap + any time to add one in seconds.", done: expenses > 0, action: "quick-add", actionLabel: "Add expense" },
    { id: "debt", title: "Add a credit card or loan", description: "Track dues and plan your payoff.", done: cards + loans > 0, action: "cards", actionLabel: "Add card" },
    { id: "grocery", title: "Start a grocery cart", description: "Shop with a list and see prices add up.", done: groceryCarts > 0, action: "groceries", actionLabel: "Open Groceries" },
    { id: "home-screen", title: "Add Budyetti to your Home Screen", description: "Open it like an app, full-screen.", done: installedToHomeScreen, action: "home-screen", actionLabel: "Show me how" },
  ];
}

export function onboardingProgress(steps: readonly OnboardingStep[]) {
  const done = steps.filter((step) => step.done).length;
  return { done, total: steps.length, complete: done === steps.length };
}
