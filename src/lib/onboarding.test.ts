import assert from "node:assert/strict";
import test from "node:test";
import { onboardingProgress, onboardingSteps } from "./onboarding.ts";

const none = { incomeSources: 0, plans: 0, expenses: 0, cards: 0, loans: 0, groceryCarts: 0, installedToHomeScreen: false };

test("a new user has six steps, none done", () => {
  const steps = onboardingSteps(none);
  assert.deepEqual(steps.map((step) => step.id), ["income", "budget", "expense", "debt", "grocery", "home-screen"]);
  assert.deepEqual(onboardingProgress(steps), { done: 0, total: 6, complete: false });
});

test("steps are done from the data already loaded", () => {
  const steps = onboardingSteps({ ...none, incomeSources: 1, plans: 2, loans: 1 });
  assert.deepEqual(steps.filter((step) => step.done).map((step) => step.id), ["income", "budget", "debt"]);
  assert.equal(onboardingProgress(steps).done, 3);
});

test("a card alone also completes the card-or-loan step, and everything completes the list", () => {
  const steps = onboardingSteps({ incomeSources: 1, plans: 1, expenses: 4, cards: 1, loans: 0, groceryCarts: 1, installedToHomeScreen: true });
  assert.equal(onboardingProgress(steps).complete, true);
});

test("each step has an action the checklist can run", () => {
  assert.deepEqual(onboardingSteps(none).map((step) => step.action), ["income", "budget", "quick-add", "cards", "groceries", "home-screen"]);
});
