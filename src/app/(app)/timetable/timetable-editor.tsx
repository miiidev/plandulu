"use client";

import { useState } from "react";
import { formatHhmm, formatYMD } from "@/lib/dates";
import type { Busy, Class, Day, TimetableData } from "@/lib/schedule/types";
import { createClient } from "@/lib/supabase/client";
import { saveTimetable } from "@/lib/storage/timetableRepo";
import TimetableGrid from "./timetable-grid";
import {
  addDayOff,
  busyIssues,
  classIssues,
  copyClassesToDays,
  DAY_NAMES,
  dayOffIssues,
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
  const [data, setData] = useState<TimetableData>(initial);
  const [activeDay, setActiveDay] = useState<Day>(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyDays, setCopyDays] = useState<Set<number>>(new Set());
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

  function removeClass(id: string) {
    update({ classes: data.classes.filter((c) => c.id !== id) });
    if (form.id === id) resetForm();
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
      return;
    }
    setBusyFormIssues([]);
    const start = busyForm.start === "" ? null : busyForm.start;
    const end = busyForm.end === "" ? null : busyForm.end;
    if (busyForm.id) {
      update({
        busy: data.busy.map((b) =>
          b.id === busyForm.id
            ? { ...b, date: busyForm.date, start, end, note: busyForm.note.trim() }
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

  function addDayOffAction() {
    const errors = dayOffIssues(dayOffDate, data.daysOff);
    if (errors.length > 0) {
      setDayOffError(errors[0].message);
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
  }

  async function save(next?: TimetableData) {
    const target = next ?? data;
    const errors = validateTimetable(target);
    if (errors.length > 0) {
      setIssues(errors);
      setSaveError(null);
      return;
    }
    setIssues([]);
    setSaveState("saving");
    setSaveError(null);
    try {
      const supabase = createClient();
      await saveTimetable(supabase, target);
      setData(target);
      setSaveState("saved");
      window.setTimeout(() => setSaveState("idle"), 2500);
    } catch {
      setSaveError("Could not save. Check your connection and try again.");
      setSaveState("idle");
    }
  }

  const saving = saveState === "saving";

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {isNew ? "Set your weekly timetable" : "Your weekly timetable"}
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Your study sessions are planned around these classes.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          Could not load your saved timetable. You can still edit and save.
        </p>
      ) : null}

      {data.skipped ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          You skipped the timetable — the app uses default hours (3 h on
          weekdays, 4 h on weekends). Add a class and save to switch to your
          real timetable.
        </p>
      ) : null}

      {/* Grid / List toggle (F8) */}
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => setSkin("grid")}
          aria-pressed={skin === "grid"}
          className={`h-11 flex-1 rounded-xl text-xs font-medium ${
            skin === "grid"
              ? "bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-white"
              : "border border-zinc-300 text-zinc-700"
          }`}
        >
          Grid
        </button>
        <button
          type="button"
          onClick={() => setSkin("list")}
          aria-pressed={skin === "list"}
          className={`h-11 flex-1 rounded-xl text-xs font-medium ${
            skin === "list"
              ? "bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-white"
              : "border border-zinc-300 text-zinc-700"
          }`}
        >
          List
        </button>
      </div>

      {skin === "grid" ? (
        <TimetableGrid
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
            className={`h-11 rounded-xl text-xs font-medium ${
              activeDay === day
                ? "bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-white"
                : "border border-zinc-300 text-zinc-700"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {/* Classes for the selected day */}
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">
          {DAY_NAMES[activeDay]} classes
        </h2>

        {dayClasses.length === 0 ? (
          <p className="text-sm text-zinc-500">No classes on this day.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-xl border border-zinc-200">
            {dayClasses.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-zinc-600">
                    {formatHhmm(c.start)} – {formatHhmm(c.end)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => editClass(c)}
                    className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => removeClass(c.id)}
                    className="h-9 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Add / edit class form */}
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3">
          <p className="text-xs font-semibold text-zinc-700">
            {form.id ? "Edit class" : "Add a class"}
          </p>
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Class name, e.g. Data Structures"
            maxLength={100}
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={form.start}
              onChange={(e) => setForm({ ...form, start: e.target.value })}
              aria-label="Start time"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
            />
            <span className="text-sm text-zinc-500">to</span>
            <input
              type="time"
              value={form.end}
              onChange={(e) => setForm({ ...form, end: e.target.value })}
              aria-label="End time"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
            />
            <button
              type="button"
              onClick={submitClass}
              className="ml-auto h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white"
            >
              {form.id ? "Update" : "Add"}
            </button>
          </div>
          {form.id ? (
            <button
              type="button"
              onClick={resetForm}
              className="self-start text-xs text-zinc-500 underline"
            >
              Cancel editing
            </button>
          ) : null}
          {formIssues.map((issue) => (
            <p key={issue.message} role="alert" className="text-xs text-red-600">
              {issue.message}
            </p>
          ))}
        </div>

        {/* Copy to other days */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setCopyOpen((v) => !v);
              setCopyDays(new Set());
            }}
            disabled={dayClasses.length === 0}
            className="h-11 self-start rounded-xl border border-zinc-300 px-4 text-sm font-medium disabled:opacity-40"
          >
            Copy {DAY_NAMES[activeDay]} to other days…
          </button>
          {copyOpen ? (
            <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3">
              <p className="text-xs text-zinc-600">
                Replaces those days&apos; classes with copies of{" "}
                {DAY_NAMES[activeDay]}. This replaces what was there.
              </p>
              <div className="flex flex-wrap gap-1">
                {DAY_NAMES.map((name, day) =>
                  day === activeDay ? null : (
                    <label
                      key={name}
                      className="flex h-11 items-center gap-2 rounded-xl border border-zinc-300 px-3 text-xs"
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
                className="h-11 self-start rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-40"
              >
                Copy
              </button>
            </div>
          ) : null}
        </div>
      </div>

        </>
      )}

      {/* Study window and daily maximum */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 shadow-sm p-3">
        <h2 className="text-sm font-semibold">Study hours</h2>
        <div className="flex items-center gap-2">
          <label className="text-xs text-zinc-600" htmlFor="window-start">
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
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <span className="text-sm text-zinc-500">to</span>
          <input
            type="time"
            value={data.studyWindow.end}
            onChange={(e) =>
              update({ studyWindow: { ...data.studyWindow, end: e.target.value } })
            }
            aria-label="Study window end"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-zinc-600" htmlFor="max-hours">
            Max hours per day
          </label>
          <input
            id="max-hours"
            type="number"
            min={1}
            max={12}
            step={1}
            value={data.maxHoursPerDay}
            onChange={(e) => update({ maxHoursPerDay: Number(e.target.value) })}
            className="h-11 w-20 rounded-xl border border-zinc-300 px-3 text-sm"
          />
        </div>
        {/* F7: mandatory breaks between sessions */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-zinc-600" htmlFor="break-minutes">
            Break between sessions
          </label>
          <select
            id="break-minutes"
            value={data.breakMinutes}
            onChange={(e) =>
              update({
                breakMinutes: Number(e.target.value) as TimetableData["breakMinutes"],
              })
            }
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          >
            <option value={0}>No breaks</option>
            <option value={10}>10 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
          </select>
        </div>
        {/* F7: preferred time of day */}
        <div className="flex flex-col gap-1">
          <span className="text-xs text-zinc-600">Preferred study time</span>
          <div className="flex gap-1">
            {(
              [
                ["No preference", null],
                ["Mornings", "morning"],
                ["Evenings", "evening"],
              ] as const
            ).map(([label, value]) => (
              <button
                key={label}
                type="button"
                onClick={() => update({ preferredTime: value })}
                aria-pressed={data.preferredTime === value}
                className={`h-11 flex-1 rounded-xl text-xs font-medium ${
                  data.preferredTime === value
                    ? "bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-white"
                    : "border border-zinc-300 text-zinc-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          Breaks are placed between sessions after you re-plan. Evenings puts
          sessions in the later free time first.
        </p>
      </div>

      {/* Days off & one-off busy blocks (F1) */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 shadow-sm p-3">
        <h2 className="text-sm font-semibold">Days off &amp; one-off blocks</h2>
        <p className="text-xs text-zinc-600">
          Days off remove the whole day from planning. One-off blocks remove
          only that time (an event, a trip, an appointment).
        </p>

        {/* Days off */}
        <div className="flex items-center gap-2">
          <label htmlFor="day-off-date" className="text-xs text-zinc-600">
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
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <button
            type="button"
            onClick={addDayOffAction}
            className="h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium"
          >
            Add
          </button>
        </div>
        {dayOffError ? (
          <p role="alert" className="text-xs text-red-600">
            {dayOffError}
          </p>
        ) : null}
        {data.daysOff.length > 0 ? (
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-xl border border-zinc-200">
            {data.daysOff.map((d) => (
              <li
                key={d}
                className="flex items-center justify-between gap-3 p-3"
              >
                <p className="text-sm">{formatYMD(d)}</p>
                <button
                  type="button"
                  onClick={() =>
                    update({ daysOff: data.daysOff.filter((x) => x !== d) })
                  }
                  className="h-9 shrink-0 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {/* One-off busy blocks list */}
        <h3 className="text-xs font-semibold text-zinc-700">One-off blocks</h3>
        {data.busy.length === 0 ? (
          <p className="text-sm text-zinc-500">No one-off blocks.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-xl border border-zinc-200">
            {sortBusy(data.busy).map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {b.note.trim() === "" ? "Busy" : b.note}
                  </p>
                  <p className="text-xs text-zinc-600">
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
                    className="h-9 rounded-xl border border-zinc-300 px-3 text-xs font-medium"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBusy(b.id)}
                    className="h-9 rounded-xl border border-red-200 px-3 text-xs font-medium text-red-700"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Add / edit busy block form */}
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-3">
          <p className="text-xs font-semibold text-zinc-700">
            {busyForm.id ? "Edit block" : "Add a block"}
          </p>
          <input
            type="date"
            aria-label="Block date"
            value={busyForm.date}
            onChange={(e) => setBusyForm({ ...busyForm, date: e.target.value })}
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={busyForm.start}
              onChange={(e) => setBusyForm({ ...busyForm, start: e.target.value })}
              aria-label="Start time (optional)"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
            />
            <span className="text-sm text-zinc-500">to</span>
            <input
              type="time"
              value={busyForm.end}
              onChange={(e) => setBusyForm({ ...busyForm, end: e.target.value })}
              aria-label="End time (optional)"
              className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
            />
          </div>
          <p className="text-xs text-zinc-500">
            Leave both times empty for an all-day block.
          </p>
          <input
            type="text"
            value={busyForm.note}
            onChange={(e) => setBusyForm({ ...busyForm, note: e.target.value })}
            placeholder="Note, e.g. Family trip"
            maxLength={200}
            aria-label="Note (optional)"
            className="h-11 rounded-xl border border-zinc-300 px-3 text-sm"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={submitBusy}
              className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white"
            >
              {busyForm.id ? "Update" : "Add"}
            </button>
            {busyForm.id ? (
              <button
                type="button"
                onClick={resetBusyForm}
                className="h-11 rounded-xl border border-zinc-300 px-4 text-sm"
              >
                Cancel editing
              </button>
            ) : null}
          </div>
          {busyFormIssues.map((issue) => (
            <p key={issue.message} role="alert" className="text-xs text-red-600">
              {issue.message}
            </p>
          ))}
        </div>
      </div>

      {/* Save issues */}
      {issues.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-xl bg-red-50 p-3 text-sm text-red-700"
        >
          {issues.map((issue) => (
            <p key={issue.message}>{issue.message}</p>
          ))}
        </div>
      ) : null}
      {saveError ? (
        <p role="alert" className="text-sm text-red-600">
          {saveError}
        </p>
      ) : null}

      {/* Actions */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => save()}
          disabled={saving}
          className="h-12 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-sm font-semibold text-white disabled:opacity-50"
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
          className="h-12 rounded-xl border border-zinc-300 text-sm font-medium text-zinc-700 disabled:opacity-50"
        >
          Skip for now
        </button>
        <p className="text-xs text-zinc-500">
          Skip uses default hours: 3 h on weekdays, 4 h on weekends.
        </p>
      </div>
    </section>
  );
}
