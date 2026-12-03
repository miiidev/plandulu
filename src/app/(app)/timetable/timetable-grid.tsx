"use client";

// Drag-to-draw week grid (phase 2 feature F8) — an alternative INPUT
// METHOD for the timetable, not a new data model. It edits the same
// TimetableData.classes array; ALL validation stays in
// timetableValidation.ts (classIssues), so overlaps are rejected with the
// exact same messages as the list editor.
//
// - Drag on empty space creates a class (30-minute snap).
// - Dragging a block's top/bottom edge resizes it.
// - Tapping a block opens the name form.
// - Pointer events only; the list editor stays available as the
//   accessible fallback (Grid / List toggle in the parent).

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Class } from "@/lib/schedule/types";
import {
  classIssues,
  DAY_NAMES,
  type ValidationIssue,
} from "@/lib/timetableValidation";
import {
  classRows,
  dragRange,
  GRID_END_MIN,
  GRID_ROWS,
  GRID_SLOT_MIN,
  GRID_START_MIN,
  slotToHhmm,
} from "@/lib/timetableGrid";

const GUTTER = 40; // px width of the time-label column
const ROW_H = 16; // px per 30-minute slot

interface Props {
  classes: Class[];
  /** Receives the full new classes array (parent flips `skipped`). */
  onChange: (classes: Class[]) => void;
}

interface Draft {
  id: string | null;
  day: number;
  start: string;
  end: string;
  name: string;
}

interface ResizeState {
  id: string;
  day: number;
  edge: "start" | "end";
  /** Working times in minutes since midnight. */
  startMin: number;
  endMin: number;
}

function minutesToHhmm(minutes: number): string {
  const clamped = Math.max(GRID_START_MIN, Math.min(GRID_END_MIN, minutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Issues that matter for drag gestures (name is filled in afterwards). */
function gestureIssues(
  cls: { day: number; start: string; end: string; name: string },
  existing: Class[],
  excludeId?: string,
): ValidationIssue[] {
  return classIssues(cls, existing, excludeId).filter((i) => i.field !== "name");
}

export default function TimetableGrid({ classes, onChange }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const justResized = useRef(false);
  const [createDrag, setCreateDrag] = useState<{
    day: number;
    start: number;
    end: number;
  } | null>(null);
  const [resize, setResize] = useState<ResizeState | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);

  function locate(e: ReactPointerEvent): { day: number; row: number } | null {
    const body = bodyRef.current;
    if (!body) return null;
    const rect = body.getBoundingClientRect();
    const colWidth = (rect.width - GUTTER) / 7;
    const day = Math.floor((e.clientX - rect.left - GUTTER) / colWidth);
    if (day < 0 || day > 6) return null;
    const row = Math.floor((e.clientY - rect.top) / ROW_H);
    return {
      day,
      row: Math.max(0, Math.min(GRID_ROWS - 1, row)),
    };
  }

  function startCreate(e: ReactPointerEvent) {
    const loc = locate(e);
    if (!loc) return;
    setIssues([]);
    setDraft(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    setCreateDrag({ day: loc.day, start: loc.row, end: loc.row });
  }

  function startResize(e: ReactPointerEvent, cls: Class, edge: "start" | "end") {
    setIssues([]);
    setDraft(null);
    bodyRef.current?.setPointerCapture(e.pointerId);
    setResize({
      id: cls.id,
      day: cls.day,
      edge,
      startMin: toMinutes(cls.start),
      endMin: toMinutes(cls.end),
    });
  }

  function onPointerMove(e: ReactPointerEvent) {
    if (createDrag) {
      const loc = locate(e);
      if (!loc || loc.day !== createDrag.day) return;
      setCreateDrag({ ...createDrag, end: loc.row });
      return;
    }
    if (resize) {
      const loc = locate(e);
      if (!loc || loc.day !== resize.day) return;
      const slotStart = GRID_START_MIN + loc.row * GRID_SLOT_MIN;
      if (resize.edge === "start") {
        setResize({
          ...resize,
          startMin: Math.max(GRID_START_MIN, Math.min(slotStart, resize.endMin - GRID_SLOT_MIN)),
        });
      } else {
        setResize({
          ...resize,
          endMin: Math.min(GRID_END_MIN, Math.max(slotStart + GRID_SLOT_MIN, resize.startMin + GRID_SLOT_MIN)),
        });
      }
    }
  }

  function onPointerUp() {
    justResized.current = false;
    if (createDrag) {
      const range = dragRange(createDrag.start, createDrag.end);
      const day = createDrag.day;
      setCreateDrag(null);
      if (!range) return;
      const start = slotToHhmm(range.start);
      const end = minutesToHhmm(GRID_START_MIN + (range.end + 1) * GRID_SLOT_MIN);
      const found = gestureIssues({ day, start, end, name: "Class" }, classes);
      if (found.length > 0) {
        setIssues(found);
        return;
      }
      setDraft({ id: null, day, start, end, name: "" });
      return;
    }
    if (resize) {
      const start = minutesToHhmm(resize.startMin);
      const end = minutesToHhmm(resize.endMin);
      const found = gestureIssues(
        { day: resize.day, start, end, name: "Class" },
        classes,
        resize.id,
      );
      const id = resize.id;
      setResize(null);
      if (found.length > 0) {
        setIssues(found); // the block snaps back (preview simply stops)
        return;
      }
      justResized.current = true;
      onChange(
        classes.map((c) => (c.id === id ? { ...c, start, end } : c)),
      );
    }
  }

  function tapBlock(cls: Class) {
    // A resize gesture ending on the block must not open the form.
    if (justResized.current) {
      justResized.current = false;
      return;
    }
    setIssues([]);
    setDraft({ id: cls.id, day: cls.day, start: cls.start, end: cls.end, name: cls.name });
  }

  function submitDraft() {
    if (!draft) return;
    const errors = classIssues(
      { day: draft.day, start: draft.start, end: draft.end, name: draft.name },
      classes,
      draft.id ?? undefined,
    );
    if (errors.length > 0) {
      setIssues(errors);
      return;
    }
    setIssues([]);
    if (draft.id) {
      onChange(
        classes.map((c) =>
          c.id === draft.id
            ? { ...c, day: draft.day, start: draft.start, end: draft.end, name: draft.name.trim() }
            : c,
        ),
      );
    } else {
      onChange([
        ...classes,
        {
          id: crypto.randomUUID(),
          day: draft.day,
          start: draft.start,
          end: draft.end,
          name: draft.name.trim(),
        },
      ]);
    }
    setDraft(null);
  }

  function removeDraft() {
    if (!draft?.id) return;
    onChange(classes.filter((c) => c.id !== draft.id));
    setDraft(null);
    setIssues([]);
  }

  function displayTimes(id: string): { startMin: number; endMin: number } | null {
    if (resize?.id === id) {
      return { startMin: resize.startMin, endMin: resize.endMin };
    }
    const cls = classes.find((c) => c.id === id);
    if (!cls) return null;
    return { startMin: toMinutes(cls.start), endMin: toMinutes(cls.end) };
  }

  const hourRows = Array.from(
    { length: (GRID_END_MIN - GRID_START_MIN) / 60 + 1 },
    (_, i) => GRID_START_MIN + i * 60,
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Day header */}
      <div className="flex">
        <div className="shrink-0" style={{ width: GUTTER }} />
        <div className="grid flex-1 grid-cols-7 gap-px">
          {DAY_NAMES.map((name) => (
            <div key={name} className="text-center text-[10px] font-semibold text-zinc-600">
              {name}
            </div>
          ))}
        </div>
      </div>

      {/* Grid body */}
      <div
        ref={bodyRef}
        onPointerDown={(e) => {
          // Background only — blocks and handles stop propagation.
          startCreate(e);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative touch-none select-none rounded-xl border border-zinc-200 shadow-sm bg-white"
        style={{
          height: GRID_ROWS * ROW_H,
          backgroundImage:
            // Half-hour lines (light) + hour lines (stronger).
            `repeating-linear-gradient(to bottom, #f4f4f5 0, #f4f4f5 1px, transparent 1px, transparent ${ROW_H}px),` +
            `repeating-linear-gradient(to bottom, #e4e4e7 0, #e4e4e7 1px, transparent 1px, transparent ${ROW_H * 2}px),` +
            `linear-gradient(to right, transparent calc(${100 / 7}% - 1px), #e4e4e7 calc(${100 / 7}% - 1px), #e4e4e7 ${100 / 7}%)`,
          backgroundSize: `auto, auto, ${100 / 7}% 100%`,
          // Vertical lines repeat across the columns area only.
          backgroundPosition: `0 0, 0 0, ${GUTTER}px 0`,
          backgroundRepeat: "repeat-x, repeat-x, no-repeat",
        }}
      >
        {/* Time labels */}
        {hourRows.map((minutes) => {
          const top = ((minutes - GRID_START_MIN) / GRID_SLOT_MIN) * ROW_H;
          return (
            <div
              key={minutes}
              className="absolute text-[9px] text-zinc-400"
              style={{ left: 4, top: top - 5 }}
            >
              {minutesToHhmm(minutes)}
            </div>
          );
        })}

        {/* Drag-create preview */}
        {createDrag ? (
          <div
            className="absolute rounded bg-teal-600/20 border border-dashed border-teal-700"
            style={{
              left: `calc(${GUTTER}px + (100% - ${GUTTER}px) / 7 * ${createDrag.day} + 1px)`,
              width: `calc((100% - ${GUTTER}px) / 7 - 2px)`,
              top: Math.min(createDrag.start, createDrag.end) * ROW_H,
              height: (Math.abs(createDrag.end - createDrag.start) + 1) * ROW_H,
            }}
          />
        ) : null}

        {/* Class blocks */}
        {classes.map((cls) => {
          const rows = classRows(cls);
          if (!rows) return null;
          const times = displayTimes(cls.id);
          if (!times) return null;
          const topMin = resize?.id === cls.id ? times.startMin : GRID_START_MIN + rows.from * GRID_SLOT_MIN;
          const heightMin = resize?.id === cls.id
            ? times.endMin - times.startMin
            : (rows.to - rows.from) * GRID_SLOT_MIN;
          const top = ((topMin - GRID_START_MIN) / GRID_SLOT_MIN) * ROW_H;
          const height = (heightMin / GRID_SLOT_MIN) * ROW_H;
          return (
            <div
              key={cls.id}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => tapBlock(cls)}
              className={`absolute cursor-pointer overflow-hidden rounded bg-teal-600 px-1 text-white ${
                draft?.id === cls.id ? "ring-2 ring-teal-800" : ""
              }`}
              style={{
                left: `calc(${GUTTER}px + (100% - ${GUTTER}px) / 7 * ${cls.day} + 1px)`,
                width: `calc((100% - ${GUTTER}px) / 7 - 2px)`,
                top,
                height,
              }}
              role="button"
              aria-label={`${cls.name}, ${DAY_NAMES[cls.day]} ${cls.start} to ${cls.end}`}
            >
              <span className="block truncate text-[9px] leading-[14px]">{cls.name}</span>
              {/* Resize edge handles */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  startResize(e, cls, "start");
                }}
                className="absolute inset-x-0 top-0 h-2 cursor-ns-resize"
                aria-hidden="true"
              />
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  startResize(e, cls, "end");
                }}
                className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                aria-hidden="true"
              />
            </div>
          );
        })}
      </div>

      {/* Issues from gestures or the form (same messages as the list editor) */}
      {issues.length > 0 ? (
        <div role="alert" className="flex flex-col gap-1 text-xs text-red-600">
          {issues.map((issue) => (
            <p key={issue.message}>{issue.message}</p>
          ))}
        </div>
      ) : null}

      {/* Name form (after drag-create or tap) */}
      {draft ? (
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3">
          <p className="text-xs font-semibold text-zinc-700">
            {draft.id ? `Edit class — ${DAY_NAMES[draft.day]}` : `Name this class — ${DAY_NAMES[draft.day]}`}
          </p>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="Class name, e.g. Data Structures"
            maxLength={100}
            aria-label="Class name"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={draft.start}
              onChange={(e) => setDraft({ ...draft, start: e.target.value })}
              aria-label="Start time"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
            />
            <span className="text-sm text-zinc-500">to</span>
            <input
              type="time"
              value={draft.end}
              onChange={(e) => setDraft({ ...draft, end: e.target.value })}
              aria-label="End time"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={submitDraft}
              className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white"
            >
              {draft.id ? "Update" : "Add class"}
            </button>
            {draft.id ? (
              <button
                type="button"
                onClick={removeDraft}
                className="h-11 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
              >
                Delete
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setIssues([]);
              }}
              className="h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      <p className="text-xs text-zinc-500">
        Drag on empty space to add a class. Drag a class&apos;s top or bottom
        edge to resize. Tap a class to rename or delete it.
      </p>
    </div>
  );
}
