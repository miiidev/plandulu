"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  aiPlanToPlanData,
  emptyManualPlanData,
  PENDING_PLAN_KEY,
  type PendingPlan,
} from "@/lib/ai/toPlanData";
import { mergePlanData, mergeSummary } from "@/lib/ai/merge";
import type { PlanFromAi } from "@/lib/ai/plan";
import { schedule } from "@/lib/schedule/schedule";
import type { PlanData, TimetableData } from "@/lib/schedule/types";
import { createClient } from "@/lib/supabase/client";
import { createPlan, loadPlan, updatePlanRow } from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import { isValidYMD } from "@/lib/dates";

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

export default function ReviewEditor() {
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
        data: emptyManualPlanData(),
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
    return <p className="text-sm text-zinc-600">Loading…</p>;
  }
  if (!plan) {
    return <p className="text-sm text-zinc-600">Something went wrong.</p>;
  }

  const { data, title, editId } = plan;

  function updateData(patch: Partial<PlanData>) {
    setPlan((p) => (p ? { ...p, data: { ...p.data, ...patch } } : p));
  }

  function updateDeliverable(id: string, patch: Partial<PlanData["deliverables"][number]>) {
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
      steps: data.steps.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i + 1 })),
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
      const body = (await response.json().catch(() => null)) as
        | { plan?: PlanFromAi; model?: string; error?: string; message?: string }
        | null;

      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (body?.error === "limit") {
        setMergeError(
          "You've reached the daily limit of AI reads, so this brief can't be added. You can still add its deliverables and steps yourself.",
        );
        return;
      }
      if (body?.error === "invalid") {
        setMergeError(body.message ?? "The brief is not valid.");
        return;
      }
      if (body?.error === "ai_failed" || !body?.plan) {
        setMergeError(
          "The AI couldn't read the brief just now — it can be slow or busy. Try again in a minute.",
        );
        return;
      }

      const incoming = aiPlanToPlanData(body.plan, body.model ?? null);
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
      setMergeError("Could not reach the server. Check your connection and try again.");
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

      const today = todayInMalaysia();
      const result = schedule({
        deliverables: data.deliverables,
        steps: data.steps,
        timetable,
        today,
        now: nowInMalaysia(),
        bufferDays: data.settings.bufferDays,
      });

      // Save the plan with its sessions and open the Plan screen. When
      // editing a saved plan (?id=), one update writes title + document to
      // the SAME row (no schema change); the scheduler keeps done sessions.
      const saved: PlanData = { ...data, steps: result.steps };
      if (editId) {
        await updatePlanRow(supabase, editId, { title, data: saved });
        router.push(`/plan?id=${editId}`);
      } else {
        const id = await createPlan(supabase, title, saved);
        sessionStorage.removeItem(PENDING_PLAN_KEY);
        router.push(`/plan?id=${id}`);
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
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {plan.editId ? "Edit the plan" : "Review the plan"}
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          {plan.editId
            ? "Editing a saved plan — saving re-schedules it (sessions you've done stay done)."
            : "Check the details from the brief, then schedule it."}
          {plan.manual ? " (You're filling this in yourself.)" : ""}
        </p>
      </div>

      <input
        type="text"
        value={plan.title}
        onChange={(e) => setPlan({ ...plan, title: e.target.value })}
        maxLength={200}
        aria-label="Plan title"
        className="h-11 rounded-xl border border-zinc-300 px-3 text-sm font-medium"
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
          className="h-11 self-start rounded-xl border border-zinc-300 px-4 text-sm font-medium disabled:opacity-40"
        >
          {mergeOpen ? "Close" : "+ Add another brief"}
        </button>
        {mergeOpen ? (
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3">
            <label htmlFor="second-brief" className="text-xs font-semibold text-zinc-700">
              Second assignment brief
            </label>
            <textarea
              id="second-brief"
              value={mergeBrief}
              onChange={(e) => setMergeBrief(e.target.value)}
              rows={8}
              maxLength={MAX_BRIEF}
              placeholder="Paste the second brief here — it will be read by the AI and its deliverables and steps added below."
              className="w-full rounded-xl border border-zinc-300 p-3 text-sm"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMerge}
                disabled={merging}
                className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {merging ? "Reading the brief…" : "Read and add it"}
              </button>
              <span className="text-xs text-zinc-500">
                {mergeBrief.trim().length.toLocaleString()} / {MAX_BRIEF.toLocaleString()} characters
              </span>
            </div>
            {merging ? (
              <p className="text-xs text-zinc-600">This can take up to a minute.</p>
            ) : null}
          </div>
        ) : null}
        {mergeNote ? (
          <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800">{mergeNote}</p>
        ) : null}
        {mergeError ? (
          <p role="alert" className="text-sm text-red-700">{mergeError}</p>
        ) : null}
      </div>

      {/* Deliverables */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Deliverables</h2>
          <button
            type="button"
            onClick={addDeliverable}
            className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
          >
            + Add
          </button>
        </div>

        {data.deliverables.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No deliverables yet. Add what you must submit.
          </p>
        ) : null}

        {data.deliverables.map((d) => {
          const needsConfirm =
            (d.due_date_assumed || d.due_date === null) && !d.date_confirmed;
          return (
            <div
              key={d.id}
              className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={d.name}
                  onChange={(e) => updateDeliverable(d.id, { name: e.target.value })}
                  placeholder="What must be submitted"
                  maxLength={300}
                  className="h-11 flex-1 rounded-xl border border-zinc-300 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => removeDeliverable(d.id)}
                  className="h-11 shrink-0 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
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
                  className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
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
                  className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={d.weight_percent ?? ""}
                  placeholder="Weight %"
                  onChange={(e) =>
                    updateDeliverable(d.id, {
                      weight_percent: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  aria-label="Weight percent"
                  className="h-11 w-24 rounded-xl border border-zinc-300 px-3 text-sm"
                />
              </div>
              {needsConfirm ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">
                    Assumed or missing, please confirm
                  </span>
                  <button
                    type="button"
                    disabled={!d.due_date}
                    onClick={() => updateDeliverable(d.id, { date_confirmed: true })}
                    className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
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
          <h2 className="text-sm font-semibold">Steps</h2>
          <button
            type="button"
            onClick={addStep}
            className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
          >
            + Add
          </button>
        </div>

        {data.steps.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No steps yet. Add the work you&apos;ll need to do.
          </p>
        ) : null}

        {data.steps.map((s, index) => (
          <div
            key={s.id}
            className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 text-xs text-zinc-500">{index + 1}</span>
              <input
                type="text"
                value={s.title}
                onChange={(e) => updateStep(s.id, { title: e.target.value })}
                placeholder="What you'll do"
                maxLength={300}
                className="h-11 flex-1 rounded-xl border border-zinc-300 px-3 text-sm"
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={s.est_hours}
                onChange={(e) => updateStep(s.id, { est_hours: Number(e.target.value) })}
                aria-label="Estimated hours"
                className="h-11 w-20 rounded-xl border border-zinc-300 px-3 text-sm"
              />
              <span className="text-xs text-zinc-500">h</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={s.deliverable_id ?? ""}
                onChange={(e) =>
                  updateStep(s.id, { deliverable_id: e.target.value || null })
                }
                aria-label="Deliverable"
                className="h-11 rounded-xl border border-zinc-300 px-2 text-sm"
              >
                <option value="">No deliverable</option>
                {data.deliverables.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name || "(unnamed)"}
                  </option>
                ))}
              </select>
              {s.uncertain ? (
                <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs text-zinc-600">
                  ⚠ uncertain estimate
                </span>
              ) : null}
              {s.linked_criterion ? (
                <span className="text-xs text-zinc-500">
                  Marked on: {s.linked_criterion}
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => moveStep(s.id, -1)}
                disabled={index === 0}
                className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
              >
                ↑ Up
              </button>
              <button
                type="button"
                onClick={() => moveStep(s.id, 1)}
                disabled={index === data.steps.length - 1}
                className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
              >
                ↓ Down
              </button>
              <button
                type="button"
                onClick={() => removeStep(s.id)}
                className="h-9 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Warnings and rubric (collapsed) */}
      {data.warnings.length > 0 ? (
        <details className="rounded-xl border border-zinc-200 shadow-sm p-3">
          <summary className="text-sm font-semibold">
            Warnings from the model ({data.warnings.length})
          </summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-sm text-zinc-600">
            {data.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {data.rubric.length > 0 ? (
        <details className="rounded-xl border border-zinc-200 shadow-sm p-3">
          <summary className="text-sm font-semibold">
            Rubric ({data.rubric.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {data.rubric.map((r, i) => (
              <li key={i} className="flex flex-col gap-0.5">
                <span className="font-medium">
                  {r.criterion}
                  {r.weight_percent !== null ? ` (${r.weight_percent}%)` : ""}
                </span>
                <span className="text-xs text-zinc-500">
                  &ldquo;{r.source_quote}&rdquo;
                </span>
                {r.quote_unverified ? (
                  <span className="text-xs text-amber-700">
                    ⚠ Quote not found in the brief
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
        <details className="rounded-xl border border-zinc-200 shadow-sm p-3">
          <summary className="text-sm font-semibold">Format requirements</summary>
          <ul className="mt-2 flex flex-col gap-1 text-sm text-zinc-600">
            {data.format_requirements.word_count ? (
              <li>Word count: {data.format_requirements.word_count}</li>
            ) : null}
            {data.format_requirements.citation_style ? (
              <li>Citation style: {data.format_requirements.citation_style}</li>
            ) : null}
            {data.format_requirements.other ? (
              <li>{data.format_requirements.other}</li>
            ) : null}
          </ul>
        </details>
      ) : null}

      {/* Issues */}
      {issues.length > 0 ? (
        <div role="alert" className="flex flex-col gap-1 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
        </div>
      ) : null}

      <button
        type="button"
        onClick={scheduleIt}
        disabled={saving}
        className="h-12 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-sm font-semibold text-white disabled:opacity-50"
      >
        {saving
          ? "Saving…"
          : plan.editId
            ? "Save & re-schedule"
            : "Looks good, schedule it"}
      </button>

      <div className="flex justify-between text-sm">
        <Link href="/start" className="text-teal-700 underline">
          ← Back to the brief
        </Link>
      </div>
    </section>
  );
}
