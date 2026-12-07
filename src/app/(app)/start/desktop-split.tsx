"use client";

import { useState } from "react";
import { Suspense } from "react";
import { CalendarDays, ClipboardList, Clock3, FileText } from "lucide-react";
import StartForm from "./start-form";
import ReviewEditor from "../review/review-editor";

// D2 desktop split (client wrapper): "1. Assignment brief" left; the right
// pane shows a scannable "What PlanDulu extracts" card until the user
// chooses "Fill it in yourself" (which swaps in the embedded Review
// editor). Mobile renders only the StartForm column.

const EXTRACT_ROWS = [
  {
    icon: ClipboardList,
    title: "Deliverables & weights",
    body: "What you must submit and how much each piece is worth.",
  },
  {
    icon: CalendarDays,
    title: "Due dates",
    body: "Assumed dates are flagged so you can confirm them.",
  },
  {
    icon: Clock3,
    title: "Estimated hours",
    body: "The work broken into steps with realistic time.",
  },
  {
    icon: FileText,
    title: "Rubric links",
    body: "What you're marked on, matched to your steps.",
  },
] as const;

export default function StartDesktopSplit() {
  const [manual, setManual] = useState(false);

  return (
    <div className="flex-1 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:p-6">
      <div className="lg:rounded-[16px] lg:border-2 lg:border-line lg:bg-surface lg:p-5">
        <h2 className="mb-4 hidden text-[14px] font-bold text-deep-navy lg:block">
          1. Assignment brief
        </h2>
        <StartForm />
      </div>

      <div className="hidden lg:block lg:rounded-[16px] lg:border-2 lg:border-line lg:bg-surface lg:p-5">
        <h2 className="mb-4 text-[14px] font-bold text-deep-navy">
          2. Check what we read
        </h2>
        {manual ? (
          <Suspense fallback={<p className="text-[13px] leading-5 text-muted">Loading…</p>}>
            <ReviewEditor embedded />
          </Suspense>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                What PlanDulu extracts
              </p>
              <ul className="flex flex-col gap-2.5">
                {EXTRACT_ROWS.map((row) => (
                  <li
                    key={row.title}
                    className="flex items-start gap-3 rounded-[12px] border-2 border-line bg-background p-3.5"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-primary-surface text-primary-ink">
                      <row.icon size={16} strokeWidth={1.9} aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-deep-navy">
                        {row.title}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-muted">
                        {row.body}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="rounded-[12px] bg-primary-surface p-3 text-[12px] leading-relaxed text-deep-navy">
                The AI only reads your brief and returns structure — it never
                writes any part of your assignment, and the text you paste is
                never stored or logged.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setManual(true)}
              className="h-11 self-start btn-outline bg-background px-4 text-[13px] text-primary"
            >
              Fill it in yourself
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
