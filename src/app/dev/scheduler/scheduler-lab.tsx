"use client";

import { useMemo, useState } from "react";
import { formatHhmm, formatYMD } from "@/lib/dates";
import { moveSession } from "@/lib/schedule/move";
import { schedule } from "@/lib/schedule/schedule";
import type {
  ScheduleInput,
  ScheduleResult,
  ScheduleStep,
  Session,
} from "@/lib/schedule/types";

// ---------------------------------------------------------------------------
// Presets (the handover's worked examples, plus skipped/re-plan variants)
// ---------------------------------------------------------------------------

const PRESETS: Record<string, () => ScheduleInput> = {
  "A: normal": () => ({
    deliverables: [{ id: "d1", name: "Report", due_date: "2026-12-07", due_time: null, date_confirmed: true }],
    steps: [
      { id: "s1", order: 1, title: "Collect sources", est_hours: 3, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 },
      { id: "s2", order: 2, title: "Draft", est_hours: 4, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 },
      { id: "s3", order: 3, title: "Proofread", est_hours: 2, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 },
    ],
    timetable: {
      version: 1, skipped: false, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4, breakMinutes: 0, preferredTime: null, classes: [], daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "10:00", bufferDays: 1,
  }),
  "B: overload": () => ({
    deliverables: [{ id: "d1", name: "Essay", due_date: "2026-12-04", due_time: null, date_confirmed: true }],
    steps: [1, 2, 3, 4, 5].map((n) => ({
      id: `s${n}`, order: n, title: `Step ${n}`, est_hours: 4, linked_criterion: null,
      deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0,
    })),
    timetable: {
      version: 1, skipped: false, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4, breakMinutes: 0, preferredTime: null, classes: [], daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "10:00", bufferDays: 1,
  }),
  "C: class blocks": () => ({
    deliverables: [{ id: "d1", name: "Report", due_date: "2026-12-04", due_time: null, date_confirmed: true }],
    steps: [{ id: "s1", order: 1, title: "Write", est_hours: 4, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 }],
    timetable: {
      version: 1, skipped: false, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4,
      breakMinutes: 0, preferredTime: null,
      classes: [{ id: "c1", day: 3, start: "14:00", end: "16:00", name: "Lecture" }],
      daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "12:00", bufferDays: 1,
  }),
  "D: mixed": () => ({
    deliverables: [
      { id: "d1", name: "Report", due_date: "2026-12-05", due_time: null, date_confirmed: true },
      { id: "d2", name: "Slides", due_date: "2026-12-08", due_time: null, date_confirmed: false },
    ],
    steps: [
      { id: "a1", order: 1, title: "Report body", est_hours: 6, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 },
      { id: "b1", order: 2, title: "Slides", est_hours: 3, linked_criterion: null, deliverable_id: "d2", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 },
      { id: "c1", order: 3, title: "Shared reading", est_hours: 5, linked_criterion: null, deliverable_id: null, uncertain: false, done: false, sessions: [], unscheduled_hours: 0 },
    ],
    timetable: {
      version: 1, skipped: false, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4, breakMinutes: 0, preferredTime: null, classes: [], daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "10:00", bufferDays: 1,
  }),
  "E: skipped timetable": () => ({
    deliverables: [{ id: "d1", name: "Report", due_date: "2026-12-07", due_time: null, date_confirmed: true }],
    steps: [{ id: "s1", order: 1, title: "Write", est_hours: 8, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 }],
    timetable: {
      version: 1, skipped: true, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4, breakMinutes: 0, preferredTime: null, classes: [], daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "10:00", bufferDays: 1,
  }),
  "F: re-plan": () => ({
    deliverables: [{ id: "d1", name: "Report", due_date: "2026-12-05", due_time: null, date_confirmed: true }],
    steps: [{
      id: "s1", order: 1, title: "Draft", est_hours: 6, linked_criterion: null,
      deliverable_id: "d1", uncertain: false, done: false,
      sessions: [
        { id: "s1-1", date: "2026-12-03", start: "08:00", end: "10:00", done: true },
        { id: "s1-2", date: "2026-12-03", start: "13:00", end: "14:00", done: false },
      ],
      unscheduled_hours: 0,
    }],
    timetable: {
      version: 1, skipped: false, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4, breakMinutes: 0, preferredTime: null, classes: [], daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "10:00", bufferDays: 1,
  }),
  // F7 demo: 15-minute breaks between sessions, evening-first placement.
  "G: breaks + evenings": () => ({
    deliverables: [{ id: "d1", name: "Report", due_date: "2026-12-07", due_time: null, date_confirmed: true }],
    steps: [{ id: "s1", order: 1, title: "Draft", est_hours: 6, linked_criterion: null, deliverable_id: "d1", uncertain: false, done: false, sessions: [], unscheduled_hours: 0 }],
    timetable: {
      version: 1, skipped: false, studyWindow: { start: "08:00", end: "22:00" },
      maxHoursPerDay: 4, breakMinutes: 15, preferredTime: "evening", classes: [], daysOff: [], busy: [],
    },
    today: "2026-12-03", now: "10:00", bufferDays: 1,
  }),
};

// ---------------------------------------------------------------------------
// Lab
// ---------------------------------------------------------------------------

interface FlatSession extends Session {
  stepTitle: string;
  stepId: string;
}

export default function SchedulerLab() {
  const [text, setText] = useState(() => JSON.stringify(PRESETS["A: normal"](), null, 2));
  const [result, setResult] = useState<ScheduleResult | null>(null);
  const [input, setInput] = useState<ScheduleInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function loadPreset(name: string) {
    const preset = PRESETS[name]();
    setText(JSON.stringify(preset, null, 2));
    setResult(null);
    setInput(null);
    setError(null);
    setNote(null);
  }

  function run() {
    setNote(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setError(`Invalid JSON: ${(e as Error).message}`);
      return;
    }
    try {
      const value = parsed as ScheduleInput;
      if (!Array.isArray(value.steps) || !Array.isArray(value.deliverables)) {
        throw new Error("Input needs 'steps' and 'deliverables' arrays.");
      }
      setError(null);
      setInput(value);
      setResult(schedule(value));
    } catch (e) {
      setError(`Scheduler error: ${(e as Error).message}`);
    }
  }

  function move(stepId: string, session: Session) {
    if (!result || !input) return;
    const moved = moveSession({
      stepId,
      session,
      steps: result.steps,
      deliverables: input.deliverables,
      timetable: input.timetable,
      today: input.today,
      now: input.now,
      bufferDays: input.bufferDays,
    });
    if ("error" in moved) {
      setNote("No free time before the deadline.");
      return;
    }
    setResult({
      ...result,
      steps: result.steps.map((s: ScheduleStep): ScheduleStep =>
        s.id === stepId
          ? { ...s, sessions: s.sessions.map((x) => (x.id === session.id ? moved.session : x)) }
          : s,
      ),
    });
    setNote(
      `Moved to ${formatYMD(moved.session.date)} ${formatHhmm(moved.session.start)}–${formatHhmm(moved.session.end)}.`,
    );
  }

  const flatSessions = useMemo<FlatSession[]>(() => {
    if (!result) return [];
    const out: FlatSession[] = [];
    for (const s of result.steps) {
      for (const session of s.sessions) {
        out.push({ ...session, stepTitle: s.title, stepId: s.id });
      }
    }
    return out.sort((a, b) =>
      a.date === b.date ? a.start.localeCompare(b.start) : a.date.localeCompare(b.date),
    );
  }, [result]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {Object.keys(PRESETS).map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => loadPreset(name)}
            className="h-10 rounded-[8px] border border-line px-3 text-xs font-medium"
          >
            {name}
          </button>
        ))}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={16}
        spellCheck={false}
        className="w-full rounded-[16px] border-2 border-line p-3 font-mono text-xs"
      />

      <button
        type="button"
        onClick={run}
        className="h-11 btn-pandan px-4 text-[13px] leading-5"
      >
        Run scheduler
      </button>

      {error ? (
        <p
          role="alert"
          className="rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
        >
          {error}
        </p>
      ) : null}
      {note ? <p className="text-[13px] leading-5 text-primary">{note}</p> : null}

      {result ? (
        <section className="flex flex-col gap-4">
          {result.overload.length > 0 ? (
            <div className="rounded-[12px] bg-[var(--urgent-bg)] p-3 text-[13px] leading-5 text-[var(--urgent-text)]">
              {result.overload.map((o) => (
                <p key={o.deliverableId}>
                  About {o.hoursShort} hours do not fit before {o.deliverableId} is due.
                </p>
              ))}
            </div>
          ) : null}

          {result.needsDate.length > 0 ? (
            <p className="text-[13px] leading-5 text-muted">
              Needs a date: {result.needsDate.join(", ")}
            </p>
          ) : null}

          <div className="flex flex-col divide-y divide-line">
            {flatSessions.map((s) => (
              <div key={`${s.stepId}/${s.id}`} className="flex items-center justify-between gap-3 py-2">
                <div className="text-[13px] leading-5">
                  <span className="font-medium">{formatYMD(s.date)} {formatHhmm(s.start)}–{formatHhmm(s.end)}</span>{" "}
                  <span className="text-muted">— {s.stepTitle} {s.done ? "(done)" : ""}</span>
                </div>
                <button
                  type="button"
                  onClick={() => move(s.stepId, s)}
                  disabled={s.done}
                  className="h-9 rounded-[8px] border border-line px-3 text-xs font-medium disabled:opacity-40"
                >
                  Move
                </button>
              </div>
            ))}
          </div>

          {result.steps.some((s) => s.unscheduled_hours > 0) ? (
            <div className="text-[13px] leading-5 text-muted">
              {result.steps
                .filter((s) => s.unscheduled_hours > 0)
                .map((s) => (
                  <p key={s.id}>
                    {s.title}: {s.unscheduled_hours} h unscheduled
                  </p>
                ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
