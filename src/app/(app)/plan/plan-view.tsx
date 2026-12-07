"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatYMD } from "@/lib/dates";
import {
  COURSE_COLOR_KEYS,
  COURSE_COLORS,
  getCourseColor,
} from "@/lib/courseColors";
import { isStepFinished } from "@/lib/schedule/allocate";
import { ownershipHours, whatsappSummary } from "@/lib/whatsappSummary";
import { planShortLabel } from "@/lib/schedule/multiPlan";
import { schedule } from "@/lib/schedule/schedule";
import type { PlanData, TimetableData, YMD } from "@/lib/schedule/types";
import {
  groupSessions,
  needsDateDeliverables,
  overloadFromSteps,
  progressByDeliverable,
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
import { useRevalidateOnForeground } from "@/lib/useRevalidateOnForeground";
import { toast } from "sonner";
import StepSheet from "../step-sheet";
import ProgressBar from "../progress-bar";

function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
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

export interface PlanInitial {
  plans: PlanSummary[];
  current: Current | null;
  timetable: TimetableData | null;
  empty: boolean;
  loadError: string | null;
}

export default function PlanView({ initial }: { initial: PlanInitial }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idParam = searchParams.get("id");

  // Initial data arrives from the SERVER page (no client waterfall).
  const [plans, setPlans] = useState<PlanSummary[] | null>(initial.plans);
  const [current, setCurrent] = useState<Current | null>(initial.current);
  const [timetable, setTimetable] = useState<TimetableData | null>(
    initial.timetable,
  );
  const [loadError, setLoadError] = useState<string | null>(initial.loadError);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState<{ today: YMD; now: string } | null>(null);
  const snapshotRef = useRef<PlanData | null>(null);
  // Plan management (gap fixes): rename / edit / delete + empty state.
  const [empty, setEmpty] = useState(initial.empty);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // R9 step sheet: opened by tapping a deliverable row.
  const [sheetDeliverableId, setSheetDeliverableId] = useState<string | null>(
    null,
  );

  // "now" is just the client clock; set immediately on mount.
  useEffect(() => {
    void Promise.resolve().then(() => {
      setNow({ today: todayInMalaysia(), now: nowInMalaysia() });
    });
  }, []);

  // Reload path for plan management (rename / delete) — NOT used for the
  // initial render (the server page provided it). The timetable fetch
  // runs in parallel with the plan chain.
  const load = useCallback(async () => {
    const supabase = createClient();
    const timetablePromise = loadTimetable(supabase).catch(
      () => null, // fall back to the default timetable rules
    );
    // Yield before the first setState: no synchronous state updates inside
    // the callback body (React cascade rule / hooks lint).
    await Promise.resolve();
    setEmpty(false);
    setLoadError(null);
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

  // 1.7: returning to the foreground silently refreshes the open plan —
  // never while a save (or an optimistic tick/re-plan) is in flight.
  useRevalidateOnForeground(async () => {
    if (busy || !current) return;
    const supabase = createClient();
    const fresh = await loadPlan(supabase, current.id);
    if (fresh) setCurrent(fresh);
  });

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
        (list) =>
          list?.map((p) => (p.id === current.id ? { ...p, title } : p)) ?? null,
      );
      setRenaming(false);
      setNote("Plan renamed.");
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : "Could not rename the plan.",
      );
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
      setLoadError(
        e instanceof Error ? e.message : "Could not delete the plan.",
      );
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
    () =>
      current && now
        ? groupSessions(current.data.steps, now.today, now.now)
        : null,
    [current, now],
  );
  const overload = useMemo(
    () =>
      current
        ? overloadFromSteps(current.data.deliverables, current.data.steps)
        : [],
    [current],
  );
  const needsDate = useMemo(
    () => (current ? needsDateDeliverables(current.data.deliverables) : []),
    [current],
  );
  const progress = useMemo(
    () =>
      current
        ? progressByDeliverable(current.data.steps)
        : new Map<string, { doneHours: number; totalHours: number }>(),
    [current],
  );
  const overall = useMemo(() => {
    let doneHours = 0;
    let totalHours = 0;
    for (const entry of progress.values()) {
      doneHours += entry.doneHours;
      totalHours += entry.totalHours;
    }
    return {
      doneHours: Math.round(doneHours * 10) / 10,
      totalHours: Math.round(totalHours * 10) / 10,
      percent: totalHours > 0 ? Math.round((doneHours / totalHours) * 100) : 0,
    };
  }, [progress]);
  const share = useMemo(
    () =>
      current
        ? ownershipHours(current.data.steps)
        : { mineHours: 0, teamHours: 0 },
    [current],
  );
  const whatsappText = useMemo(() => {
    if (!current) return "";
    const nearestDue =
      current.data.deliverables
        .map((d) => d.due_date)
        .filter((d): d is string => d !== null)
        .sort()[0] ?? null;
    return whatsappSummary({
      title: current.title,
      dueDate: nearestDue,
      steps: current.data.steps,
      deliverables: current.data.deliverables,
    });
  }, [current]);
  // 2.2: the fallback label shown when no custom short name is set.
  const courseTagFallback = useMemo(
    () => (current ? planShortLabel(current.title) : ""),
    [current],
  );
  const [whatsappCopied, setWhatsappCopied] = useState(false);
  // 2.5: the WhatsApp summary preview glides via .pd-collapse.
  const [whatsappPreviewOpen, setWhatsappPreviewOpen] = useState(false);
  async function copyWhatsAppSummary() {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setWhatsappCopied(true);
      toast.success("Copied for WhatsApp");
      window.setTimeout(() => setWhatsappCopied(false), 1600);
    } catch {
      setNote("Could not copy. Your browser blocked the clipboard.");
    }
  }
  const deliverableName = useCallback(
    (id: string) =>
      current?.data.deliverables.find((d) => d.id === id)?.name ?? id,
    [current],
  );

  if (loadError) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 pt-4 md:max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
        <p
          role="alert"
          className="rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
        >
          {loadError}
        </p>
        <Link
          href="/start"
          className="text-[13px] leading-5 text-primary underline"
        >
          Make a new plan
        </Link>
      </div>
    );
  }

  if (plans === null) {
    return (
      <p className="mx-auto w-full max-w-md px-4 pt-4 text-[13px] leading-5 text-muted md:max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
        Loading…
      </p>
    );
  }

  if (plans.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-4 md:max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
        <h1 className="text-[20px] leading-[24px] font-bold tracking-[-0.02em]">
          No plans yet
        </h1>
        <p className="text-[13px] leading-5 text-muted">
          Paste an assignment brief to make your first plan.
        </p>
        <Link
          href="/start"
          className="flex h-11 items-center justify-center btn-pandan text-[13px] leading-5"
        >
          Make my plan
        </Link>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pt-4 md:max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
        <section className="flex flex-col items-center gap-3 rounded-[16px] border-2 border-line bg-surface p-8 text-center">
          <p className="text-[13px] leading-5 font-semibold">No plans yet</p>
          <p className="text-[13px] leading-5 text-muted">
            Paste an assignment brief and get a study plan that fits your real
            free time.
          </p>
          <Link
            href="/start"
            className="mt-1 flex h-11 items-center justify-center btn-pandan px-4 text-[13px] leading-5"
          >
            Make my plan
          </Link>
        </section>
      </div>
    );
  }

  if (!current || !groups) {
    return (
      <p className="mx-auto w-full max-w-md px-4 pt-4 text-[13px] leading-5 text-muted md:max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
        Loading…
      </p>
    );
  }

  return (
    <section className="flex flex-col">
      {/* R4: full-bleed white header strip — plan switcher + management
          actions anchor the screen above the sunlit ivory canvas. */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto w-full max-w-2xl px-4 pb-4 pt-4 md:px-6 lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
          <div className="flex items-center justify-between gap-3">
            {renaming ? (
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                maxLength={200}
                aria-label="Plan title"
                autoFocus
                className="h-11 min-w-0 flex-1 rounded-[8px] border border-line bg-surface px-3 text-[13px] leading-5 font-semibold text-deep-navy"
              />
            ) : plans.length > 1 ? (
              <select
                value={current.id}
                onChange={(e) => router.push(`/plan?id=${e.target.value}`)}
                aria-label="Switch plan"
                className="h-11 max-w-[260px] min-w-0 flex-1 rounded-[8px] border border-line bg-background px-3 text-[15px] font-bold text-deep-navy"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            ) : (
              <h1 className="truncate text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
                {current.title}
              </h1>
            )}
            {renaming ? (
              <div className="flex shrink-0 items-center gap-3">
                <button
                  type="button"
                  onClick={handleRename}
                  disabled={busy || !renameDraft.trim()}
                  className="text-[13px] font-semibold text-primary disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setRenaming(false)}
                  className="text-[13px] text-muted"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => router.push(`/review?id=${current.id}`)}
                  className="inline-flex min-h-10 items-center rounded-[10px] px-2.5 text-[13px] font-bold text-primary transition-colors hover:bg-primary-surface"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenaming(true);
                    setRenameDraft(current.title);
                  }}
                  className="inline-flex min-h-10 items-center rounded-[10px] px-2.5 text-[13px] font-bold text-foreground transition-colors hover:bg-background"
                >
                  Rename
                </button>
                <span
                  aria-hidden="true"
                  className="mx-0.5 h-4 w-px bg-line"
                />
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-10 items-center rounded-[10px] px-2.5 text-[13px] font-bold text-danger transition-colors hover:bg-danger-bg"
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-4 md:px-6 lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
        {/* 2.5: inline delete confirmation glides open/shut (.pd-collapse). */}
        <div className="pd-collapse" data-open={confirmDelete && !renaming}>
          <div inert={!(confirmDelete && !renaming)}>
            <div className="flex flex-col gap-2.5 rounded-[16px] border-2 border-danger-border bg-danger-bg p-3.5 text-[13px] text-danger-text">
              <p className="font-medium">
                Delete &ldquo;{current.title}&rdquo;? This cannot be undone.
                Your timetable and other plans are kept.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDeletePlan}
                  disabled={deleting}
                  className="h-11 btn-danger px-4 text-xs disabled:opacity-50"
                >
                  {deleting ? "Deleting…" : "Yes, delete this plan"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-11 btn-outline bg-surface px-4 text-xs text-deep-navy"
                >
                  Keep it
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* xl and up: two-column dashboard — progress tracking on the left,
          rubric / needs-a-date / actions on the right (single column below). */}
        <div className="flex flex-col gap-5 xl:grid xl:grid-cols-2 xl:items-start xl:gap-5">
          <div className="flex flex-col gap-5">
            {/* R4: progress card — overall + per-deliverable + course color picker */}
            <div className="flex flex-col gap-4 rounded-[16px] border-2 border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: getCourseColor(current.data.color).bar,
                    }}
                    aria-hidden="true"
                  />
                  <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                    Overall progress
                  </h2>
                </div>
                <span className="font-mono text-[11px] tabular text-muted">
                  {overall.doneHours}h / {overall.totalHours}h ·{" "}
                  {overall.percent}%
                </span>
              </div>
              <ProgressBar value={overall.percent} />

              {/* Course calendar color picker + short nickname (2.2) */}
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-muted">
                    Calendar color
                  </span>
                  <div
                    className="flex flex-wrap items-center justify-end gap-1.5"
                    role="radiogroup"
                    aria-label="Course calendar color"
                  >
                    {COURSE_COLOR_KEYS.map((key) => {
                      const token = COURSE_COLORS[key];
                      const selected = (current.data.color ?? "indigo") === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={token.label}
                          title={token.label}
                          disabled={busy}
                          onClick={() =>
                            void applyChange((data) => ({
                              ...data,
                              color: key,
                            }))
                          }
                          className={`flex h-7 w-7 items-center justify-center rounded-full transition-[transform,box-shadow] active:scale-95 disabled:opacity-50 ${
                            selected
                              ? "ring-2 ring-deep-navy ring-offset-2 ring-offset-surface"
                              : ""
                          }`}
                          style={{ backgroundColor: token.bar }}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="course-short-name"
                    className="shrink-0 text-[11.5px] font-medium text-muted"
                  >
                    Short name
                  </label>
                  <input
                    key={current.id}
                    id="course-short-name"
                    type="text"
                    defaultValue={current.data.shortLabel ?? ""}
                    placeholder={courseTagFallback}
                    maxLength={16}
                    disabled={busy}
                    onBlur={(e) => {
                      const next = e.target.value.trim().slice(0, 16);
                      if (next === (current.data.shortLabel ?? "")) return;
                      void applyChange((data) => ({
                        ...data,
                        shortLabel: next || undefined,
                      }));
                    }}
                    aria-describedby="course-short-name-hint"
                    className="h-11 min-w-0 flex-1 rounded-[8px] border border-line bg-background px-3 text-[13px] leading-5 text-deep-navy disabled:opacity-50"
                  />
                </div>
                <p
                  id="course-short-name-hint"
                  className="text-[10.5px] text-muted"
                >
                  Shown on calendar blocks and filter pills. Leave empty to use{" "}
                  {courseTagFallback}.
                </p>
              </div>
              {current.data.deliverables.map((d) => {
                const entry = progress.get(d.id) ?? {
                  doneHours: 0,
                  totalHours: 0,
                };
                const percent =
                  entry.totalHours > 0
                    ? Math.min(
                        100,
                        Math.round((entry.doneHours / entry.totalHours) * 100),
                      )
                    : 0;
                const deliverableSteps = current.data.steps.filter(
                  (s) => s.deliverable_id === d.id,
                );
                const doneSteps = deliverableSteps.filter((s) =>
                  isStepFinished(s),
                ).length;
                // R9: tapping a deliverable opens the interactive step sheet.
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSheetDeliverableId(d.id)}
                    aria-haspopup="dialog"
                    className="flex min-h-11 flex-col gap-1.5 rounded-[8px] px-2 py-1.5 text-left transition-[background-color,transform] duration-150 hover:bg-primary-surface/50 active:scale-[0.99]"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold text-deep-navy">
                        {d.name}
                        {d.weight_percent !== null ? (
                          <span className="font-normal text-muted">
                            {" "}
                            ({Math.round(d.weight_percent)}%)
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] tabular text-muted">
                        {d.due_date ? formatYMD(d.due_date) : "no date"} ·{" "}
                        {doneSteps}/{deliverableSteps.length} steps ›
                      </span>
                    </span>
                    <ProgressBar value={percent} />
                  </button>
                );
              })}
              {/* W-F3: group split summary + WhatsApp copy */}
              <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                <span className="text-[11px] text-muted">
                  Your share: {share.mineHours}h · Teammates: {share.teamHours}h
                </span>
                <button
                  type="button"
                  onClick={() => void copyWhatsAppSummary()}
                  aria-live="polite"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-[11px] font-semibold text-foreground transition-colors hover:bg-track"
                >
                  {whatsappCopied ? (
                    <span
                      key="copied"
                      className="pd-check-pop inline-flex items-center gap-1.5 text-primary"
                    >
                      <Check size={12} strokeWidth={2.5} aria-hidden />
                      Copied
                    </span>
                  ) : (
                    <span
                      key="copy"
                      className="inline-flex items-center gap-1.5"
                    >
                      <Copy size={12} strokeWidth={2} aria-hidden />
                      Copy summary for WhatsApp
                    </span>
                  )}
                </button>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => setWhatsappPreviewOpen((v) => !v)}
                  aria-expanded={whatsappPreviewOpen}
                  className="flex min-h-9 items-center gap-1 text-[11px] font-medium text-muted transition-colors hover:text-deep-navy"
                >
                  Preview the summary
                  <span
                    aria-hidden="true"
                    className={cn(
                      "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                      whatsappPreviewOpen && "rotate-90",
                    )}
                  >
                    ›
                  </span>
                </button>
                <div className="pd-collapse" data-open={whatsappPreviewOpen}>
                  <div inert={!whatsappPreviewOpen}>
                    <pre className="mt-2 whitespace-pre-wrap rounded-[8px] bg-background p-3 font-mono text-[11px] leading-relaxed text-foreground">
                      {whatsappText}
                    </pre>
                  </div>
                </div>
              </div>
            </div>

            {/* R4: earned overload banner */}
            {overload.length > 0 ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[12px] bg-[var(--urgent-bg)] p-3.5 text-[13px] text-[var(--urgent-text)]"
              >
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-urgent"
                  aria-hidden="true"
                />
                <p>
                  {overload
                    .map(
                      (o) =>
                        `${Math.round(o.hoursShort)}h didn\u0027t fit before ${deliverableName(o.deliverableId)} is due`,
                    )
                    .join(". ")}
                  . Raise your daily max hours or move a busy block, then
                  re-plan.
                </p>
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-5">
            {/* R4: rubric alignment panel */}
            {current.data.rubric.length > 0 ? (
              <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-foreground">
                    What you&apos;re marked on
                  </h2>
                  <span className="font-mono text-[11px] text-muted">
                    {rubricRows(current.data).length} criteria
                  </span>
                </div>
                <ul className="flex flex-col gap-3">
                  {rubricRows(current.data).map((row) => (
                    <li key={row.criterion} className="flex flex-col gap-0.5">
                      <span className="text-[13px] font-semibold text-foreground">
                        {row.criterion}
                      </span>
                      <span className="text-[11px] text-muted">
                        {row.weightPercent !== null
                          ? `${Math.round(row.weightPercent)}% of marks · `
                          : ""}
                        {row.plannedHours}h planned (
                        {Math.round(row.shareOfHours)}% of hours)
                      </span>
                      {row.flagged ? (
                        <span className="text-[11px] font-medium text-urgent">
                          {Math.round(row.weightPercent ?? 0)}% of marks ·{" "}
                          {Math.round(row.shareOfHours)}% of hours: consider
                          adding time
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {rubricRows(current.data).some(
                  (row) => row.criterion === UNLINKED,
                ) ? (
                  <p className="text-[11px] text-muted">
                    Some steps are not linked to a criterion — link them on the
                    review screen to see the full breakdown.
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Overdue summary (sessions live on Now / Week) */}
            {groups.overdue.length > 0 ? (
              <p className="text-[11px] text-muted">
                {groups.overdue.length} session
                {groups.overdue.length === 1 ? "" : "s"} overdue —{" "}
                <span className="font-semibold text-urgent">
                  re-plan from now to reschedule them.
                </span>
              </p>
            ) : null}

            {/* Needs a date */}
            {needsDate.length > 0 ? (
              <div className="rounded-[16px] border-2 border-line bg-track p-3 text-[13px] text-foreground">
                <p className="font-semibold">Needs a date</p>
                <p className="mt-1 text-xs text-muted">
                  Not scheduled yet: {needsDate.map((d) => d.name).join(", ")}.
                  Set and confirm their dates on the review screen.
                </p>
                <button
                  type="button"
                  onClick={() => router.push(`/review?id=${current.id}`)}
                  className="mt-2 h-9 rounded-[8px] border border-line px-3 text-xs font-semibold text-foreground"
                >
                  Edit plan
                </button>
              </div>
            ) : null}

            {note ? (
              <p className="text-[13px] leading-5 text-primary">{note}</p>
            ) : null}

            {/* Actions */}
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleReplan}
                disabled={busy}
                className="h-11 btn-pandan text-[13px] leading-5 disabled:opacity-50"
              >
                Re-plan from now
              </button>
              {/* F2: calendar export — client-side blob, no server route. */}
              <button
                type="button"
                onClick={() => {
                  if (current)
                    downloadPlanIcs(current.data, current.id, current.title);
                }}
                className="h-11 btn-outline bg-surface text-[13px] leading-5 text-deep-navy"
              >
                Add to calendar (.ics)
              </button>
              <Link
                href="/start"
                className="py-1 text-center text-[13px] leading-5 font-medium text-primary hover:text-deep-navy"
              >
                + Make another plan
              </Link>
            </div>
          </div>
        </div>

        {/* R9: deliverable step sheet */}
        <StepSheet
          open={sheetDeliverableId !== null}
          onOpenChange={(open) => {
            if (!open) setSheetDeliverableId(null);
          }}
          deliverable={
            current.data.deliverables.find(
              (d) => d.id === sheetDeliverableId,
            ) ?? null
          }
          steps={current.data.steps.filter(
            (s) => s.deliverable_id === sheetDeliverableId,
          )}
          busy={busy}
          onToggleStep={(stepId) => {
            void applyChange((data) => ({
              ...data,
              steps: data.steps.map((s) => {
                if (s.id !== stepId) return s;
                const finished = isStepFinished(s);
                const nextDone = !finished;
                return {
                  ...s,
                  done: nextDone,
                  sessions: s.sessions.map((x) => ({ ...x, done: nextDone })),
                };
              }),
            }));
          }}
        />
      </div>
    </section>
  );
}
