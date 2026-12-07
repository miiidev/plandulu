"use client";

import { Drawer } from "vaul";
import { useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { useModalDismiss } from "@/lib/useModalDismiss";
import { formatHhmm, formatYMD } from "@/lib/dates";
import { isStepFinished } from "@/lib/schedule/allocate";
import type { Deliverable, ScheduleStep } from "@/lib/schedule/types";
import ProgressBar from "./progress-bar";

// R9 · Deliverable Step Sheet (Figma 96:70): an accessible swipe-to-dismiss
// bottom sheet (vaul) opened by tapping a deliverable row (Plan / Week / Now).
// Displays real per-step dates, times, hours, and teammate ownership; ticking
// a step persists optimistically through the owning plan's write path.

interface StepSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deliverable: Deliverable | null;
  /** The steps that belong to the open deliverable, in plan order. */
  steps: ScheduleStep[];
  /** Flip a step's done state; the parent persists + reverts on failure. */
  onToggleStep: (stepId: string) => void;
  /** Blocks ticking while a save is in flight. */
  busy?: boolean;
}

function stepMetaLine(step: ScheduleStep, done: boolean): string {
  const owner =
    step.owner && step.owner.trim() && step.owner.trim() !== "Me"
      ? step.owner.trim()
      : null;
  if (owner) {
    return `${owner} · ${step.est_hours}h (not scheduled for you)`;
  }
  if (done) {
    const lastSession = step.sessions[step.sessions.length - 1];
    return lastSession
      ? `Done · ${formatYMD(lastSession.date)}`
      : `Done · ${step.est_hours}h`;
  }
  const upcoming = step.sessions.find((x) => !x.done);
  if (upcoming) {
    const remainingCount = step.sessions.filter((x) => !x.done).length;
    const suffix =
      remainingCount > 1
        ? ` · ${step.est_hours}h (${remainingCount} blocks)`
        : ` · ${step.est_hours}h`;
    return `${formatYMD(upcoming.date)} ${formatHhmm(upcoming.start)}${suffix}`;
  }
  return `${step.est_hours}h planned`;
}

export default function StepSheet({
  open,
  onOpenChange,
  deliverable,
  steps,
  onToggleStep,
  busy = false,
}: StepSheetProps) {
  const doneCount = steps.filter(isStepFinished).length;
  const totalHours = steps.reduce((sum, s) => sum + s.est_hours, 0);
  const doneHours = steps.reduce(
    (sum, s) => (isStepFinished(s) ? sum + s.est_hours : sum),
    0,
  );
  const percent =
    totalHours > 0
      ? Math.min(100, Math.round((doneHours / totalHours) * 100))
      : 0;
  const nextStepId = steps.find((s) => !isStepFinished(s))?.id ?? null;

  // 2.2: steps that JUST ticked to done get the tactile check-pop —
  // predicted from the CURRENT props at toggle time, so initial sheet
  // opens never animate already-done rows and failed writes never pop.
  const [popStepId, setPopStepId] = useState<string | null>(null);

  // 1.6: the back gesture closes the sheet instead of leaving the app.
  useModalDismiss(open, () => onOpenChange(false));

  function handleToggleStep(stepId: string) {
    const step = steps.find((s) => s.id === stepId);
    if (step && !isStepFinished(step)) {
      setPopStepId(stepId);
      window.setTimeout(() => setPopStepId(null), 500);
    }
    onToggleStep(stepId);
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay
          className="fixed inset-0 z-50"
          style={{ background: "rgba(16, 23, 36, 0.42)" }}
        />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-[18px] border-2 border-line bg-surface outline-none">
          {/* 36x4 visible grabber handle */}
          <div className="flex justify-center pt-3">
            <div
              className="h-1 w-9 shrink-0 rounded-full bg-line"
              aria-hidden="true"
            />
          </div>

          {deliverable ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-7 pt-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Drawer.Title className="text-[18px] font-bold leading-snug text-deep-navy">
                    {deliverable.name}
                  </Drawer.Title>
                  <p className="mt-1 font-mono text-[11px] tabular text-muted">
                    {[
                      deliverable.weight_percent !== null
                        ? `${Math.round(deliverable.weight_percent)}% of marks`
                        : null,
                      deliverable.due_date
                        ? `Due ${formatYMD(deliverable.due_date)}`
                        : "No due date",
                      `${doneCount} of ${steps.length} done`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <Drawer.Close
                  className="flex h-11 shrink-0 items-center justify-center rounded-[8px] px-2 text-[13px] font-semibold text-muted transition-colors hover:text-deep-navy"
                  aria-label="Close step sheet"
                >
                  Close
                </Drawer.Close>
              </div>

              <ProgressBar value={percent} />

              <ol className="mt-4 flex flex-col gap-2">
                {steps.map((step) => {
                  const done = isStepFinished(step);
                  const isNext = step.id === nextStepId;
                  return (
                    <li key={step.id}>
                      <button
                        type="button"
                        onClick={() => handleToggleStep(step.id)}
                        disabled={busy}
                        aria-pressed={done}
                        className={cn(
                          "flex min-h-[54px] w-full items-center gap-3 rounded-[12px] border px-3.5 py-2.5 text-left transition-[background-color,border-color,color,transform] duration-[160ms] active:scale-[0.99] disabled:opacity-50",
                          done
                            ? "border-line bg-background"
                            : isNext
                              ? "border-secondary bg-primary-surface"
                              : "border-line bg-surface hover:bg-background",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-[background-color,border-color] duration-[160ms]",
                            done
                              ? "bg-primary text-white"
                              : isNext
                                ? "border-2 border-primary bg-surface"
                                : "border-[1.5px] border-faint bg-surface",
                            // 2.2: micro-spring pop on the just-ticked badge.
                            done && step.id === popStepId && "pd-check-pop",
                          )}
                        >
                          {done ? <Check size={12} strokeWidth={2.75} /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "block truncate text-[13.5px] leading-snug",
                              done
                                ? "font-medium text-muted line-through"
                                : isNext
                                  ? "font-semibold text-deep-navy"
                                  : "font-medium text-deep-navy",
                            )}
                          >
                            {step.title}
                          </span>
                          <span
                            className={cn(
                              "mt-0.5 block font-mono text-[11px] tabular",
                              isNext ? "text-primary" : "text-muted",
                            )}
                          >
                            {stepMetaLine(step, done)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>

              <p className="mt-4 text-center text-[11.5px] leading-relaxed text-muted">
                Ticking a step frees its remaining hours in your week
                automatically.
              </p>
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
