// First-time onboarding milestones (Phase 3.2): a pure helper computing
// the 3-step Getting-Started checklist from REAL data plus one
// localStorage flag, plus guarded flag read/write helpers.
//
// Milestones:
//   1. hasTimetable — a timetable row exists (has classes or was skipped)
//   2. hasPlan      — at least one saved plan
//   3. hasInteracted — ticked >= 1 session OR opened a schedule block modal
//
// The card shows while any step is incomplete AND the user has not
// dismissed it. Pure, no React, unit tested.

import type { TimetableData } from "@/lib/schedule/types";

/** Set when the user ticks a session or opens a schedule block modal. */
export const ONBOARDING_INTERACTED_KEY = "plandulu:onboarding:interacted";
/** Set when the user dismisses the Getting-Started card. */
export const ONBOARDING_DISMISSED_KEY = "plandulu:onboarding:dismissed";

export type OnboardingStepKey = "timetable" | "plan" | "interacted";

export interface OnboardingStep {
  key: OnboardingStepKey;
  label: string;
  done: boolean;
  /** Where the incomplete step's action lives (null = interact in-app). */
  href: string | null;
}

export interface OnboardingStatus {
  steps: OnboardingStep[];
  hasTimetable: boolean;
  hasPlan: boolean;
  hasInteracted: boolean;
  complete: boolean;
  /** True while the Getting-Started card should render. */
  show: boolean;
}

/** Read the interacted flag (SSR-safe; false without storage). */
export function hasInteractedFlag(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_INTERACTED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Record that the user ticked a session / opened a block modal. */
export function markOnboardingInteracted(): void {
  try {
    window.localStorage.setItem(ONBOARDING_INTERACTED_KEY, "1");
  } catch {
    // Private mode / storage disabled: the flag is best-effort only.
  }
}

/** Read the dismissed flag (SSR-safe; false without storage). */
export function onboardingDismissed(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Permanently hide the Getting-Started card on this device. */
export function dismissOnboarding(): void {
  try {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, "1");
  } catch {
    // Best-effort; the card also hides via local state for this visit.
  }
}

/**
 * Compute the full onboarding status. `interacted` / `dismissed` are
 * injectable for tests; the defaults read localStorage.
 */
export function onboardingStatus(args: {
  timetable: TimetableData | null;
  planCount: number;
  hasDoneSession?: boolean;
  interacted?: boolean;
  dismissed?: boolean;
}): OnboardingStatus {
  const interacted =
    Boolean(args.hasDoneSession) || (args.interacted ?? hasInteractedFlag());
  const dismissed = args.dismissed ?? onboardingDismissed();
  const hasTimetable = args.timetable !== null;
  const hasPlan = args.planCount > 0;

  const steps: OnboardingStep[] = [
    {
      key: "timetable",
      label: "Add your weekly classes",
      done: hasTimetable,
      href: "/timetable",
    },
    {
      key: "plan",
      label: "Paste your first brief",
      done: hasPlan,
      href: "/start",
    },
    {
      key: "interacted",
      label: "Tick your first session",
      done: interacted,
      href: null,
    },
  ];

  const complete = hasTimetable && hasPlan && interacted;
  return {
    steps,
    hasTimetable,
    hasPlan,
    hasInteracted: interacted,
    complete,
    show: !complete && !dismissed,
  };
}

/**
 * Back-compat shorthand named in the spec: whether the card should show.
 * (Prefer `onboardingStatus(...)` when the steps are also needed.)
 */
export function shouldShowOnboarding(args: {
  timetable: TimetableData | null;
  planCount: number;
  hasDoneSession?: boolean;
  interacted?: boolean;
  dismissed?: boolean;
}): boolean {
  return onboardingStatus(args).show;
}
