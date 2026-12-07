"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
} from "lucide-react";
import {
  aiPlanToPlanData,
  emptyManualPlanData,
  PENDING_PLAN_KEY,
  type PendingPlan,
} from "@/lib/ai/toPlanData";
import { mergePlanData, mergeSummary } from "@/lib/ai/merge";
import type { PlanFromAi } from "@/lib/ai/plan";
import { loadUserPrefs } from "@/lib/userPrefs";
import AiReadingCard from "../ai-reading-card";
import { scheduleWithExistingPlans } from "@/lib/schedule/multiPlan";
import type { PlanData, TimetableData } from "@/lib/schedule/types";
import { createClient } from "@/lib/supabase/client";
import {
  createPlan,
  loadAllPlans,
  loadPlan,
  updatePlanRow,
} from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import { isValidYMD } from "@/lib/dates";
import { toast } from "sonner";

/** Current time (HH:MM) in Malaysian time. */
function nowInMalaysia(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
}

interface Loaded {
  title: string;
  data: PlanData;
  manual: boolean;
  /** When set: editing a SAVED plan (?id=...) — saving updates that row. */
  editId: string | null;
}

// Same brief limits as the Start screen and the /api/plan route.
const MIN_BRIEF = 200;
const MAX_BRIEF = 12_000;

export default function ReviewEditor({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idParam = searchParams.get("id");
  const [plan, setPlan] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(true);
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // F5: second-brief merge state.
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeBrief, setMergeBrief] = useState("");
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeNote, setMergeNote] = useState<string | null>(null);
  // 2.2: validation shake re-triggers on every failed attempt.
  const [mergeShakeKey, setMergeShakeKey] = useState(0);
  const [issueShakeKey, setIssueShakeKey] = useState(0);

  // Load what to edit, in order: a SAVED plan when ?id= is present (gap
  // fix: unconfirmed deliverables in saved plans were previously stuck —
  // /review never loaded them), else the pending plan (from Start), else a
  // blank manual plan. sessionStorage is an external system, so reads
  // happen after mount (async, to keep React's render cascade rules happy).
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (cancelled) return;
      if (idParam) {
        try {
          const supabase = createClient();
          const loaded = await loadPlan(supabase, idParam);
          if (cancelled) return;
          if (loaded) {
            setPlan({
              title: loaded.title,
              data: loaded.data,
              manual: false,
              editId: loaded.id,
            });
            setLoading(false);
            return;
          }
        } catch {
          // A load hiccup falls through to the pending/manual modes.
        }
      }
      try {
        const raw = sessionStorage.getItem(PENDING_PLAN_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          const candidate = parsed as PendingPlan;
          if (
            candidate &&
            typeof candidate.title === "string" &&
            candidate.data &&
            Array.isArray(candidate.data.steps)
          ) {
            setPlan({
              title: candidate.title,
              data: candidate.data,
              manual: false,
              editId: null,
            });
            setLoading(false);
            return;
          }
        }
      } catch {
        // fall through to manual mode
      }
      setPlan({
        title: "My assignment",
        data: emptyManualPlanData({
          // 2.3: the student's default finish-early buffer.
          defaultBufferDays: loadUserPrefs().defaultBufferDays,
        }),
        manual: true,
        editId: null,
      });
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [idParam]);

  if (loading) {
    return <p className="text-[13px] leading-5 text-muted">Loading…</p>;
  }
  if (!plan) {
    return (
      <p className="text-[13px] leading-5 text-muted">Something went wrong.</p>
    );
  }

  const { data, title, editId } = plan;

  function updateData(patch: Partial<PlanData>) {
    setPlan((p) => (p ? { ...p, data: { ...p.data, ...patch } } : p));
  }

  function updateDeliverable(
    id: string,
    patch: Partial<PlanData["deliverables"][number]>,
  ) {
    updateData({
      deliverables: data.deliverables.map((d) =>
        d.id === id ? { ...d, ...patch } : d,
      ),
    });
  }

  function updateStep(id: string, patch: Partial<PlanData["steps"][number]>) {
    updateData({
      steps: data.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  }

  function addDeliverable() {
    updateData({
      deliverables: [
        ...data.deliverables,
        {
          id: crypto.randomUUID(),
          name: "",
          due_date: null,
          due_time: null,
          due_date_assumed: false,
          date_confirmed: false,
          weight_percent: null,
        },
      ],
    });
  }

  function removeDeliverable(id: string) {
    updateData({
      deliverables: data.deliverables.filter((d) => d.id !== id),
      steps: data.steps.map((s) =>
        s.deliverable_id === id ? { ...s, deliverable_id: null } : s,
      ),
    });
  }

  function addStep() {
    updateData({
      steps: [
        ...data.steps,
        {
          id: crypto.randomUUID(),
          order: data.steps.length + 1,
          title: "",
          est_hours: 1,
          linked_criterion: null,
          deliverable_id: null,
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
      ],
    });
  }

  function removeStep(id: string) {
    updateData({
      steps: data.steps
        .filter((s) => s.id !== id)
        .map((s, i) => ({ ...s, order: i + 1 })),
    });
  }

  function moveStep(id: string, direction: -1 | 1) {
    const index = data.steps.findIndex((s) => s.id === id);
    const target = index + direction;
    if (index === -1 || target < 0 || target >= data.steps.length) return;
    const steps = [...data.steps];
    [steps[index], steps[target]] = [steps[target], steps[index]];
    updateData({ steps: steps.map((s, i) => ({ ...s, order: i + 1 })) });
  }

  // F5: read a second brief and merge the new deliverables/steps into the
  // draft. Never merges by name — the user dedupes manually with the
  // Delete buttons. The brief text is never stored or logged.
  async function handleMerge() {
    if (!plan) return;
    const brief = mergeBrief.trim();
    if (brief.length < MIN_BRIEF) {
      setMergeShakeKey((k) => k + 1);
      setMergeError(
        `The brief must be at least ${MIN_BRIEF} characters (currently ${brief.length}).`,
      );
      return;
    }
    setMergeError(null);
    setMergeNote(null);
    setMerging(true);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief, today: todayInMalaysia() }),
      });
      const body = (await response.json().catch(() => null)) as {
        plan?: PlanFromAi;
        model?: string;
        error?: string;
        message?: string;
      } | null;

      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (body?.error === "limit") {
        setMergeShakeKey((k) => k + 1);
        setMergeError(
          "You've reached the daily limit of AI reads, so this brief can't be added. You can still add its deliverables and steps yourself.",
        );
        return;
      }
      if (body?.error === "invalid") {
        setMergeShakeKey((k) => k + 1);
        setMergeError(body.message ?? "The brief is not valid.");
        return;
      }
      if (body?.error === "ai_failed" || !body?.plan) {
        setMergeShakeKey((k) => k + 1);
        setMergeError(
          "The AI couldn't read the brief just now — it can be slow or busy. Try again in a minute.",
        );
        return;
      }

      const incoming = aiPlanToPlanData(body.plan, body.model ?? null, {
        // 2.3: the student's default finish-early buffer.
        defaultBufferDays: loadUserPrefs().defaultBufferDays,
      });
      const before = plan.data;
      const merged = mergePlanData(before, incoming);
      setPlan({ ...plan, data: merged });
      const added = mergeSummary(before, merged);
      setMergeNote(
        `Added ${added.deliverables} deliverable${added.deliverables === 1 ? "" : "s"} and ${added.steps} step${added.steps === 1 ? "" : "s"} below. Check for duplicates and delete what you don't need — nothing was merged by name.`,
      );
      setMergeOpen(false);
      setMergeBrief("");
    } catch {
      setMergeShakeKey((k) => k + 1);
      setMergeError(
        "Could not reach the server. Check your connection and try again.",
      );
    } finally {
      setMerging(false);
    }
  }

  function collectIssues(): string[] {
    const found: string[] = [];
    data.deliverables.forEach((d, i) => {
      if (!d.name.trim()) found.push(`Deliverable ${i + 1} needs a name.`);
      if (d.due_date !== null && !isValidYMD(d.due_date)) {
        found.push(`Deliverable ${i + 1} has an invalid date.`);
      }
    });
    data.steps.forEach((s, i) => {
      if (!s.title.trim()) found.push(`Step ${i + 1} needs a title.`);
      if (!(s.est_hours > 0) || !Number.isFinite(s.est_hours)) {
        found.push(`Step ${i + 1} needs hours greater than 0.`);
      }
    });
    if (data.steps.length === 0) found.push("Add at least one step.");
    return found;
  }

  async function scheduleIt() {
    const found = collectIssues();
    setIssues(found);
    if (found.length > 0) setIssueShakeKey((k) => k + 1);
    if (found.length > 0) return;

    setSaving(true);
    try {
      const supabase = createClient();
      let timetable: TimetableData | null;
      try {
        timetable = await loadTimetable(supabase);
      } catch {
        timetable = null; // fall back to the skipped/default rules
      }

      // W-F1 gap fix: reserve every OTHER active plan's not-done sessions
      // so this plan never double-books a slot until "Re-plan all" runs.
      // (Load errors degrade gracefully to no reservations.)
      let existing: Array<{ id: string; title: string; data: PlanData }> = [];
      try {
        existing = await loadAllPlans(supabase);
      } catch {
        existing = [];
      }

      const today = todayInMalaysia();
      const result = scheduleWithExistingPlans({
        deliverables: data.deliverables,
        steps: data.steps,
        timetable,
        today,
        now: nowInMalaysia(),
        bufferDays: data.settings.bufferDays,
        existing,
        excludeId: editId,
      });

      // Save the plan with its sessions and route:
      // - NEW plan -> /week so the student immediately sees the sessions
      //   around their classes (toast keeps a quick path to the rubric).
      // - Editing a saved plan (?id=) -> /plan?id=editId as before (one
      //   update writes title + document to the SAME row; done sessions
      //   are kept by the scheduler).
      const saved: PlanData = { ...data, steps: result.steps };
      if (editId) {
        await updatePlanRow(supabase, editId, { title, data: saved });
        router.push(`/plan?id=${editId}`);
      } else {
        const id = await createPlan(supabase, title, saved);
        sessionStorage.removeItem(PENDING_PLAN_KEY);
        toast.success("Plan scheduled on your week", {
          action: {
            label: "View rubric",
            onClick: () => router.push(`/plan?id=${id}`),
          },
        });
        router.push("/week");
      }
    } catch (e) {
      setIssues([
        e instanceof Error ? e.message : "Could not schedule or save the plan.",
      ]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col">
      {/* R6: flow header — back chevron + step pill on a white strip.
          Hidden in the D2 desktop embed (the brief column is beside it). */}
      {embedded ? null : (
        <header className="border-b border-line bg-surface">
          <div className="mx-auto w-full max-w-2xl px-4 pb-4 pt-4 md:px-6 lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => router.back()}
                  aria-label="Back"
                  className="-ml-2 flex h-11 w-11 items-center justify-center rounded-[8px] text-deep-navy hover:bg-background"
                >
                  <ChevronLeft size={20} strokeWidth={2} aria-hidden />
                </button>
                <h1 className="text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
                  {plan.editId ? "Edit the plan" : "Check what we read"}
                </h1>
              </div>
              <span className="rounded-full bg-primary-surface px-2.5 py-1 font-mono text-[11px] font-medium tabular text-primary-ink">
                2 of 2
              </span>
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {plan.editId
                ? "Saving re-schedules it — sessions you've done stay done."
                : "Confirm the details from the brief, then schedule it."}
              {plan.manual ? " (You're filling this in yourself.)" : ""}
            </p>
          </div>
        </header>
      )}

      <div
        className={
          embedded
            ? "flex flex-col gap-5"
            : "mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-4 md:px-6 lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl"
        }
      >
        <input
          type="text"
          value={plan.title}
          onChange={(e) => setPlan({ ...plan, title: e.target.value })}
          maxLength={200}
          aria-label="Plan title"
          placeholder="Assignment title"
          className="h-11 w-full rounded-[12px] border-2 border-line bg-surface px-3.5 text-[14px] font-bold leading-5 text-deep-navy placeholder:text-faint focus:border-primary focus:outline-none"
        />

        {/* F5: add a second brief to the same plan */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setMergeOpen((v) => !v);
              setMergeError(null);
            }}
            disabled={merging || saving}
            className="h-11 self-start btn-outline bg-surface px-4 text-[13px] leading-5 text-deep-navy disabled:opacity-40"
          >
            {mergeOpen ? "Close" : "+ Add another brief"}
          </button>
          {/* 2.5: the second-brief merge form glides via .pd-collapse. */}
          <div className="pd-collapse" data-open={mergeOpen}>
            <div inert={!mergeOpen}>
              <div className="flex flex-col gap-2.5 rounded-[16px] border-2 border-line bg-surface p-4">
                <label
                  htmlFor="second-brief"
                  className="text-xs font-bold text-deep-navy"
                >
                  Second assignment brief
                </label>
                <textarea
                  id="second-brief"
                  value={mergeBrief}
                  onChange={(e) => setMergeBrief(e.target.value)}
                  rows={8}
                  maxLength={MAX_BRIEF}
                  disabled={merging}
                  placeholder="Paste the second brief here — it will be read by the AI and its deliverables and steps added below."
                  className="w-full rounded-[12px] border-2 border-line bg-background p-3 text-[13px] leading-5 text-deep-navy placeholder:text-faint focus:border-primary focus:bg-surface focus:outline-none disabled:opacity-60"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMerge}
                    disabled={merging}
                    aria-busy={merging}
                    className="h-11 btn-pandan px-4 text-[13px] leading-5 disabled:opacity-50"
                  >
                    {merging ? "Reading the brief…" : "Read and add it"}
                  </button>
                  <span className="font-mono text-xs tabular text-muted">
                    {mergeBrief.trim().length.toLocaleString()} /{" "}
                    {MAX_BRIEF.toLocaleString()} characters
                  </span>
                </div>
                {merging ? (
                  <AiReadingCard title="Reading the second brief…" />
                ) : null}
              </div>
            </div>
          </div>
          {mergeNote ? (
            <p className="rounded-[12px] border-2 border-secondary bg-primary-surface p-3 text-[13px] leading-5 font-medium text-primary-ink">
              {mergeNote}
            </p>
          ) : null}
          {mergeError ? (
            <p
              key={`merge-shake-${mergeShakeKey}`}
              role="alert"
              className="pd-shake rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
            >
              {mergeError}
            </p>
          ) : null}
        </div>

        {/* Deliverables */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] leading-[20px] font-bold tracking-[-0.015em] text-deep-navy">
              Deliverables
            </h2>
            <button
              type="button"
              onClick={addDeliverable}
              className="h-10 rounded-[10px] border-2 border-line bg-surface px-3.5 text-xs font-bold text-deep-navy transition-colors hover:border-secondary"
            >
              + Add
            </button>
          </div>

          {data.deliverables.length === 0 ? (
            <p className="rounded-[16px] border-2 border-dashed border-line bg-surface p-4 text-[13px] leading-5 text-muted">
              No deliverables yet. Add what you must submit.
            </p>
          ) : null}

          {data.deliverables.map((d) => {
            const needsConfirm =
              (d.due_date_assumed || d.due_date === null) && !d.date_confirmed;
            return (
              <div
                key={d.id}
                className="flex flex-col gap-2.5 rounded-[16px] border-2 border-line bg-surface p-4"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={d.name}
                    onChange={(e) =>
                      updateDeliverable(d.id, { name: e.target.value })
                    }
                    placeholder="What must be submitted"
                    maxLength={300}
                    className="h-11 min-w-0 flex-1 rounded-[10px] border-2 border-line bg-background px-3 text-[13px] font-medium leading-5 text-deep-navy placeholder:text-faint focus:border-primary focus:bg-surface focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeDeliverable(d.id)}
                    className="h-11 shrink-0 rounded-[10px] border-2 border-danger-border bg-surface px-3.5 text-xs font-bold text-danger transition-colors hover:bg-danger-bg"
                  >
                    Delete
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={d.due_date ?? ""}
                    onChange={(e) =>
                      updateDeliverable(d.id, {
                        due_date: e.target.value || null,
                        // The student set the date themselves.
                        date_confirmed: Boolean(e.target.value),
                      })
                    }
                    aria-label="Due date"
                    className="h-11 rounded-[10px] border-2 border-line bg-background px-3 font-mono text-[13px] tabular leading-5 text-deep-navy focus:border-primary focus:bg-surface focus:outline-none"
                  />
                  <input
                    type="time"
                    value={d.due_time ?? ""}
                    onChange={(e) =>
                      updateDeliverable(d.id, {
                        due_time: e.target.value || null,
                        date_confirmed: d.due_date !== null ? true : false,
                      })
                    }
                    aria-label="Due time"
                    className="h-11 rounded-[10px] border-2 border-line bg-background px-3 font-mono text-[13px] tabular leading-5 text-deep-navy focus:border-primary focus:bg-surface focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={d.weight_percent ?? ""}
                    placeholder="Weight %"
                    onChange={(e) =>
                      updateDeliverable(d.id, {
                        weight_percent:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                    aria-label="Weight percent"
                    className="h-11 w-28 rounded-[10px] border-2 border-line bg-background px-3 font-mono text-[13px] tabular leading-5 text-deep-navy placeholder:text-faint focus:border-primary focus:bg-surface focus:outline-none"
                  />
                </div>
                {needsConfirm ? (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-urgent-border bg-urgent-bg px-2.5 py-1 text-xs font-semibold text-urgent-text">
                      <AlertTriangle size={12} strokeWidth={2.2} aria-hidden />
                      Assumed or missing, please confirm
                    </span>
                    <button
                      type="button"
                      disabled={!d.due_date}
                      onClick={() =>
                        updateDeliverable(d.id, { date_confirmed: true })
                      }
                      className="h-10 rounded-[10px] border-2 border-secondary bg-primary-surface px-3 text-xs font-bold text-primary-ink transition-colors hover:brightness-[0.98] disabled:opacity-40"
                    >
                      Confirm date
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Steps */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] leading-[20px] font-bold tracking-[-0.015em] text-deep-navy">
              Steps
            </h2>
            <button
              type="button"
              onClick={addStep}
              className="h-10 rounded-[10px] border-2 border-line bg-surface px-3.5 text-xs font-bold text-deep-navy transition-colors hover:border-secondary"
            >
              + Add
            </button>
          </div>

          {data.steps.length === 0 ? (
            <p className="rounded-[16px] border-2 border-dashed border-line bg-surface p-4 text-[13px] leading-5 text-muted">
              No steps yet. Add the work you&apos;ll need to do.
            </p>
          ) : null}

          {data.steps.map((s, index) => (
            <div
              key={s.id}
              className="flex flex-col gap-2.5 rounded-[16px] border-2 border-line bg-surface p-4"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-track font-mono text-xs font-bold tabular text-muted">
                  {index + 1}
                </span>
                <input
                  type="text"
                  value={s.title}
                  onChange={(e) => updateStep(s.id, { title: e.target.value })}
                  placeholder="What you'll do"
                  maxLength={300}
                  className="h-11 min-w-0 flex-1 rounded-[10px] border-2 border-line bg-background px-3 text-[13px] font-medium leading-5 text-deep-navy placeholder:text-faint focus:border-primary focus:bg-surface focus:outline-none"
                />
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={s.est_hours}
                  onChange={(e) =>
                    updateStep(s.id, { est_hours: Number(e.target.value) })
                  }
                  aria-label="Estimated hours"
                  className="h-11 w-20 rounded-[10px] border-2 border-line bg-background px-3 font-mono text-[13px] tabular leading-5 text-deep-navy focus:border-primary focus:bg-surface focus:outline-none"
                />
                <span className="font-mono text-xs font-semibold text-muted">
                  h
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={s.deliverable_id ?? ""}
                  onChange={(e) =>
                    updateStep(s.id, { deliverable_id: e.target.value || null })
                  }
                  aria-label="Deliverable"
                  className="h-11 rounded-[10px] border-2 border-line bg-background px-3 text-[13px] font-medium leading-5 text-deep-navy focus:border-primary focus:bg-surface focus:outline-none"
                >
                  <option value="" className="bg-surface text-deep-navy">
                    No deliverable
                  </option>
                  {data.deliverables.map((d) => (
                    <option
                      key={d.id}
                      value={d.id}
                      className="bg-surface text-deep-navy"
                    >
                      {d.name || "(unnamed)"}
                    </option>
                  ))}
                </select>
                {/* W-F3: group ownership chip */}
                <input
                  type="text"
                  value={s.owner ?? "Me"}
                  onChange={(e) => updateStep(s.id, { owner: e.target.value })}
                  maxLength={40}
                  aria-label={`Owner for "${s.title}"`}
                  placeholder="Me"
                  className="h-10 w-28 rounded-full border-2 border-line bg-background px-3 text-xs font-semibold text-deep-navy placeholder:text-faint focus:border-primary focus:bg-surface focus:outline-none"
                />
                {s.uncertain ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-urgent-border bg-urgent-bg px-2.5 py-1 text-xs font-semibold text-urgent-text">
                    <AlertTriangle size={12} strokeWidth={2.2} aria-hidden />
                    Uncertain estimate
                  </span>
                ) : null}
                {s.linked_criterion ? (
                  <span className="text-xs text-muted">
                    Marked on: {s.linked_criterion}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => moveStep(s.id, -1)}
                  disabled={index === 0}
                  className="inline-flex h-10 items-center gap-1 rounded-[10px] border-2 border-line bg-background px-3 text-xs font-bold text-deep-navy transition-colors hover:border-secondary disabled:opacity-40"
                >
                  <ArrowUp size={13} strokeWidth={2.2} aria-hidden />
                  Up
                </button>
                <button
                  type="button"
                  onClick={() => moveStep(s.id, 1)}
                  disabled={index === data.steps.length - 1}
                  className="inline-flex h-10 items-center gap-1 rounded-[10px] border-2 border-line bg-background px-3 text-xs font-bold text-deep-navy transition-colors hover:border-secondary disabled:opacity-40"
                >
                  <ArrowDown size={13} strokeWidth={2.2} aria-hidden />
                  Down
                </button>
                <button
                  type="button"
                  onClick={() => removeStep(s.id)}
                  className="ml-auto h-10 rounded-[10px] border-2 border-danger-border bg-surface px-3.5 text-xs font-bold text-danger transition-colors hover:bg-danger-bg"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Warnings and rubric (collapsed) */}
        {data.warnings.length > 0 ? (
          <details className="rounded-[16px] border-2 border-line bg-surface p-4">
            <summary className="cursor-pointer text-[13px] leading-5 font-bold text-deep-navy">
              Warnings from the model ({data.warnings.length})
            </summary>
            <ul className="mt-2.5 flex list-disc flex-col gap-1 pl-4 text-[13px] leading-5 text-muted">
              {data.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        ) : null}

        {data.rubric.length > 0 ? (
          <details className="rounded-[16px] border-2 border-line bg-surface p-4">
            <summary className="cursor-pointer text-[13px] leading-5 font-bold text-deep-navy">
              Rubric ({data.rubric.length})
            </summary>
            <ul className="mt-2.5 flex flex-col gap-2 text-[13px] leading-5">
              {data.rubric.map((r, i) => (
                <li key={i} className="flex flex-col gap-0.5">
                  <span className="font-semibold text-deep-navy">
                    {r.criterion}
                    {r.weight_percent !== null ? ` (${r.weight_percent}%)` : ""}
                  </span>
                  <span className="text-xs text-muted">
                    &ldquo;{r.source_quote}&rdquo;
                  </span>
                  {r.quote_unverified ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-urgent-text">
                      <AlertTriangle size={12} strokeWidth={2.2} aria-hidden />
                      Quote not found in the brief
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {data.format_requirements.word_count ||
        data.format_requirements.citation_style ||
        data.format_requirements.other ? (
          <details className="rounded-[16px] border-2 border-line bg-surface p-4">
            <summary className="cursor-pointer text-[13px] leading-5 font-bold text-deep-navy">
              Format requirements
            </summary>
            <ul className="mt-2.5 flex flex-col gap-1 text-[13px] leading-5 text-muted">
              {data.format_requirements.word_count ? (
                <li>Word count: {data.format_requirements.word_count}</li>
              ) : null}
              {data.format_requirements.citation_style ? (
                <li>
                  Citation style: {data.format_requirements.citation_style}
                </li>
              ) : null}
              {data.format_requirements.other ? (
                <li>{data.format_requirements.other}</li>
              ) : null}
            </ul>
          </details>
        ) : null}

        {/* Issues (2.2: shakes on every failed save attempt) */}
        {issues.length > 0 ? (
          <div
            key={`issues-shake-${issueShakeKey}`}
            role="alert"
            className="pd-shake flex flex-col gap-1 rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
          >
            {issues.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
          </div>
        ) : null}

        {/* Sticky save bar (flow mode — no tab bar, the action stays visible) */}
        <div
          className={
            embedded
              ? "pt-2"
              : "sticky bottom-0 -mx-4 mt-2 border-t-2 border-line bg-surface px-4 py-3 md:-mx-6 md:px-6"
          }
        >
          <button
            type="button"
            onClick={scheduleIt}
            disabled={saving}
            className="h-11 w-full btn-pandan text-[13px] leading-5 disabled:opacity-50"
          >
            {saving
              ? "Saving…"
              : plan.editId
                ? "Save & re-schedule"
                : embedded
                  ? "Save and schedule into my week"
                  : "Save and schedule"}
          </button>
        </div>
      </div>
    </section>
  );
}
