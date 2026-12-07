"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Check, Copy, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatHhmm, formatYMD } from "@/lib/dates";
import {
  COURSE_COLOR_KEYS,
  COURSE_COLORS,
  classColorKeyFor,
} from "@/lib/courseColors";
import type {
  Busy,
  Class,
  CourseColorKey,
  Day,
  TimetableData,
} from "@/lib/schedule/types";
import { createClient } from "@/lib/supabase/client";
import { saveTimetable } from "@/lib/storage/timetableRepo";
import {
  parseIcsClasses,
  type IcsClassCandidate,
} from "@/lib/calendar/parseIcs";
import {
  MALAYSIA_HOLIDAYS,
  mergeHolidayDaysOff,
} from "@/lib/holidays/malaysia";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import SegmentedControl from "../segmented-control";
import {
  applyStudyPreset,
  detectStudyPreset,
  STUDY_PRESETS,
  STUDY_PRESET_KEYS,
} from "@/lib/studyPresets";

function todayYMD(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
}

// W-… library adoption (Stage C): the Grid skin is FullCalendar —
// drag-to-create, drag-to-move, resize and click-to-edit are
// library-supported. Lazy-loaded + no SSR (FullCalendar touches window).
const TimetableCalendar = dynamic(() => import("./timetable-calendar"), {
  ssr: false,
  loading: () => (
    <div className="h-[420px] animate-pulse rounded-[16px] border-2 border-line bg-track" />
  ),
});
import {
  addDayOff,
  addMinutesToHhmm,
  busyIssues,
  classIssues,
  copyClassesToDays,
  DAY_NAMES,
  dayOffIssues,
  duplicateClassToDays,
  durationMinutes,
  pasteClassAtSlot,
  skippedTimetable,
  sortBusy,
  validateTimetable,
  type ValidationIssue,
} from "@/lib/timetableValidation";

interface Props {
  initial: TimetableData;
  isNew: boolean;
  loadError: boolean;
}

type SaveState = "idle" | "saving" | "saved";

export default function TimetableEditor({ initial, isNew, loadError }: Props) {
  const router = useRouter();
  const [data, setData] = useState<TimetableData>(initial);
  const [activeDay, setActiveDay] = useState<Day>(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [copyOpen, setCopyOpen] = useState(false);
  // 2.2: in-place "Copied" flash after a whole-day copy.
  const [copiedFlash, setCopiedFlash] = useState(false);
  // 2.2: validation shake re-triggers on every failed attempt.
  const [shakeKey, setShakeKey] = useState(0);
  const [copyDays, setCopyDays] = useState<Set<number>>(new Set());
  // 1.3: first-time onboarding — flipped once the user saves ≥1 class.
  const [savedWithClasses, setSavedWithClasses] = useState(false);
  // Duplicate / copy-paste a SINGLE class to other days or another time.
  const [dupTarget, setDupTarget] = useState<{
    source: Class;
    mode: "days" | "slot";
    days: Set<Day>;
    targetDay: Day;
    start: string;
    end: string;
    error: string | null;
  } | null>(null);
  // F8: which editor skin is shown. The list editor stays the default and
  // the accessible fallback; the grid is an alternative input method.
  const [skin, setSkin] = useState<"list" | "grid">("list");

  // Days off & one-off busy blocks (F1).
  const [dayOffDate, setDayOffDate] = useState("");
  const [dayOffError, setDayOffError] = useState<string | null>(null);
  const [busyForm, setBusyForm] = useState({
    id: null as string | null,
    date: "",
    start: "",
    end: "",
    note: "",
  });
  const [busyFormIssues, setBusyFormIssues] = useState<ValidationIssue[]>([]);

  // Add / edit class form.
  const [form, setForm] = useState({
    id: null as string | null,
    name: "",
    start: "09:00",
    end: "10:00",
  });
  const [formIssues, setFormIssues] = useState<ValidationIssue[]>([]);

  const dayClasses = data.classes.filter((c) => c.day === activeDay);

  function update(patch: Partial<TimetableData>) {
    setData((d) => ({ ...d, ...patch }));
  }

  function resetForm() {
    setForm({ id: null, name: "", start: form.start, end: form.end });
    setFormIssues([]);
  }

  function submitClass() {
    const errors = classIssues(
      { day: activeDay, name: form.name, start: form.start, end: form.end },
      data.classes,
      form.id ?? undefined,
    );
    if (errors.length > 0) {
      setFormIssues(errors);
      setShakeKey((k) => k + 1);
      return;
    }
    setFormIssues([]);
    if (form.id) {
      update({
        classes: data.classes.map((c) =>
          c.id === form.id
            ? { ...c, name: form.name.trim(), start: form.start, end: form.end }
            : c,
        ),
        skipped: false,
      });
    } else {
      const cls: Class = {
        id: crypto.randomUUID(),
        day: activeDay,
        start: form.start,
        end: form.end,
        name: form.name.trim(),
      };
      update({ classes: [...data.classes, cls], skipped: false });
    }
    resetForm();
  }

  function editClass(c: Class) {
    setForm({ id: c.id, name: c.name, start: c.start, end: c.end });
    setFormIssues([]);
  }

  function openDuplicate(c: Class) {
    setDupTarget({
      source: c,
      mode: "days",
      days: new Set(),
      targetDay: ((c.day + 1) % 7) as Day,
      start: c.start,
      end: c.end,
      error: null,
    });
  }

  function applyDuplicate() {
    if (!dupTarget) return;
    if (dupTarget.mode === "days") {
      if (dupTarget.days.size === 0) return;
      const targets = Array.from(dupTarget.days).sort((a, b) => a - b);
      const { added, skipped } = duplicateClassToDays(
        dupTarget.source,
        targets,
        data.classes,
      );
      if (added.length > 0) {
        update({ classes: [...data.classes, ...added], skipped: false });
        const names = added.map((c) => DAY_NAMES[c.day]).join(", ");
        toast.success(
          skipped.length > 0
            ? `Duplicated to ${names} (${skipped.length} skipped due to overlap).`
            : `Duplicated "${dupTarget.source.name}" to ${names}.`,
        );
      }
      if (skipped.length > 0) {
        setDupTarget({
          ...dupTarget,
          days: new Set(),
          error: skipped.map((s) => s.reason).join(" "),
        });
      } else {
        setDupTarget(null);
      }
      return;
    }

    const res = pasteClassAtSlot(
      dupTarget.source,
      { day: dupTarget.targetDay, start: dupTarget.start, end: dupTarget.end },
      data.classes,
    );
    if (!res.ok) {
      setDupTarget({
        ...dupTarget,
        error: res.issues[0]?.message ?? "Invalid slot.",
      });
      return;
    }
    update({ classes: [...data.classes, res.created], skipped: false });
    toast.success(
      `Copied "${res.created.name}" to ${DAY_NAMES[res.created.day]} ${formatHhmm(res.created.start)}–${formatHhmm(res.created.end)}.`,
    );
    setDupTarget(null);
  }

  function removeClass(id: string) {
    update({ classes: data.classes.filter((c) => c.id !== id) });
    if (form.id === id) resetForm();
    if (dupTarget?.source.id === id) setDupTarget(null);
  }

  function resetBusyForm() {
    setBusyForm({ id: null, date: "", start: "", end: "", note: "" });
    setBusyFormIssues([]);
  }

  function submitBusy() {
    const errors = busyIssues({
      date: busyForm.date,
      start: busyForm.start,
      end: busyForm.end,
      note: busyForm.note,
    });
    if (errors.length > 0) {
      setBusyFormIssues(errors);
      setShakeKey((k) => k + 1);
      return;
    }
    setBusyFormIssues([]);
    const start = busyForm.start === "" ? null : busyForm.start;
    const end = busyForm.end === "" ? null : busyForm.end;
    if (busyForm.id) {
      update({
        busy: data.busy.map((b) =>
          b.id === busyForm.id
            ? {
                ...b,
                date: busyForm.date,
                start,
                end,
                note: busyForm.note.trim(),
              }
            : b,
        ),
      });
    } else {
      const block: Busy = {
        id: crypto.randomUUID(),
        date: busyForm.date,
        start,
        end,
        note: busyForm.note.trim(),
      };
      update({ busy: [...data.busy, block] });
    }
    resetBusyForm();
  }

  function editBusy(b: Busy) {
    setBusyForm({
      id: b.id,
      date: b.date,
      start: b.start ?? "",
      end: b.end ?? "",
      note: b.note,
    });
    setBusyFormIssues([]);
  }

  function removeBusy(id: string) {
    update({ busy: data.busy.filter((b) => b.id !== id) });
    if (busyForm.id === id) resetBusyForm();
  }

  /**
   * Subject color: applies to EVERY class with the same name (lecture +
   * sections share the hue). `null` clears the explicit choice so the
   * deterministic auto-assignment takes over.
   */
  function setClassColor(name: string, color: CourseColorKey | null) {
    update({
      classes: data.classes.map((c) => {
        if (c.name !== name) return c;
        if (color === null) {
          return {
            id: c.id,
            day: c.day,
            start: c.start,
            end: c.end,
            name: c.name,
          };
        }
        return { ...c, color };
      }),
      skipped: false,
    });
  }

  function addDayOffAction() {
    const errors = dayOffIssues(dayOffDate, data.daysOff);
    if (errors.length > 0) {
      setDayOffError(errors[0].message);
      setShakeKey((k) => k + 1);
      return;
    }
    setDayOffError(null);
    update({ daysOff: addDayOff(data.daysOff, dayOffDate) });
    setDayOffDate("");
  }

  function toggleCopyDay(day: number) {
    setCopyDays((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  function doCopy() {
    const targets = [...copyDays].filter((d) => d !== activeDay);
    if (targets.length === 0 || dayClasses.length === 0) return;
    // Replace the target days' classes with copies of this day's classes.
    const kept = data.classes.filter((c) => !targets.includes(c.day));
    const copies = copyClassesToDays(dayClasses, targets as Day[]);
    update({ classes: [...kept, ...copies], skipped: false });
    setCopyOpen(false);
    setCopyDays(new Set());
    // 2.2: in-place confirmation flash on the trigger button.
    setCopiedFlash(true);
    window.setTimeout(() => setCopiedFlash(false), 1600);
  }

  /** Saves the timetable; returns true on success (drives the onboarding
   * banner's "Skip for now →" navigation). */
  async function save(next?: TimetableData): Promise<boolean> {
    const target = next ?? data;
    const errors = validateTimetable(target);
    if (errors.length > 0) {
      setIssues(errors);
      setSaveError(null);
      return false;
    }
    setIssues([]);
    setSaveState("saving");
    setSaveError(null);
    try {
      const supabase = createClient();
      await saveTimetable(supabase, target);
      setData(target);
      if (target.classes.length > 0) setSavedWithClasses(true);
      setSaveState("saved");
      window.setTimeout(() => setSaveState("idle"), 2500);
      return true;
    } catch {
      setSaveError("Could not save. Check your connection and try again.");
      setSaveState("idle");
      return false;
    }
  }

  // 1.3: "Skip for now →" — saves the skipped timetable (default hours) and
  // goes straight to pasting the first brief.
  async function skipAndContinue() {
    const ok = await save(skippedTimetable());
    if (ok) router.push("/start");
  }

  const saving = saveState === "saving";

  // W-F4: .ics import preview state.
  const [icsPreview, setIcsPreview] = useState<{
    candidates: IcsClassCandidate[];
    fileName: string;
  } | null>(null);
  const [icsBusy, setIcsBusy] = useState(false);
  const [icsNotice, setIcsNotice] = useState<string | null>(null);
  const [holidaysOn, setHolidaysOn] = useState(
    () => mergeHolidayDaysOff(initial.daysOff).length > initial.daysOff.length,
  );

  async function handleIcsFile(file: File) {
    setIcsBusy(true);
    setIcsNotice(null);
    try {
      const text = await file.text();
      const candidates = parseIcsClasses(text);
      if (candidates.length === 0) {
        setIcsNotice(
          "No recurring classes found in that file. Only weekly recurring events become classes.",
        );
        setIcsPreview(null);
        return;
      }
      setIcsPreview({ candidates, fileName: file.name });
    } catch {
      setIcsNotice("Could not read that file.");
    }
    setIcsBusy(false);
  }

  function applyIcsImport() {
    if (!icsPreview) return;
    const converted = icsPreview.candidates.map((c, i) => ({
      id: `ics-${Date.now()}-${i}`,
      day: c.day,
      start: c.start,
      end: c.end,
      name: c.name,
    }));
    update({ classes: [...data.classes, ...converted], skipped: false });
    setIcsPreview(null);
    setIcsNotice(
      `Imported ${converted.length} class${converted.length === 1 ? "" : "es"}.`,
    );
  }

  function toggleHolidays() {
    const merged = mergeHolidayDaysOff(
      data.daysOff,
      holidaysOn ? [] : MALAYSIA_HOLIDAYS,
    );
    const added = merged.length - data.daysOff.length;
    update({ daysOff: merged });
    setHolidaysOn(!holidaysOn);
    setIcsNotice(
      added > 0
        ? `Added ${added} holiday${added === 1 ? "" : "s"} to your days off.`
        : "Holiday days off removed.",
    );
  }

  return (
    <section className="flex flex-col">
      {/* F4: full-bleed white header strip with the List | Grid segmented
          toggle on the strip (mobile-first, always tappable). */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pb-4 pt-5 sm:flex-row sm:items-center sm:justify-between md:px-6 lg:max-w-none">
          <div>
            <h1 className="text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
              {isNew ? "Set your timetable" : "Your timetable"}
            </h1>
            <p className="mt-0.5 text-[13px] text-muted">
              Classes, study hours, and days off.
            </p>
          </div>
          <SegmentedControl
            ariaLabel="Editor skin"
            options={[
              { value: "list", label: "List" },
              { value: "grid", label: "Grid" },
            ]}
            value={skin}
            onChange={setSkin}
            className="sm:w-44"
          />
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pb-8 pt-5 md:px-6 lg:max-w-none">
        {loadError ? (
          <p
            role="alert"
            className="rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
          >
            Could not load your saved timetable. You can still edit and save.
          </p>
        ) : null}

        {/* 1.3: first-time onboarding banner (isNew = no timetable saved yet). */}
        {isNew ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-secondary bg-primary-surface p-4">
            <div className="min-w-0">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-primary">
                Step 1 of 2
              </p>
              <p className="mt-0.5 text-[13.5px] font-semibold text-deep-navy">
                Add your weekly classes
              </p>
              <p className="mt-0.5 text-[12px] text-muted">
                PlanDulu fits study sessions into the gaps between them.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void skipAndContinue()}
              disabled={saving}
              className="h-11 shrink-0 btn-outline bg-surface px-4 text-[13px] text-primary disabled:opacity-50"
            >
              Skip for now →
            </button>
          </div>
        ) : null}

        {data.skipped ? (
          <p className="rounded-[12px] bg-[var(--urgent-bg)] p-3 text-[13px] leading-5 text-[var(--urgent-text)]">
            You skipped the timetable — the app uses default hours (3 h on
            weekdays, 4 h on weekends). Add a class and save to switch to your
            real timetable.
          </p>
        ) : null}

        {/* W-F4: .ics import + Malaysian public holidays (2-col on lg+) */}
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
          {/* W-F4: .ics import (dashed card) */}
          <div className="rounded-[16px] border-2 border-dashed border-secondary bg-surface p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-primary-surface text-primary-ink">
              <Upload size={18} strokeWidth={1.75} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="ics-upload"
                className={`block cursor-pointer text-[13px] leading-5 font-semibold text-foreground ${
                  icsBusy ? "pointer-events-none opacity-50" : ""
                }`}
              >
                {icsBusy
                  ? "Reading the file…"
                  : "Import classes from calendar (.ics)"}
              </label>
              <p className="text-[11px] text-muted">
                Weekly recurring events become classes. Read on your phone —
                never uploaded.
              </p>
            </div>
            <input
              id="ics-upload"
              type="file"
              accept=".ics,text/calendar"
              disabled={icsBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleIcsFile(file);
              }}
              className="sr-only"
            />
          </div>
          {/* 2.5: the .ics import preview glides via .pd-collapse. */}
          <div className="pd-collapse" data-open={icsPreview !== null}>
            <div inert={icsPreview === null}>
              {icsPreview ? (
                <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
                  <p className="text-[13px] text-foreground">
                    {icsPreview.candidates.length} class
                    {icsPreview.candidates.length === 1 ? "" : "es"} found in{" "}
                    {icsPreview.fileName} — conflicts with your existing classes
                    will be flagged on the grid.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {icsPreview.candidates.slice(0, 8).map((c, i) => (
                      <span
                        key={`${c.name}-${i}`}
                        className="rounded-full bg-primary-surface px-2 py-0.5 text-[10px] text-muted"
                      >
                        {c.name} · {c.start}
                      </span>
                    ))}
                    {icsPreview.candidates.length > 8 ? (
                      <span className="text-[10px] text-muted">
                        +{icsPreview.candidates.length - 8} more
                      </span>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={applyIcsImport}
                      className="h-11 flex-1 btn-pandan text-[13px]"
                    >
                      Add {icsPreview.candidates.length} classes
                    </button>
                    <button
                      type="button"
                      onClick={() => setIcsPreview(null)}
                      className="h-11 rounded-[8px] border border-line px-4 text-[13px] font-medium text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          {icsNotice ? (
            <p className="mt-2 text-xs text-muted">{icsNotice}</p>
          ) : null}
        </div>

        {/* W-F4: Malaysian public holidays */}
        <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] leading-5 font-semibold text-foreground">
                Malaysian public holidays
              </p>
              <p className="text-[11px] text-muted">
                Marks national holidays as days off (no sessions planned).
              </p>
            </div>
            <SwitchPrimitive.Root
              checked={holidaysOn}
              onCheckedChange={() => toggleHolidays()}
              disabled={icsBusy}
              aria-label="Malaysian public holidays"
              className="relative flex h-[26px] w-[44px] shrink-0 items-center rounded-full border border-line bg-track transition-colors data-[state=checked]:bg-primary"
            >
              <SwitchPrimitive.Thumb className="block h-[22px] w-[22px] translate-x-0.5 rounded-full bg-white transition-transform data-[state=checked]:translate-x-[18px]" />
            </SwitchPrimitive.Root>
          </div>
          {/* Preview chips: the next upcoming holidays from the curated list */}
          <div className="flex flex-wrap gap-1.5">
            {MALAYSIA_HOLIDAYS.filter((h) => h.date >= todayYMD())
              .slice(0, 4)
              .map((h) => (
                <span
                  key={h.date}
                  className="rounded-md border border-line bg-background px-2.5 py-1 font-mono text-[10px] tabular text-muted"
                >
                  {formatYMD(h.date).replace(/^[A-Za-z]+ /, "")} · {h.name}
                </span>
              ))}
          </div>
        </div>
        </div>

        {skin === "grid" ? (
          <TimetableCalendar
            classes={data.classes}
            onChange={(next) => update({ classes: next, skipped: false })}
          />
        ) : (
          <>
            {/* Week tabs */}
            <div className="grid grid-cols-7 gap-1" role="tablist">
              {DAY_NAMES.map((name, day) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={activeDay === day}
                  onClick={() => {
                    setActiveDay(day as Day);
                    resetForm();
                  }}
                  className={`h-11 rounded-[8px] text-xs font-medium ${
                    activeDay === day
                      ? "bg-primary transition-transform active:scale-[0.98] text-white"
                      : "border border-line text-foreground"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>

            {/* Classes for the selected day */}
            <div className="flex flex-col gap-3">
              <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em]">
                {DAY_NAMES[activeDay]} classes
              </h2>

              {dayClasses.length === 0 ? (
                <p className="text-[13px] leading-5 text-muted">
                  No classes on this day.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {dayClasses.map((c) => {
                    const subjectColor =
                      c.color ?? classColorKeyFor(c.name, data.classes);
                    const subjectTone = subjectColor
                      ? COURSE_COLORS[subjectColor]
                      : null;
                    return (
                      <li
                        key={c.id}
                        className="flex flex-col gap-2.5 rounded-[16px] border-2 border-line bg-surface p-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full border border-line"
                              style={{
                                backgroundColor: subjectTone
                                  ? subjectTone.bar
                                  : "var(--class)",
                              }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-[13px] leading-5 font-semibold text-deep-navy">
                                {c.name}
                              </p>
                              <p className="font-mono text-[11.5px] tabular text-muted">
                                {formatHhmm(c.start)} – {formatHhmm(c.end)}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDuplicate(c)}
                              title={`Duplicate "${c.name}" to another day or time`}
                              className="inline-flex h-10 items-center gap-1 rounded-[10px] border-2 border-secondary bg-primary-surface px-2.5 text-xs font-bold text-primary-ink transition-colors hover:brightness-[0.98]"
                            >
                              <Copy size={12} strokeWidth={2.2} aria-hidden />
                              Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => editClass(c)}
                              className="h-10 rounded-[10px] border-2 border-line bg-surface px-3 text-xs font-bold text-deep-navy hover:bg-background"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => removeClass(c.id)}
                              className="h-10 rounded-[10px] border-2 border-danger-border bg-surface px-3 text-xs font-bold text-danger transition-colors hover:bg-danger-bg"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-grid pt-2">
                          <span className="text-[11px] font-medium text-muted">
                            Subject color
                          </span>
                          <div
                            className="flex flex-wrap items-center justify-end gap-1.5"
                            role="radiogroup"
                            aria-label={`Subject color for ${c.name}`}
                          >
                            {COURSE_COLOR_KEYS.map((key) => {
                              const dot = COURSE_COLORS[key];
                              const selected = c.color === key;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  aria-label={`${dot.label} for ${c.name}`}
                                  title={dot.label}
                                  onClick={() =>
                                    setClassColor(c.name, selected ? null : key)
                                  }
                                  className={cn(
                                    "flex h-7 w-7 items-center justify-center rounded-full transition-[transform,box-shadow] active:scale-95",
                                    selected &&
                                      "ring-2 ring-deep-navy ring-offset-1 ring-offset-surface",
                                  )}
                                  style={{ backgroundColor: dot.bar }}
                                />
                              );
                            })}
                            <button
                              type="button"
                              aria-label={`Auto color for ${c.name}`}
                              title="Auto"
                              disabled={c.color === undefined}
                              onClick={() => setClassColor(c.name, null)}
                              className="flex h-7 min-w-7 items-center justify-center rounded-full border-2 border-dashed border-line px-1 font-mono text-[8.5px] font-bold text-muted disabled:opacity-40"
                            >
                              A
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Duplicate / Copy-paste single class panel (2.5: glides via
            .pd-collapse) */}
              <div className="pd-collapse" data-open={dupTarget !== null}>
                <div inert={dupTarget === null}>
                  {dupTarget ? (
                    <div className="mt-3 flex flex-col gap-3 rounded-[12px] border border-secondary bg-surface p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[13px] font-semibold text-deep-navy">
                          Copy &ldquo;{dupTarget.source.name}&rdquo;
                        </p>
                        <button
                          type="button"
                          onClick={() => setDupTarget(null)}
                          className="text-xs font-semibold text-muted hover:text-deep-navy"
                        >
                          Close
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1 rounded-[8px] border border-line bg-background p-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDupTarget({
                              ...dupTarget,
                              mode: "days",
                              error: null,
                            })
                          }
                          aria-pressed={dupTarget.mode === "days"}
                          className={`h-9 rounded-md text-xs font-semibold transition-colors ${
                            dupTarget.mode === "days"
                              ? "bg-primary text-white"
                              : "text-muted hover:text-deep-navy"
                          }`}
                        >
                          Other days (same time)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDupTarget({
                              ...dupTarget,
                              mode: "slot",
                              error: null,
                            })
                          }
                          aria-pressed={dupTarget.mode === "slot"}
                          className={`h-9 rounded-md text-xs font-semibold transition-colors ${
                            dupTarget.mode === "slot"
                              ? "bg-primary text-white"
                              : "text-muted hover:text-deep-navy"
                          }`}
                        >
                          Another day &amp; time
                        </button>
                      </div>

                      {dupTarget.mode === "days" ? (
                        <div className="flex flex-col gap-2">
                          <p className="text-xs text-muted">
                            Adds {formatHhmm(dupTarget.source.start)} –{" "}
                            {formatHhmm(dupTarget.source.end)} to selected days
                            without replacing existing classes.
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {DAY_NAMES.map((label, idx) => {
                              if (idx === dupTarget.source.day) return null;
                              const day = idx as Day;
                              const active = dupTarget.days.has(day);
                              return (
                                <button
                                  key={label}
                                  type="button"
                                  onClick={() => {
                                    const next = new Set(dupTarget.days);
                                    if (next.has(day)) next.delete(day);
                                    else next.add(day);
                                    setDupTarget({
                                      ...dupTarget,
                                      days: next,
                                      error: null,
                                    });
                                  }}
                                  aria-pressed={active}
                                  className={`h-10 min-w-[46px] rounded-[8px] px-3 text-xs font-semibold transition-colors ${
                                    active
                                      ? "bg-primary text-white"
                                      : "border border-line bg-background text-muted hover:text-deep-navy"
                                  }`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={applyDuplicate}
                            disabled={dupTarget.days.size === 0}
                            className="mt-1 h-11 btn-pandan text-[13px] leading-5 disabled:opacity-40"
                          >
                            Duplicate to {dupTarget.days.size} day
                            {dupTarget.days.size === 1 ? "" : "s"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2.5">
                          <div className="grid grid-cols-3 gap-2">
                            <div className="flex flex-col gap-1">
                              <label
                                htmlFor="dup-day"
                                className="text-[11px] font-semibold text-muted"
                              >
                                Day
                              </label>
                              <select
                                id="dup-day"
                                value={dupTarget.targetDay}
                                onChange={(e) =>
                                  setDupTarget({
                                    ...dupTarget,
                                    targetDay: Number(e.target.value) as Day,
                                    error: null,
                                  })
                                }
                                className="h-11 rounded-[8px] border border-line bg-surface px-2.5 text-[13px] leading-5 text-deep-navy"
                              >
                                {DAY_NAMES.map((label, idx) => (
                                  <option key={label} value={idx}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex flex-col gap-1">
                              <label
                                htmlFor="dup-start"
                                className="text-[11px] font-semibold text-muted"
                              >
                                Start
                              </label>
                              <input
                                id="dup-start"
                                type="time"
                                value={dupTarget.start}
                                onChange={(e) => {
                                  const dur = Math.max(
                                    30,
                                    durationMinutes(
                                      dupTarget.source.start,
                                      dupTarget.source.end,
                                    ),
                                  );
                                  setDupTarget({
                                    ...dupTarget,
                                    start: e.target.value,
                                    end: addMinutesToHhmm(e.target.value, dur),
                                    error: null,
                                  });
                                }}
                                className="h-11 rounded-[8px] border border-line bg-surface px-2.5 font-mono text-[13px] leading-5 tabular text-deep-navy"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label
                                htmlFor="dup-end"
                                className="text-[11px] font-semibold text-muted"
                              >
                                End
                              </label>
                              <input
                                id="dup-end"
                                type="time"
                                value={dupTarget.end}
                                onChange={(e) =>
                                  setDupTarget({
                                    ...dupTarget,
                                    end: e.target.value,
                                    error: null,
                                  })
                                }
                                className="h-11 rounded-[8px] border border-line bg-surface px-2.5 font-mono text-[13px] leading-5 tabular text-deep-navy"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={applyDuplicate}
                            className="h-11 btn-pandan text-[13px] leading-5"
                          >
                            Paste class on {DAY_NAMES[dupTarget.targetDay]}
                          </button>
                        </div>
                      )}

                      {dupTarget.error ? (
                        <p role="alert" className="text-xs text-danger">
                          {dupTarget.error}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Add / edit class form */}
              <div className="flex flex-col gap-2 rounded-[12px] border p-3">
                <p className="text-xs font-semibold text-foreground">
                  {form.id ? "Edit class" : "Add a class"}
                </p>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Class name, e.g. Data Structures"
                  maxLength={100}
                  className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={form.start}
                    onChange={(e) =>
                      setForm({ ...form, start: e.target.value })
                    }
                    aria-label="Start time"
                    className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
                  />
                  <span className="text-[13px] leading-5 text-muted">to</span>
                  <input
                    type="time"
                    value={form.end}
                    onChange={(e) => setForm({ ...form, end: e.target.value })}
                    aria-label="End time"
                    className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
                  />
                  <button
                    type="button"
                    onClick={submitClass}
                    className="ml-auto h-11 btn-pandan px-4 text-[13px] leading-5"
                  >
                    {form.id ? "Update" : "Add"}
                  </button>
                </div>
                {form.id ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="self-start text-xs text-muted underline"
                  >
                    Cancel editing
                  </button>
                ) : null}
                {formIssues.length > 0 ? (
                  <div key={`form-shake-${shakeKey}`} className="pd-shake">
                    {formIssues.map((issue) => (
                      <p
                        key={issue.message}
                        role="alert"
                        className="text-xs font-semibold text-danger-text"
                      >
                        {issue.message}
                      </p>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Copy to other days (2.5: glides via .pd-collapse; 2.2: in-place
            copied flash on the trigger) */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCopyOpen((v) => !v);
                    setCopyDays(new Set());
                  }}
                  disabled={dayClasses.length === 0}
                  aria-live="polite"
                  className="inline-flex h-11 items-center gap-1.5 self-start rounded-[8px] border border-line px-4 text-[13px] leading-5 font-medium transition-colors hover:bg-track disabled:opacity-40"
                >
                  {copiedFlash ? (
                    <span
                      key="copied"
                      className="pd-check-pop inline-flex items-center gap-1.5 text-primary"
                    >
                      <Check size={12} strokeWidth={2.5} aria-hidden />
                      Copied to the selected days
                    </span>
                  ) : (
                    <span key="copy">
                      Copy {DAY_NAMES[activeDay]} to other days…
                    </span>
                  )}
                </button>
                <div className="pd-collapse" data-open={copyOpen}>
                  <div inert={!copyOpen}>
                    <div className="flex flex-col gap-2 rounded-[12px] border p-3">
                      <p className="text-xs text-muted">
                        Replaces those days&apos; classes with copies of{" "}
                        {DAY_NAMES[activeDay]}. This replaces what was there.
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {DAY_NAMES.map((name, day) =>
                          day === activeDay ? null : (
                            <label
                              key={name}
                              className="flex h-11 items-center gap-2 rounded-[8px] border border-line px-3 text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={copyDays.has(day)}
                                onChange={() => toggleCopyDay(day)}
                              />
                              {name}
                            </label>
                          ),
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={doCopy}
                        disabled={copyDays.size === 0}
                        className="h-11 self-start btn-pandan px-4 text-[13px] leading-5 disabled:opacity-40"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Study hours + Days off / one-off blocks (2-col on lg+) */}
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
          {/* Study window and daily maximum */}
          <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4">
          <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em]">
            Study hours
          </h2>

          {/* 2.1: study rhythm presets — a one-tap bundle of the four habit
            settings below (highlighted when the current settings match). */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">
              Study rhythm
            </span>
            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-label="Study rhythm preset"
            >
              {STUDY_PRESET_KEYS.map((key) => {
                const preset = STUDY_PRESETS[key];
                const active = detectStudyPreset(data) === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setData(applyStudyPreset(data, key))}
                    className={`flex min-h-11 flex-col gap-0.5 rounded-[12px] border p-2.5 text-left transition-transform active:scale-[0.98] ${
                      active
                        ? "border-secondary bg-primary-surface"
                        : "border-line bg-surface hover:bg-background"
                    }`}
                  >
                    <span
                      className={`text-[12px] font-semibold ${
                        active ? "text-primary" : "text-deep-navy"
                      }`}
                    >
                      {preset.label}
                    </span>
                    <span className="text-[10px] leading-tight text-muted">
                      {preset.hint}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted">
              Presets set the window, daily max, preferred time and breaks
              below. Tweak anything afterwards — the highlight just turns off.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-muted" htmlFor="window-start">
              Study window
            </label>
            <input
              id="window-start"
              type="time"
              value={data.studyWindow.start}
              onChange={(e) =>
                update({
                  studyWindow: { ...data.studyWindow, start: e.target.value },
                })
              }
              className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            />
            <span className="text-[13px] leading-5 text-muted">to</span>
            <input
              type="time"
              value={data.studyWindow.end}
              onChange={(e) =>
                update({
                  studyWindow: { ...data.studyWindow, end: e.target.value },
                })
              }
              aria-label="Study window end"
              className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted" htmlFor="max-hours">
              Max hours per day
            </label>
            <input
              id="max-hours"
              type="number"
              min={1}
              max={12}
              step={1}
              value={data.maxHoursPerDay}
              onChange={(e) =>
                update({ maxHoursPerDay: Number(e.target.value) })
              }
              className="h-11 w-20 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            />
          </div>
          {/* F7: mandatory breaks between sessions */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted" htmlFor="break-minutes">
              Break between sessions
            </label>
            <select
              id="break-minutes"
              value={data.breakMinutes}
              onChange={(e) =>
                update({
                  breakMinutes: Number(
                    e.target.value,
                  ) as TimetableData["breakMinutes"],
                })
              }
              className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            >
              <option value={0}>No breaks</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
            </select>
          </div>
          {/* F7: preferred time of day */}
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">Preferred study time</span>
            <div className="flex gap-1">
              {(
                [
                  ["No preference", null],
                  ["Mornings", "morning"],
                  ["Afternoons", "afternoon"],
                  ["Evenings", "evening"],
                ] as const
              ).map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => update({ preferredTime: value })}
                  aria-pressed={data.preferredTime === value}
                  className={`h-11 flex-1 rounded-[8px] text-xs font-medium ${
                    data.preferredTime === value
                      ? "bg-primary transition-transform active:scale-[0.98] text-white"
                      : "border border-line text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted">
            Breaks are placed between sessions after you re-plan. Afternoons
            fills midday gaps first; evenings fills the latest free time first.
          </p>
        </div>

        {/* Days off & one-off busy blocks (F1) */}
        <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4">
          <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em]">
            Days off &amp; one-off blocks
          </h2>
          <p className="text-xs text-muted">
            Days off remove the whole day from planning. One-off blocks remove
            only that time (an event, a trip, an appointment).
          </p>

          {/* Days off */}
          <div className="flex items-center gap-2">
            <label htmlFor="day-off-date" className="text-xs text-muted">
              Days off
            </label>
            <input
              id="day-off-date"
              type="date"
              value={dayOffDate}
              onChange={(e) => {
                setDayOffDate(e.target.value);
                setDayOffError(null);
              }}
              className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            />
            <button
              type="button"
              onClick={addDayOffAction}
              className="h-11 rounded-[8px] border border-line px-4 text-[13px] leading-5 font-medium"
            >
              Add
            </button>
          </div>
          {dayOffError ? (
            <p
              key={`dayoff-shake-${shakeKey}`}
              role="alert"
              className="pd-shake text-xs font-semibold text-danger-text"
            >
              {dayOffError}
            </p>
          ) : null}
          {data.daysOff.length > 0 ? (
            <ul className="flex flex-col divide-y divide-line rounded-[16px] border-2 border-line">
              {data.daysOff.map((d) => (
                <li
                  key={d}
                  className="flex items-center justify-between gap-3 p-3"
                >
                  <p className="text-[13px] leading-5">{formatYMD(d)}</p>
                  <button
                    type="button"
                    onClick={() =>
                      update({ daysOff: data.daysOff.filter((x) => x !== d) })
                    }
                    className="h-10 shrink-0 rounded-[10px] border-2 border-danger-border bg-surface px-3 text-xs font-bold text-danger transition-colors hover:bg-danger-bg"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {/* One-off busy blocks list */}
          <h3 className="text-xs font-semibold text-foreground">
            One-off blocks
          </h3>
          {data.busy.length === 0 ? (
            <p className="text-[13px] leading-5 text-muted">
              No one-off blocks.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-line rounded-[16px] border-2 border-line">
              {sortBusy(data.busy).map((b) => (
                <li
                  key={b.id}
                  className="flex items-center justify-between gap-3 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] leading-5 font-medium">
                      {b.note.trim() === "" ? "Busy" : b.note}
                    </p>
                    <p className="text-xs text-muted">
                      {formatYMD(b.date)} ·{" "}
                      {b.start !== null && b.end !== null
                        ? `${formatHhmm(b.start)} – ${formatHhmm(b.end)}`
                        : "All day"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => editBusy(b)}
                      className="h-9 rounded-[8px] border border-line px-3 text-xs font-medium"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBusy(b.id)}
                      className="h-10 rounded-[10px] border-2 border-danger-border bg-surface px-3 text-xs font-bold text-danger transition-colors hover:bg-danger-bg"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* Add / edit busy block form */}
          <div className="flex flex-col gap-2 rounded-[12px] border p-3">
            <p className="text-xs font-semibold text-foreground">
              {busyForm.id ? "Edit block" : "Add a block"}
            </p>
            <input
              type="date"
              aria-label="Block date"
              value={busyForm.date}
              onChange={(e) =>
                setBusyForm({ ...busyForm, date: e.target.value })
              }
              className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            />
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={busyForm.start}
                onChange={(e) =>
                  setBusyForm({ ...busyForm, start: e.target.value })
                }
                aria-label="Start time (optional)"
                className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
              />
              <span className="text-[13px] leading-5 text-muted">to</span>
              <input
                type="time"
                value={busyForm.end}
                onChange={(e) =>
                  setBusyForm({ ...busyForm, end: e.target.value })
                }
                aria-label="End time (optional)"
                className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
              />
            </div>
            <p className="text-xs text-muted">
              Leave both times empty for an all-day block.
            </p>
            <input
              type="text"
              value={busyForm.note}
              onChange={(e) =>
                setBusyForm({ ...busyForm, note: e.target.value })
              }
              placeholder="Note, e.g. Family trip"
              maxLength={200}
              aria-label="Note (optional)"
              className="h-11 rounded-[8px] border border-line px-3 text-[13px] leading-5"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={submitBusy}
                className="h-11 btn-pandan px-4 text-[13px] leading-5"
              >
                {busyForm.id ? "Update" : "Add"}
              </button>
              {busyForm.id ? (
                <button
                  type="button"
                  onClick={resetBusyForm}
                  className="h-11 rounded-[8px] border border-line px-4 text-[13px] leading-5"
                >
                  Cancel editing
                </button>
              ) : null}
            </div>
            {busyFormIssues.length > 0 ? (
              <div key={`busy-shake-${shakeKey}`} className="pd-shake">
                {busyFormIssues.map((issue) => (
                  <p
                    key={issue.message}
                    role="alert"
                    className="text-xs font-semibold text-danger-text"
                  >
                    {issue.message}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        </div>

        {/* Save issues */}
        {issues.length > 0 ? (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
          >
            {issues.map((issue) => (
              <p key={issue.message}>{issue.message}</p>
            ))}
          </div>
        ) : null}
        {saveError ? (
          <p
            role="alert"
            className="rounded-[12px] border-2 border-danger-border bg-danger-bg p-3 text-[13px] leading-5 font-medium text-danger-text"
          >
            {saveError}
          </p>
        ) : null}

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {isNew && savedWithClasses ? (
              <Link
                href="/start"
                className="flex h-11 items-center justify-center btn-pandan px-5 text-[13px] leading-5 sm:min-w-[220px]"
              >
                Next: Paste your first brief →
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => save()}
              disabled={saving}
              className="h-11 btn-pandan px-6 text-[13px] leading-5 disabled:opacity-50 sm:min-w-[220px]"
            >
              {saveState === "saving"
                ? "Saving…"
                : saveState === "saved"
                  ? "Saved ✓"
                  : "Save timetable"}
            </button>
            <button
              type="button"
              onClick={() => save(skippedTimetable())}
              disabled={saving}
              className="h-11 btn-outline bg-surface px-5 text-[13px] leading-5 text-deep-navy disabled:opacity-50"
            >
              Skip for now
            </button>
          </div>
          <p className="text-xs text-muted">
            Skip uses default hours: 3 h on weekdays, 4 h on weekends.
          </p>
        </div>
      </div>
    </section>
  );
}
