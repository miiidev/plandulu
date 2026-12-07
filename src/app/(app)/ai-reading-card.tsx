"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

// Feedback while an AI read is in flight (start form + second-brief merge).
// The API is a single POST, so the stages are honest PACING guidance — what
// the model is doing at that point of a typical read — not server progress.
// Client-only: nothing about the brief is shown or stored here.

const STEPS = [
  "Sending your brief to the AI",
  "Finding deliverables, due dates & marks",
  "Breaking the work into steps",
  "Preparing your review",
];

/** Pacing thresholds (seconds) tuned to a typical OpenRouter read. */
function stageAt(elapsedSec: number): number {
  if (elapsedSec < 5) return 0;
  if (elapsedSec < 15) return 1;
  if (elapsedSec < 30) return 2;
  return 3;
}

export default function AiReadingCard({
  title = "Reading your brief…",
}: {
  title?: string;
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const stage = stageAt(elapsed);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-deep-navy">
          <Loader2
            size={15}
            strokeWidth={2.2}
            aria-hidden="true"
            className="animate-spin text-primary"
          />
          {title}
        </span>
        <span className="font-mono text-[11px] tabular text-muted">
          {elapsed}s
        </span>
      </div>

      <ol className="flex flex-col gap-1.5">
        {STEPS.map((label, i) => {
          const done = i < stage;
          const active = i === stage;
          return (
            <li
              key={label}
              className={cn(
                "flex items-center gap-2 text-[12.5px]",
                done ? "text-muted" : active ? "text-foreground" : "text-faint",
              )}
            >
              {done ? (
                <Check size={13} strokeWidth={2.5} aria-hidden="true" className="shrink-0 text-primary" />
              ) : active ? (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-primary"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full border border-faint"
                />
              )}
              {label}
            </li>
          );
        })}
      </ol>

      <p className="text-[11px] leading-relaxed text-muted">
        This usually takes 10–30 seconds. The AI only extracts structure —
        it never writes your assignment, and your text is never stored.
      </p>
    </div>
  );
}
