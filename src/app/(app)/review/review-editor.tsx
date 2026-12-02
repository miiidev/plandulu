"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  emptyManualPlanData,
  PENDING_PLAN_KEY,
  type PendingPlan,
} from "@/lib/ai/toPlanData";
import { schedule } from "@/lib/schedule/schedule";
import type { PlanData, TimetableData } from "@/lib/schedule/types";
import { createClient } from "@/lib/supabase/client";
import { createPlan } from "@/lib/storage/planRepo";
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
}

export default function ReviewEditor() {
  const router = useRouter();
  const [plan, setPlan] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(true);
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Load the pending plan (from Start) or start a blank manual plan.
  // sessionStorage is an external system, so the read happens after mount
  // (asynchronously, to keep React's render cascade rules happy).
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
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
            setPlan({ title: candidate.title, data: candidate.data, manual: false });
            setLoading(false);
            return;
          }
        }
      } catch {
        // fall through to manual mode
      }
      setPlan({ title: "My assignment", data: emptyManualPlanData(), manual: true });
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <p className="text-sm text-zinc-600">Loading…</p>;
  }
  if (!plan) {
    return <p className="text-sm text-zinc-600">Something went wrong.</p>;
  }

  const { data, title } = plan;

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

      // Save the plan with its sessions and open the Plan screen.
      const saved: PlanData = { ...data, steps: result.steps };
      const id = await createPlan(supabase, title, saved);
      sessionStorage.removeItem(PENDING_PLAN_KEY);
      router.push(`/plan?id=${id}`);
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
        <h1 className="text-2xl font-semibold tracking-tight">Review the plan</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Check the details from the brief, then schedule it.
          {plan.manual ? " (You're filling this in yourself.)" : ""}
        </p>
      </div>

      <input
        type="text"
        value={plan.title}
        onChange={(e) => setPlan({ ...plan, title: e.target.value })}
        maxLength={200}
        aria-label="Plan title"
        className="h-11 rounded-lg border border-zinc-300 px-3 text-sm font-medium"
      />

      {/* Deliverables */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Deliverables</h2>
          <button
            type="button"
            onClick={addDeliverable}
            className="h-9 rounded-lg border border-zinc-300 px-3 text-xs font-medium"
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
              className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={d.name}
                  onChange={(e) => updateDeliverable(d.id, { name: e.target.value })}
                  placeholder="What must be submitted"
                  maxLength={300}
                  className="h-11 flex-1 rounded-lg border border-zinc-300 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => removeDeliverable(d.id)}
                  className="h-11 shrink-0 rounded-lg border border-red-200 px-3 text-xs font-medium text-red-700"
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
                  className="h-11 rounded-lg border border-zinc-300 px-3 text-sm"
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
                  className="h-11 rounded-lg border border-zinc-300 px-3 text-sm"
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
                  className="h-11 w-24 rounded-lg border border-zinc-300 px-3 text-sm"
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
                    className="h-9 rounded-lg border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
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
            className="h-9 rounded-lg border border-zinc-300 px-3 text-xs font-medium"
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
            className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 text-xs text-zinc-500">{index + 1}</span>
              <input
                type="text"
                value={s.title}
                onChange={(e) => updateStep(s.id, { title: e.target.value })}
                placeholder="What you'll do"
                maxLength={300}
                className="h-11 flex-1 rounded-lg border border-zinc-300 px-3 text-sm"
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={s.est_hours}
                onChange={(e) => updateStep(s.id, { est_hours: Number(e.target.value) })}
                aria-label="Estimated hours"
                className="h-11 w-20 rounded-lg border border-zinc-300 px-3 text-sm"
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
                className="h-11 rounded-lg border border-zinc-300 px-2 text-sm"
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
                className="h-9 rounded-lg border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
              >
                ↑ Up
              </button>
              <button
                type="button"
                onClick={() => moveStep(s.id, 1)}
                disabled={index === data.steps.length - 1}
                className="h-9 rounded-lg border border-zinc-300 px-3 text-xs font-medium disabled:opacity-40"
              >
                ↓ Down
              </button>
              <button
                type="button"
                onClick={() => removeStep(s.id)}
                className="h-9 rounded-lg border border-red-200 px-3 text-xs font-medium text-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Warnings and rubric (collapsed) */}
      {data.warnings.length > 0 ? (
        <details className="rounded-lg border border-zinc-200 p-3">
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
        <details className="rounded-lg border border-zinc-200 p-3">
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
        <details className="rounded-lg border border-zinc-200 p-3">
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
        <div role="alert" className="flex flex-col gap-1 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
        </div>
      ) : null}

      <button
        type="button"
        onClick={scheduleIt}
        disabled={saving}
        className="h-12 rounded-lg bg-teal-700 text-sm font-semibold text-white disabled:opacity-50"
      >
        {saving ? "Scheduling…" : "Looks good, schedule it"}
      </button>

      <div className="flex justify-between text-sm">
        <Link href="/start" className="text-teal-700 underline">
          ← Back to the brief
        </Link>
      </div>
    </section>
  );
}
