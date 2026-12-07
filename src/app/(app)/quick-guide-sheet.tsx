"use client";

import { useState } from "react";
import { Drawer } from "vaul";
import { CalendarDays, ClipboardList, LifeBuoy, Palette } from "lucide-react";
import { cn } from "@/lib/cn";
import { useModalDismiss } from "@/lib/useModalDismiss";

// 3.3: on-demand "How PlanDulu works" guide — a vaul drawer matching the
// StepSheet styling. Opened from Settings, the Now/Week empty states and
// the Getting-Started card. Scannable four sections; no forced tours.

interface QuickGuideSection {
  icon: typeof ClipboardList;
  title: string;
  body: string;
}

const SECTIONS: QuickGuideSection[] = [
  {
    icon: ClipboardList,
    title: "Paste a brief, keep it private",
    body:
      "The AI reads your assignment brief and extracts deliverables, due dates, hours and rubric links into JSON. The brief text is never stored or logged, and the AI never writes any part of your assignment.",
  },
  {
    icon: CalendarDays,
    title: "Scheduled backward around your classes",
    body:
      "Plain TypeScript fits study sessions into your real free time before each due date, working backward with the safety buffer you choose. Re-plan any time — done sessions stay done.",
  },
  {
    icon: Palette,
    title: "Stay calm with multiple courses",
    body:
      "Every course gets its own color and short name. Tap any block on Week to expand, tick, move or focus it; tap a course pill to dim the others; toggle Dim classes; or switch to 3-day view on your phone.",
  },
  {
    icon: LifeBuoy,
    title: "When life happens",
    body:
      "Push rest of today to later days, use the focus timer (with partial time logging), re-plan everything in one tap, and export your schedule as .ics or a WhatsApp group summary.",
  },
];

export default function QuickGuideSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // 1.6: the back gesture closes the sheet instead of leaving the app.
  useModalDismiss(open, () => onOpenChange(false));

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay
          className="fixed inset-0 z-50"
          style={{ background: "rgba(16, 23, 36, 0.42)" }}
        />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-[18px] border-2 border-line bg-surface outline-none">
          <div className="flex justify-center pt-3">
            <div
              className="h-1 w-9 shrink-0 rounded-full bg-line"
              aria-hidden="true"
            />
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-7 pt-3.5">
            <div className="flex items-start justify-between gap-3">
              <Drawer.Title className="text-[18px] font-bold leading-snug text-deep-navy">
                How PlanDulu works
              </Drawer.Title>
              <Drawer.Close
                className="flex h-11 shrink-0 items-center justify-center rounded-[8px] px-2 text-[13px] font-semibold text-muted transition-colors hover:text-deep-navy"
                aria-label="Close quick guide"
              >
                Close
              </Drawer.Close>
            </div>

            <ol className="flex flex-col gap-2.5">
              {SECTIONS.map((section) => (
                <li
                  key={section.title}
                  className="flex items-start gap-3 rounded-[16px] border-2 border-line bg-background p-3.5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-primary-surface text-primary-ink">
                    <section.icon size={16} strokeWidth={1.9} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-deep-navy">
                      {section.title}
                    </span>
                    <span className="mt-1 block text-[12px] leading-relaxed text-muted">
                      {section.body}
                    </span>
                  </span>
                </li>
              ))}
            </ol>

            <p className="text-center text-[11.5px] leading-relaxed text-muted">
              Made for Malaysian university students · Asia/Kuala_Lumpur
              (UTC+8)
            </p>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/**
 * Self-contained trigger: a "?" icon button (or a full-width label row
 * when `label` is given) that opens the QuickGuideSheet. Drop-in usable
 * from Settings, empty states and the Getting-Started card.
 */
export function QuickGuideTrigger({
  label,
  className,
}: {
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ariaLabel = "How PlanDulu works";

  return (
    <>
      {label ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ariaLabel}
          className={cn(
            "flex min-h-11 w-full items-center justify-between gap-3 rounded-[16px] border-2 border-line bg-surface p-4 text-left transition-colors hover:border-secondary",
            className,
          )}
        >
          <span className="text-[13px] leading-5 font-semibold text-deep-navy">
            {label}
          </span>
          <span
            className="shrink-0 text-base font-semibold text-muted"
            aria-hidden="true"
          >
            ›
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ariaLabel}
          title={ariaLabel}
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center btn-outline bg-surface text-muted hover:text-deep-navy",
            className,
          )}
        >
          <span aria-hidden="true">?</span>
        </button>
      )}
      <QuickGuideSheet open={open} onOpenChange={setOpen} />
    </>
  );
}
