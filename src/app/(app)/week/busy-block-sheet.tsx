"use client";

import { useState } from "react";
import { Drawer } from "vaul";
import { busyIssues, type ValidationIssue } from "@/lib/timetableValidation";
import type { Busy } from "@/lib/schedule/types";
import { formatHhmm } from "@/lib/dates";
import { useModalDismiss } from "@/lib/useModalDismiss";

// 1.5: quick one-off busy block sheet on /week — { date, start, end, label }
// in one step: saves the timetable and re-plans all plans (the parent
// handles persistence; this sheet only collects and validates the block).

interface BusyBlockSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Today (YYYY-MM-DD) — the default date for the new block. */
  today: string;
  busy: boolean;
  onSubmit: (block: Busy) => void;
}

export default function BusyBlockSheet({
  open,
  onOpenChange,
  today,
  busy,
  onSubmit,
}: BusyBlockSheetProps) {
  const [date, setDate] = useState(today);
  const [start, setStart] = useState("18:00");
  const [end, setEnd] = useState("20:00");
  const [note, setNote] = useState("");
  const [issues, setIssues] = useState<ValidationIssue[]>([]);

  // 1.6: the back gesture closes the sheet instead of leaving the app.
  useModalDismiss(open, () => onOpenChange(false));

  function submit() {
    const errors = busyIssues({ date, start, end, note });
    if (errors.length > 0) {
      setIssues(errors);
      return;
    }
    setIssues([]);
    const block: Busy = {
      id: crypto.randomUUID(),
      date,
      start: start === "" ? null : start,
      end: end === "" ? null : end,
      note: note.trim(),
    };
    onSubmit(block);
    // Reset for the next open (keep the last-used times as a convenience).
    setNote("");
    onOpenChange(false);
  }

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          // Re-seed the date each time it opens so it never goes stale.
          setDate(today);
          setIssues([]);
        }
        onOpenChange(next);
      }}
    >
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
            <div>
              <Drawer.Title className="text-[18px] font-bold leading-snug text-deep-navy">
                Add a busy block
              </Drawer.Title>
              <p className="mt-1 text-[12.5px] leading-snug text-muted">
                Block one time range — an event, an appointment, a trip. Your
                plans re-plan around it immediately.
              </p>
            </div>

            <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-background p-4">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="busy-date"
                  className="text-[11.5px] font-semibold text-foreground"
                >
                  Date
                </label>
                <input
                  id="busy-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setIssues([]);
                  }}
                  className="h-11 rounded-[8px] border border-line bg-surface px-3 font-mono text-[13px] leading-5 tabular text-deep-navy"
                />
              </div>

              <div className="flex items-end gap-2">
                <div className="flex flex-1 flex-col gap-1">
                  <label
                    htmlFor="busy-start"
                    className="text-[11.5px] font-semibold text-foreground"
                  >
                    From
                  </label>
                  <input
                    id="busy-start"
                    type="time"
                    value={start}
                    onChange={(e) => {
                      setStart(e.target.value);
                      setIssues([]);
                    }}
                    aria-label="Busy start time"
                    className="h-11 rounded-[8px] border border-line bg-surface px-3 font-mono text-[13px] leading-5 tabular text-deep-navy"
                  />
                </div>
                <span className="pb-3 text-[13px] leading-5 text-muted">to</span>
                <div className="flex flex-1 flex-col gap-1">
                  <label
                    htmlFor="busy-end"
                    className="text-[11.5px] font-semibold text-foreground"
                  >
                    To
                  </label>
                  <input
                    id="busy-end"
                    type="time"
                    value={end}
                    onChange={(e) => {
                      setEnd(e.target.value);
                      setIssues([]);
                    }}
                    aria-label="Busy end time"
                    className="h-11 rounded-[8px] border border-line bg-surface px-3 font-mono text-[13px] leading-5 tabular text-deep-navy"
                  />
                </div>
              </div>

              <p className="font-mono text-[10.5px] tabular text-muted">
                {start && end && start < end
                  ? `${formatHhmm(start)} – ${formatHhmm(end)} on the selected date`
                  : "Leave both times empty for an all-day block"}
              </p>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="busy-note"
                  className="text-[11.5px] font-semibold text-foreground"
                >
                  Label (optional)
                </label>
                <input
                  id="busy-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Family dinner"
                  maxLength={200}
                  className="h-11 rounded-[8px] border border-line bg-surface px-3 text-[13px] leading-5 text-deep-navy"
                />
              </div>

              {issues.map((issue) => (
                <p key={issue.message} role="alert" className="text-xs text-danger">
                  {issue.message}
                </p>
              ))}
            </div>

            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="h-11 btn-pandan text-[13px] leading-5 disabled:opacity-50"
            >
              Block it &amp; re-plan
            </button>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
