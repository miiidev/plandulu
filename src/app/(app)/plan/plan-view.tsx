"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatHhmm, formatYMD } from "@/lib/dates";
import { moveSession } from "@/lib/schedule/move";
import { schedule } from "@/lib/schedule/schedule";
import type { PlanData, Session, TimetableData, YMD } from "@/lib/schedule/types";
import {
  groupSessions,
  needsDateDeliverables,
  overloadFromSteps,
  progressByDeliverable,
  type SessionRow,
} from "@/lib/planView";
import { createClient } from "@/lib/supabase/client";
import {
  deletePlan,
  listPlans,
  loadPlan,
  updatePlan,
  updatePlanRow,
  type PlanSummary,
} from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import { downloadPlanIcs } from "@/lib/calendar/ics";
import { rubricRows, UNLINKED } from "@/lib/rubricView";

function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(
    new Date(),
  );
}

function nowInMalaysia(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

interface Current {
  id: string;
  title: string;
  data: PlanData;
}

export default function PlanView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idParam = searchParams.get("id");

  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [current, setCurrent] = useState<Current | null>(null);
  const [timetable, setTimetable] = useState<TimetableData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState<{ today: YMD; now: string } | null>(null);
  const snapshotRef = useRef<PlanData | null>(null);
  // Plan management (gap fixes): rename / edit / delete + empty state.
  const [empty, setEmpty] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Load the plan list, the selected plan (or the most recent) and the
  // timetable. The timetable fetch runs in parallel with the plan chain,
  // and "now" is set immediately (it is just the client clock) so the
  // screen renders as soon as the plan itself is ready. Extracted so
  // plan management (rename/delete) can reload without a navigation.
  const load = useCallback(async () => {
    const supabase = createClient();
    const timetablePromise = loadTimetable(supabase).catch(
      () => null, // fall back to the default timetable rules
    );
    // Yield before the first setState: no synchronous state updates inside
    // the effect body (React cascade rule / hooks lint).
    await Promise.resolve();
    setEmpty(false);
    setNow({ today: todayInMalaysia(), now: nowInMalaysia() });
    try {
      const list = await listPlans(supabase);
      setPlans(list);
      if (list.length === 0) {
        setEmpty(true);
        setTimetable(await timetablePromise);
        return;
      }
      const targetId =
        idParam && list.some((p) => p.id === idParam) ? idParam : list[0]?.id;
      if (!targetId) {
        setTimetable(await timetablePromise);
        return;
      }
      const loaded = await loadPlan(supabase, targetId);
      if (!loaded) {
        setLoadError("That plan could not be loaded.");
        setTimetable(await timetablePromise);
        return;
      }
      setCurrent(loaded);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the plan.");
    }
    setTimetable(await timetablePromise);
  }, [idParam]);

  useEffect(() => {
    // Async continuation keeps the effect body free of synchronous
    // state updates (React cascade rule / hooks lint).
    void Promise.resolve().then(load);
  }, [load]);

  const refreshNow = useCallback(() => {
    setNow({ today: todayInMalaysia(), now: nowInMalaysia() });
  }, []);

  // Plan management (gap fixes): rename, delete.
  async function handleRename() {
    if (!current || !renameDraft.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      const supabase = createClient();
      await updatePlanRow(supabase, current.id, { title: renameDraft });
      const title = renameDraft.trim().slice(0, 200) || current.title;
      setCurrent({ ...current, title });
      setPlans(
        (list) => list?.map((p) => (p.id === current.id ? { ...p, title } : p)) ?? null,
      );
      setRenaming(false);
      setNote("Plan renamed.");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not rename the plan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePlan() {
    if (!current) return;
    setDeleting(true);
    setNote(null);
    try {
      const supabase = createClient();
      await deletePlan(supabase, current.id);
      const remaining = (plans?.length ?? 1) - 1;
      setConfirmDelete(false);
      setPlans((list) => list?.filter((p) => p.id !== current.id) ?? null);
      if (remaining === 0) {
        setEmpty(true);
        setCurrent(null);
      } else {
        setCurrent(null);
        await load(); // pick the most recent remaining plan
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not delete the plan.");
    } finally {
      setDeleting(false);
    }
  }

  /** Apply a change locally, save it, revert on failure. */
  const applyChange = useCallback(
    async (mutate: (data: PlanData) => PlanData) => {
      if (!current) return;
      const previous = current.data;
      const next = mutate(previous);
      setCurrent({ ...current, data: next });
      snapshotRef.current = previous;
      setBusy(true);
      setNote(null);
      try {
        const supabase = createClient();
        await updatePlan(supabase, current.id, next);
      } catch (e) {
        setCurrent({ ...current, data: previous });
        setNote(e instanceof Error ? e.message : "Could not save. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [current],
  );

  function tick(stepId: string, session: Session) {
    void applyChange((data) => ({
      ...data,
      steps: data.steps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) =>
                x.id === session.id ? { ...x, done: !x.done } : x,
              ),
            }
          : s,
      ),
    }));
    if (!session.done) setNote(null);
  }

  function handleMove(stepId: string, session: Session) {
    if (!current || !now) return;
    refreshNow();
    const moved = moveSession({
      stepId,
      session,
      steps: current.data.steps,
      deliverables: current.data.deliverables,
      timetable,
      today: now.today,
      now: now.now,
      bufferDays: current.data.settings.bufferDays,
    });
    if ("error" in moved) {
      setNote("No free time before the deadline.");
      return;
    }
    void applyChange((data) => ({
      ...data,
      steps: data.steps.map((s) =>
        s.id === stepId
          ? {
              ...s,
              sessions: s.sessions.map((x) => (x.id === session.id ? moved.session : x)),
            }
          : s,
      ),
    }));
    setNote(
      `Moved to ${formatYMD(moved.session.date)} ${formatHhmm(moved.session.start)}.`,
    );
  }

  function handleReplan() {
    if (!current) return;
    refreshNow();
    const fresh = { today: todayInMalaysia(), now: nowInMalaysia() };
    const result = schedule({
      deliverables: current.data.deliverables,
      steps: current.data.steps,
      timetable,
      today: fresh.today,
      now: fresh.now,
      bufferDays: current.data.settings.bufferDays,
    });
    void applyChange((data) => ({ ...data, steps: result.steps }));
    setNote("Re-planned from now.");
  }

  const groups = useMemo(
    () => (current && now ? groupSessions(current.data.steps, now.today, now.now) : null),
    [current, now],
  );
  const overload = useMemo(
    () => (current ? overloadFromSteps(current.data.deliverables, current.data.steps) : []),
    [current],
  );
  const needsDate = useMemo(
    () => (current ? needsDateDeliverables(current.data.deliverables) : []),
    [current],
  );
  const progress = useMemo(
    () => (current ? progressByDeliverable(current.data.steps) : new Map<string, { doneHours: number; totalHours: number }>()),
    [current],
  );
  const deliverableName = useCallback(
    (id: string) => current?.data.deliverables.find((d) => d.id === id)?.name ?? id,
    [current],
  );

  if (loadError) {
    return (
      <div className="flex flex-col gap-3">
        <p role="alert" className="text-sm text-red-600">
          {loadError}
        </p>
        <Link href="/start" className="text-sm text-teal-700 underline">
          ← Make a new plan
        </Link>
      </div>
    );
  }

  if (plans === null) {
    return <p className="text-sm text-zinc-600">Loading…</p>;
  }

  if (plans.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">No plans yet</h1>
        <p className="text-sm text-zinc-600">
          Paste an assignment brief to make your first plan.
        </p>
        <Link
          href="/start"
          className="flex h-11 items-center justify-center rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-sm font-semibold text-white"
        >
          Make my plan →
        </Link>
      </div>
    );
  }

  if (empty) {
    return (
      <section className="flex flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold">No plans yet</p>
        <p className="text-sm text-zinc-600">
          Paste an assignment brief and get a study plan that fits your real
          free time.
        </p>
        <Link
          href="/start"
          className="mt-1 flex h-12 items-center justify-center rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white"
        >
          Make my plan →
        </Link>
      </section>
    );
  }

  if (!current || !groups) {
    return <p className="text-sm text-zinc-600">Loading…</p>;
  }

  function renderRow({ step, session }: SessionRow) {
    return (
      <li
        key={session.id}
        className="flex items-center gap-3 py-3"
      >
        <input
          type="checkbox"
          checked={session.done}
          onChange={() => tick(step.id, session)}
          aria-label={`Mark "${step.title}" session as done`}
          className="h-6 w-6 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm font-medium ${session.done ? "text-zinc-400 line-through" : ""}`}>
            {step.title}
          </p>
          <p className="text-xs text-zinc-600">
            {formatHhmm(session.start)} – {formatHhmm(session.end)}
            {step.deliverable_id ? ` · ${deliverableName(step.deliverable_id)}` : ""}
          </p>
        </div>
        {session.done ? null : (
          <button
            type="button"
            onClick={() => handleMove(step.id, session)}
            disabled={busy}
            className="h-9 shrink-0 rounded-xl border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
          >
            Move
          </button>
        )}
      </li>
    );
  }

  const unscheduledSteps = current.data.steps.filter((s) => s.unscheduled_hours > 0);

  return (
    <section className="flex flex-col gap-6">
      {/* Header + plan switcher + management (rename / edit / delete) */}
      <div className="flex flex-col gap-2">
        {renaming ? (
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={200}
              aria-label="Plan title"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm font-medium"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleRename}
                disabled={busy || !renameDraft.trim()}
                className="h-9 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                Save name
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="h-9 rounded-xl border border-zinc-300 px-4 text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">{current.title}</h1>
            {plans.length > 1 ? (
              <label className="flex items-center gap-2 text-xs text-zinc-600">
                Plan
                <select
                  value={current.id}
                  onChange={(e) => router.push(`/plan?id=${e.target.value}`)}
                  className="h-9 flex-1 rounded-xl border border-zinc-300 px-2 text-sm"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => router.push(`/review?id=${current.id}`)}
                className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
              >
                Edit plan
              </button>
              <button
                type="button"
                onClick={() => {
                  setRenaming(true);
                  setRenameDraft(current.title);
                }}
                className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
              >
                Rename
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="h-9 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
              >
                Delete
              </button>
            </div>
            {confirmDelete ? (
              <div className="flex flex-col gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                <p>
                  Delete &ldquo;{current.title}&rdquo;? This cannot be undone.
                  Your timetable and other plans are kept.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleDeletePlan}
                    disabled={deleting}
                    className="h-9 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {deleting ? "Deleting…" : "Yes, delete this plan"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
                  >
                    Keep it
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* Overload banner */}
      {overload.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          {overload.map((o) => (
            <p key={o.deliverableId}>
              About {Math.round(o.hoursShort)} hours do not fit before{" "}
              {deliverableName(o.deliverableId)} is due.
            </p>
          ))}
          <p className="text-xs">
            You could raise your daily hours in the timetable, free more days
            before the deadline, or ask your lecturer for an extension.
          </p>
        </div>
      ) : null}

      {/* Per-deliverable progress */}
      {current.data.deliverables.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3">
          {current.data.deliverables.map((d) => {
            const entry = progress.get(d.id) ?? { doneHours: 0, totalHours: 0 };
            const percent =
              entry.totalHours > 0
                ? Math.min(100, Math.round((entry.doneHours / entry.totalHours) * 100))
                : 0;
            return (
              <div key={d.id} className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">{d.name}</span>
                  <span className="text-zinc-500">
                    {Math.round(entry.doneHours)} / {Math.round(entry.totalHours)} h ·{" "}
                    {percent}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-200">
                  <div
                    className="h-2 rounded-full bg-gradient-to-r from-teal-600 to-teal-400"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* What you're marked on (F3, collapsed by default) */}
      {current.data.rubric.length > 0 ? (
        <details className="rounded-xl border border-zinc-200 shadow-sm p-3">
          <summary className="text-sm font-semibold">
            What you&apos;re marked on
          </summary>
          <p className="mt-1 text-xs text-zinc-600">
            Where your planned hours go, against each rubric criterion&apos;s
            weight.
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {rubricRows(current.data).map((row) => (
              <li key={row.criterion} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3 text-xs">
                  <span className="font-medium">{row.criterion}</span>
                  <span className="shrink-0 text-zinc-500">
                    {row.weightPercent !== null
                      ? `${Math.round(row.weightPercent)}% of marks · `
                      : ""}
                    {row.plannedHours} h planned ({Math.round(row.shareOfHours)}
                    % of hours)
                  </span>
                </div>
                {row.flagged ? (
                  <p className="text-xs text-amber-700">
                    Worth {Math.round(row.weightPercent ?? 0)}% of the marks,
                    but only {Math.round(row.shareOfHours)}% of your planned
                    hours — you could give it more time.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          {rubricRows(current.data).some((row) => row.criterion === UNLINKED) ? (
            <p className="mt-2 text-xs text-zinc-500">
              Some steps are not linked to a criterion — link them on the
              review screen to see the full breakdown.
            </p>
          ) : null}
        </details>
      ) : null}

      {/* Overdue */}
      {groups.overdue.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold text-red-700">Overdue</h2>
          <p className="text-xs text-zinc-500">
            These sessions have passed. Re-plan from now to reschedule them.
          </p>
          <ul className="flex flex-col divide-y divide-zinc-200">
            {groups.overdue.map(renderRow)}
          </ul>
        </div>
      ) : null}

      {/* Today */}
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">Today</h2>
        {groups.today.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing left today.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200">
            {groups.today.map(renderRow)}
          </ul>
        )}
      </div>

      {/* Upcoming (next 14 days) */}
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Upcoming</h2>
        {groups.upcoming.length === 0 ? (
          <p className="text-sm text-zinc-500">No sessions in the next 14 days.</p>
        ) : (
          groups.upcoming.map((day) => (
            <div key={day.date} className="flex flex-col gap-1">
              <p className="text-xs font-semibold text-zinc-500">
                {formatYMD(day.date)}
              </p>
              <ul className="flex flex-col divide-y divide-zinc-200">
                {day.rows.map(renderRow)}
              </ul>
            </div>
          ))
        )}
      </div>

      {/* Later (collapsed) */}
      {groups.later.length > 0 ? (
        <details className="rounded-xl border border-zinc-200 shadow-sm p-3">
          <summary className="text-sm font-semibold">
            Later ({groups.later.reduce((n, g) => n + g.rows.length, 0)} sessions)
          </summary>
          {groups.later.map((day) => (
            <div key={day.date} className="mt-2 flex flex-col gap-1">
              <p className="text-xs font-semibold text-zinc-500">{formatYMD(day.date)}</p>
              <ul className="flex flex-col divide-y divide-zinc-200">
                {day.rows.map(renderRow)}
              </ul>
            </div>
          ))}
        </details>
      ) : null}

      {/* Needs a date */}
      {needsDate.length > 0 ? (
        <div className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700">
          <p className="font-semibold">Needs a date</p>
          <p className="text-xs">
            These deliverables are not scheduled yet:{" "}
            {needsDate.map((d) => d.name).join(", ")}. Open the plan editor
            to set and confirm their dates, then re-schedule.
          </p>
          <button
            type="button"
            onClick={() => router.push(`/review?id=${current.id}`)}
            className="mt-2 h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
          >
            Edit plan
          </button>
        </div>
      ) : null}

      {/* Unscheduled */}
      {unscheduledSteps.length > 0 ? (
        <div className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700">
          <p className="font-semibold">Unscheduled</p>
          <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-xs">
            {unscheduledSteps.map((s) => (
              <li key={s.id}>
                {s.title}: {s.unscheduled_hours} h did not fit before the deadline
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {note ? <p className="text-sm text-teal-700">{note}</p> : null}

      {/* Actions */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={handleReplan}
          disabled={busy}
          className="h-12 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-sm font-semibold text-white disabled:opacity-50"
        >
          Re-plan from now
        </button>
        {/* F2: calendar export — client-side blob, no server route. */}
        <button
          type="button"
          onClick={() => {
            if (current) downloadPlanIcs(current.data, current.id, current.title);
          }}
          className="h-12 rounded-xl border border-zinc-300 text-sm font-medium text-zinc-700"
        >
          Add to calendar (.ics)
        </button>
        <Link href="/start" className="text-center text-sm text-teal-700 underline">
          Make another plan
        </Link>
      </div>
    </section>
  );
}
