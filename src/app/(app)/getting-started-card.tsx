"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  dismissOnboarding,
  onboardingStatus,
  type OnboardingStatus,
} from "@/lib/onboarding";
import type { TimetableData } from "@/lib/schedule/types";
import { QuickGuideTrigger } from "./quick-guide-sheet";

// 3.2: the dismissible 3-step Getting-Started checklist, rendered at the
// top of Now and Week while any milestone is incomplete. Steps link to
// the right place; the third completes in-app (ticking a session or
// opening a block modal). A "?" opens the on-demand Quick Guide.

export default function GettingStartedCard({
  timetable,
  planCount,
  hasDoneSession = false,
}: {
  timetable: TimetableData | null;
  planCount: number;
  hasDoneSession?: boolean;
}) {
  // Computed after mount (localStorage reads are client-only).
  const [status, setStatus] = useState<OnboardingStatus | null>(null);

  useEffect(() => {
    void Promise.resolve().then(() =>
      setStatus(onboardingStatus({ timetable, planCount, hasDoneSession })),
    );
  }, [timetable, planCount, hasDoneSession]);

  if (!status || !status.show) return null;

  const stepCount = status.steps.filter((s) => s.done).length;

  return (
    <div className="mb-3 flex flex-col gap-3 rounded-[16px] border-2 border-secondary bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-primary">
            Getting started · {stepCount} of 3
          </p>
          <p className="mt-0.5 text-[13.5px] font-semibold text-deep-navy">
            Three steps to your first planned week
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <QuickGuideTrigger />
          <button
            type="button"
            onClick={() => {
              dismissOnboarding();
              setStatus({ ...status, show: false });
            }}
            aria-label="Dismiss getting started checklist"
            className="flex h-11 items-center btn-outline px-3 text-[12px] text-muted hover:text-deep-navy"
          >
            Dismiss
          </button>
        </div>
      </div>

      <ol className="flex flex-col gap-1.5">
        {status.steps.map((step) => {
          const inner = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors",
                  step.done
                    ? "bg-primary text-white"
                    : "border-[1.5px] border-faint bg-surface",
                )}
              >
                {step.done ? <Check size={12} strokeWidth={2.75} /> : null}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 text-[13px]",
                  step.done
                    ? "text-muted line-through"
                    : "font-semibold text-deep-navy",
                )}
              >
                {step.label}
              </span>
              {!step.done ? (
                <span className="shrink-0 text-[12px] font-semibold text-primary">
                  {step.href ? "Go ›" : "Tap a block"}
                </span>
              ) : null}
            </>
          );

          return (
            <li key={step.key}>
              {step.done || !step.href ? (
                <div className="flex min-h-11 items-center gap-3 rounded-[8px] px-1 py-1">
                  {inner}
                </div>
              ) : (
                <Link
                  href={step.href}
                  className="flex min-h-11 items-center gap-3 rounded-[8px] px-1 py-1 transition-[background-color,transform] duration-150 hover:bg-primary-surface/50 active:scale-[0.98]"
                >
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
