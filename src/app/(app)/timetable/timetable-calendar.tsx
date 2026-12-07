"use client";

import { useEffect, useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import type { EventContentArg } from "@fullcalendar/core";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import { ClipboardPaste, Copy, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatHhmm } from "@/lib/dates";
import {
  COURSE_COLOR_KEYS,
  COURSE_COLORS,
  classColorKeyFor,
  getCourseColor,
} from "@/lib/courseColors";
import { formatGapMinutes } from "@/lib/nowView";
import { classToEvent, eventToSlot } from "@/lib/timetableCalendar";
import {
  classIssues,
  duplicateClassToDays,
  durationMinutes,
  pasteClassAtSlot,
  type ValidationIssue,
} from "@/lib/timetableValidation";
import type { Class, CourseColorKey, Day, YMD } from "@/lib/schedule/types";

// The timetable editor's Grid skin, built on FullCalendar and styled to match
// the PlanDulu Figma calendar language with ProReg-style breathing gaps
// between back-to-back subjects:
// - Drag-to-create, drag-to-move, resize, click-to-edit
// - Copy & Paste mode: copy any class, then tap or drag any empty slot on any
//   day/time to stamp copies with the same duration
// - Quick Duplicate to Days: copy one class onto multiple weekdays in one tap
//   without overwriting existing classes on those days.

interface Draft {
  id: string | null;
  day: number;
  start: string;
  end: string;
  name: string;
  color: CourseColorKey | undefined;
}

interface CopiedClass {
  name: string;
  start: string;
  end: string;
  color?: CourseColorKey;
}

interface Props {
  classes: Class[];
  onChange: (classes: Class[]) => void;
}

const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function compactRange(start: Date | null, end: Date | null): string {
  if (!start || !end) return "";
  const fmt = (d: Date) => {
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, "0");
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m}`;
  };
  return `${fmt(start)}–${fmt(end)}`;
}

function renderClassEvent(arg: EventContentArg) {
  const timeText = compactRange(arg.event.start, arg.event.end);
  const colorKey = arg.event.extendedProps?.colorKey as
    | CourseColorKey
    | undefined;
  const tone = colorKey ? getCourseColor(colorKey) : null;
  return (
    <div
      className="flex h-full flex-col justify-between overflow-hidden rounded-[10px] px-1.5 py-1 md:px-2 md:py-1.5"
      style={
        tone
          ? {
              backgroundColor: tone.surface,
              border: `1.5px solid ${tone.border}`,
              borderLeftWidth: "3px",
              borderLeftColor: tone.bar,
            }
          : {
              backgroundColor: "var(--class)",
              border: "1px solid var(--class-lip)",
            }
      }
    >
      <span className="line-clamp-3 break-words text-[9.5px] font-semibold leading-[1.2] text-deep-navy md:text-[10.5px]">
        {arg.event.title}
      </span>
      {timeText ? (
        <span
          className="mt-auto hidden truncate font-mono text-[8.5px] tabular sm:block"
          style={{ color: tone ? tone.accent : "var(--class-time)" }}
        >
          {timeText}
        </span>
      ) : null}
    </div>
  );
}

export default function TimetableCalendar({ classes, onChange }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  // Copy/paste clipboard for stamping a class onto other days or times.
  const [copied, setCopied] = useState<CopiedClass | null>(null);
  // Inline "Duplicate to days" selection inside the class editor panel.
  const [dupDays, setDupDays] = useState<Set<Day>>(new Set());

  useEffect(() => {
    if (!copied) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCopied(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copied]);

  const weekStart = useMemo(() => {
    const now = new Date();
    const monday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - ((now.getDay() + 6) % 7),
    );
    const y = monday.getFullYear(),
      m = monday.getMonth() + 1,
      d = monday.getDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` as YMD;
  }, []);

  const events = useMemo(
    () =>
      classes.map((cls) => {
        const ev = classToEvent(cls, weekStart);
        const colorKey = cls.color ?? classColorKeyFor(cls.name, classes);
        return {
          ...ev,
          extendedProps: { colorKey },
        };
      }),
    [classes, weekStart],
  );

  function issuesFor(
    slot: { day: number; start: string; end: string; name: string },
    excludeId?: string,
  ): ValidationIssue[] {
    return classIssues(slot, classes, excludeId);
  }

  function pasteInto(day: Day, start: string, end?: string) {
    if (!copied) return;
    const result = pasteClassAtSlot(
      copied,
      { day, start, end },
      classes,
      () => `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    );
    if (!result.ok) {
      setIssues(result.issues);
      return;
    }
    setIssues([]);
    onChange([...classes, result.created]);
    toast.success(
      `Pasted "${result.created.name}" on ${DAY_OPTIONS[day]} ${formatHhmm(result.created.start)}–${formatHhmm(result.created.end)}.`,
    );
  }

  function handleDateClick(info: { date: Date }) {
    if (!copied) return;
    // Tap any empty slot while in Paste Mode -> stamp with preserved duration!
    const endDummy = new Date(info.date.getTime() + 30 * 60_000);
    const slot = eventToSlot(info.date, endDummy);
    pasteInto(slot.day as Day, slot.start);
  }

  function handleSelect(info: { start: Date; end: Date }) {
    const slot = eventToSlot(info.start, info.end);
    if (copied) {
      // Single click triggers a 30-min selection; preserve original duration
      // unless the user deliberately dragged a longer custom span.
      const draggedMin = durationMinutes(slot.start, slot.end);
      pasteInto(
        slot.day as Day,
        slot.start,
        draggedMin > 30 ? slot.end : undefined,
      );
      return;
    }
    const found = issuesFor({ ...slot, name: "Class" });
    if (found.length > 0) {
      setIssues(found);
      return;
    }
    setIssues([]);
    setDupDays(new Set());
    setDraft({
      id: null,
      day: slot.day,
      start: slot.start,
      end: slot.end,
      name: "",
      color: undefined,
    });
  }

  function handleEventClick(info: { event: { id: string } }) {
    const cls = classes.find((c) => c.id === info.event.id);
    if (!cls) return;
    setIssues([]);
    setDupDays(new Set());
    setDraft({
      id: cls.id,
      day: cls.day,
      start: cls.start,
      end: cls.end,
      name: cls.name,
      color: cls.color,
    });
  }

  function handleDrop(info: {
    event: { id: string; start: Date | null; end: Date | null };
    revert: () => void;
  }) {
    if (!info.event.start || !info.event.end) {
      info.revert();
      return;
    }
    const slot = eventToSlot(info.event.start, info.event.end);
    const found = issuesFor({ ...slot, name: "Class" }, info.event.id);
    if (found.length > 0) {
      setIssues(found);
      info.revert();
      return;
    }
    setIssues([]);
    onChange(
      classes.map((c) =>
        c.id === info.event.id
          ? { ...c, day: slot.day, start: slot.start, end: slot.end }
          : c,
      ),
    );
  }

  function handleResize(info: {
    event: { id: string; start: Date | null; end: Date | null };
    revert: () => void;
  }) {
    if (!info.event.start || !info.event.end) {
      info.revert();
      return;
    }
    const slot = eventToSlot(info.event.start, info.event.end);
    const found = issuesFor({ ...slot, name: "Class" }, info.event.id);
    if (found.length > 0) {
      setIssues(found);
      info.revert();
      return;
    }
    setIssues([]);
    onChange(
      classes.map((c) =>
        c.id === info.event.id
          ? { ...c, day: slot.day, start: slot.start, end: slot.end }
          : c,
      ),
    );
  }

  function submitDraft() {
    if (!draft) return;
    const found = issuesFor(
      { day: draft.day, start: draft.start, end: draft.end, name: draft.name },
      draft.id ?? undefined,
    );
    if (found.length > 0) {
      setIssues(found);
      return;
    }
    setIssues([]);
    const trimmed = draft.name.trim();
    // Subject color applies to EVERY class with the same subject name.
    if (draft.id) {
      onChange(
        classes.map((c) => {
          if (c.id === draft.id) {
            const base: Class = {
              id: c.id,
              day: draft.day,
              start: draft.start,
              end: draft.end,
              name: trimmed,
            };
            return draft.color ? { ...base, color: draft.color } : base;
          }
          if (c.name === trimmed) {
            const base: Class = {
              id: c.id,
              day: c.day,
              start: c.start,
              end: c.end,
              name: c.name,
            };
            return draft.color ? { ...base, color: draft.color } : base;
          }
          return c;
        }),
      );
    } else {
      const updated = classes.map((c) => {
        if (c.name !== trimmed || !draft.color) return c;
        return { ...c, color: draft.color };
      });
      const created: Class = {
        id: `cls-${Date.now()}`,
        day: draft.day,
        start: draft.start,
        end: draft.end,
        name: trimmed,
        ...(draft.color ? { color: draft.color } : {}),
      };
      onChange([...updated, created]);
    }
    setDraft(null);
  }

  function startCopyFromDraft() {
    if (!draft || !draft.name.trim()) return;
    setCopied({
      name: draft.name.trim(),
      start: draft.start,
      end: draft.end,
      ...(draft.color ? { color: draft.color } : {}),
    });
    setDraft(null);
    setIssues([]);
    toast.success(
      `Copied "${draft.name.trim()}" — tap any empty slot to paste.`,
    );
  }

  function toggleDupDay(day: Day) {
    setDupDays((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  function applyDuplicateToDays() {
    if (!draft || !draft.name.trim() || dupDays.size === 0) return;
    const targets = Array.from(dupDays).sort((a, b) => a - b);
    const { added, skipped } = duplicateClassToDays(
      {
        name: draft.name.trim(),
        start: draft.start,
        end: draft.end,
        ...(draft.color ? { color: draft.color } : {}),
      },
      targets,
      classes,
      () => `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    );
    if (added.length > 0) {
      onChange([...classes, ...added]);
      const dayLabels = added.map((c) => DAY_OPTIONS[c.day]).join(", ");
      toast.success(
        skipped.length > 0
          ? `Duplicated to ${dayLabels} (${skipped.length} skipped due to overlap).`
          : `Duplicated "${draft.name.trim()}" to ${dayLabels}.`,
      );
    }
    if (skipped.length > 0) {
      setIssues(
        skipped.map((s) => ({ field: `day:${s.day}`, message: s.reason })),
      );
    } else {
      setIssues([]);
    }
    setDupDays(new Set());
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Paste Mode active banner */}
      {copied ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-secondary bg-primary-surface px-3.5 py-2.5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-primary text-white">
              <ClipboardPaste size={15} strokeWidth={2} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-deep-navy">
                Paste mode: {copied.name}{" "}
                <span className="font-mono text-[11px] font-normal text-primary">
                  ({formatGapMinutes(durationMinutes(copied.start, copied.end))}
                  )
                </span>
              </p>
              <p className="text-[11.5px] text-muted">
                Tap or drag any empty time slot to stamp a copy.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCopied(null)}
            className="inline-flex h-9 shrink-0 items-center gap-1 btn-pandan px-3 text-[12px]"
          >
            <X size={13} strokeWidth={2.2} aria-hidden />
            Done
          </button>
        </div>
      ) : null}

      {/* Figma-matched framed 7-day calendar card with ProReg subject gaps */}
      <div
        className={cn(
          "plandulu-fc overflow-hidden rounded-[12px] border bg-surface transition-colors",
          copied ? "border-primary ring-2 ring-primary/15" : "border-line",
        )}
      >
        <FullCalendar
          plugins={[timeGridPlugin, interactionPlugin]}
          initialView="timeGridWeek"
          firstDay={1}
          headerToolbar={false}
          height="auto"
          allDaySlot={false}
          slotMinTime="08:00:00"
          slotMaxTime="22:00:00"
          slotDuration="00:30:00"
          slotLabelInterval="02:00:00"
          slotLabelFormat={{
            hour: "numeric",
            meridiem: "short",
          }}
          snapDuration="00:30:00"
          nowIndicator={false}
          selectable
          selectMirror
          editable
          eventStartEditable
          eventDurationEditable
          dayMaxEventRows={false}
          events={events}
          eventContent={renderClassEvent}
          dateClick={handleDateClick}
          select={handleSelect}
          eventClick={handleEventClick}
          eventDrop={handleDrop}
          eventResize={handleResize}
          dayHeaderFormat={{ weekday: "short" }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3.5 py-2.5 text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-0.5" aria-hidden>
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: COURSE_COLORS.indigo.bar }}
              />
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: COURSE_COLORS.teal.bar }}
              />
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: COURSE_COLORS.plum.bar }}
              />
            </span>
            <span>Color-coded by subject</span>
          </span>
          <span>
            {copied
              ? "Tap any empty slot to paste · Esc to exit"
              : "Drag to add · Tap a class to edit, color, copy, or duplicate"}
          </span>
        </div>
      </div>

      {issues.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
        >
          {issues.map((issue, idx) => (
            <p key={`${issue.field}-${idx}`}>{issue.message}</p>
          ))}
        </div>
      ) : null}

      {draft ? (
        <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] leading-5 font-semibold text-deep-navy">
              {draft.id ? "Edit class" : "Name this class"} —{" "}
              {DAY_OPTIONS[draft.day]}
            </p>
            {draft.name.trim() ? (
              <button
                type="button"
                onClick={startCopyFromDraft}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-secondary bg-primary-surface px-3 text-[12px] font-semibold text-primary-ink transition-colors hover:bg-secondary/50"
              >
                <Copy size={13} strokeWidth={2} aria-hidden />
                Copy to paste…
              </button>
            ) : null}
          </div>

          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="Class name (e.g. CMSK 1715)"
            maxLength={100}
            className="h-11 rounded-[10px] border-2 border-line bg-background px-3 text-[13px] leading-5 text-deep-navy focus:border-primary focus:bg-surface focus:outline-none"
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-muted">
              Subject color
            </span>
            <div
              className="flex flex-wrap items-center gap-2"
              role="radiogroup"
              aria-label="Subject color"
            >
              {COURSE_COLOR_KEYS.map((key) => {
                const dot = COURSE_COLORS[key];
                const selected = draft.color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={dot.label}
                    title={dot.label}
                    onClick={() =>
                      setDraft({ ...draft, color: selected ? undefined : key })
                    }
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-full transition-[transform,box-shadow] active:scale-95",
                      selected &&
                        "ring-2 ring-deep-navy ring-offset-2 ring-offset-surface",
                    )}
                    style={{ backgroundColor: dot.bar }}
                  />
                );
              })}
              <button
                type="button"
                aria-label="Auto color"
                title="Auto color"
                disabled={draft.color === undefined}
                onClick={() => setDraft({ ...draft, color: undefined })}
                className="flex h-8 min-w-8 items-center justify-center rounded-full border-2 border-dashed border-line px-2 font-mono text-[9.5px] font-bold text-muted disabled:opacity-40"
              >
                Auto
              </button>
            </div>
            {draft.name.trim() ? (
              <p className="text-[10.5px] leading-snug text-muted">
                Applies to every &ldquo;{draft.name.trim()}&rdquo; class in your
                timetable.
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="cal-day"
              className="text-xs font-semibold text-muted"
            >
              Day
            </label>
            <select
              id="cal-day"
              value={draft.day}
              onChange={(e) =>
                setDraft({ ...draft, day: Number(e.target.value) })
              }
              className="h-11 flex-1 rounded-[8px] border border-line bg-surface px-2.5 text-[13px] leading-5 text-deep-navy"
            >
              {DAY_OPTIONS.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="cal-start"
                className="text-xs font-semibold text-muted"
              >
                Start
              </label>
              <input
                id="cal-start"
                type="time"
                value={draft.start}
                onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                className="h-11 rounded-[8px] border border-line bg-surface px-3 font-mono text-[13px] leading-5 tabular text-deep-navy"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="cal-end"
                className="text-xs font-semibold text-muted"
              >
                End
              </label>
              <input
                id="cal-end"
                type="time"
                value={draft.end}
                onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                className="h-11 rounded-[8px] border border-line bg-surface px-3 font-mono text-[13px] leading-5 tabular text-deep-navy"
              />
            </div>
          </div>

          {/* Quick Duplicate to other weekdays (same time, non-destructive) */}
          {draft.id && draft.name.trim() ? (
            <div className="flex flex-col gap-2 rounded-[16px] border-2 border-line bg-background p-3">
              <p className="text-[11.5px] font-semibold text-deep-navy">
                Duplicate this slot ({formatHhmm(draft.start)}–
                {formatHhmm(draft.end)}) to other days
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DAY_OPTIONS.map((label, idx) => {
                  if (idx === draft.day) return null;
                  const day = idx as Day;
                  const active = dupDays.has(day);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleDupDay(day)}
                      aria-pressed={active}
                      className={cn(
                        "h-9 min-w-[44px] rounded-[8px] px-2.5 text-[12px] font-semibold transition-colors",
                        active
                          ? "bg-primary text-white"
                          : "border border-line bg-surface text-muted hover:text-deep-navy",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {dupDays.size > 0 ? (
                <button
                  type="button"
                  onClick={applyDuplicateToDays}
                  className="h-10 self-start btn-pandan px-4 text-[12px]"
                >
                  Duplicate to {dupDays.size} day{dupDays.size === 1 ? "" : "s"}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="mt-1 flex gap-2">
            <button
              type="button"
              onClick={submitDraft}
              disabled={!draft.name.trim()}
              className="h-11 flex-1 btn-pandan text-[13px] leading-5 disabled:opacity-50"
            >
              {draft.id ? "Save changes" : "Add class"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setIssues([]);
                setDupDays(new Set());
              }}
              className="h-11 rounded-[8px] border border-line bg-surface px-4 text-[13px] leading-5 font-medium text-deep-navy hover:bg-background"
            >
              Cancel
            </button>
            {draft.id ? (
              <button
                type="button"
                onClick={() => {
                  onChange(classes.filter((c) => c.id !== draft.id));
                  setDraft(null);
                  setDupDays(new Set());
                }}
                className="h-11 rounded-[10px] border-2 border-danger-border bg-surface px-3 text-xs font-bold text-danger transition-colors hover:bg-danger-bg"
              >
                Delete
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
