"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Flat Pandan progress bar with a one-shot fill animation on mount:
 * renders at scaleX(0), then flips to the real value one frame later so
 * the CSS transform transition visibly "fills" the bar (Duolingo-style).
 * Later value changes animate through the same transition.
 *
 * Strictly flat: square-ish 3px radius, no gloss/highlight, tonal track.
 * Respects prefers-reduced-motion and the Settings "Animations" toggle —
 * both drop the transition via CSS (.pd-bar-fill), so the bar appears at
 * its value instantly.
 */
export default function ProgressBar({
  value,
  fillClassName = "bg-primary",
  className,
}: {
  /** 0–100. */
  value: number;
  /** Fill color (bg-* utility) — e.g. bg-white inside the Pandan focus card. */
  fillClassName?: string;
  /** Extra classes for the track (e.g. bg-white/20 inside the focus card). */
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const pct = mounted ? clamped : 0;

  return (
    <div
      className={cn(
        "h-2.5 w-full overflow-hidden rounded-[3px] bg-track",
        className,
      )}
    >
      <div
        className={cn(
          "pd-bar-fill h-full w-full origin-left rounded-[3px] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
          fillClassName,
        )}
        style={{ transform: `scaleX(${pct / 100})` }}
      />
    </div>
  );
}
