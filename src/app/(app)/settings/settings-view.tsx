"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  daysSinceLastBackup,
  downloadBackup,
  parseBackup,
  summarizeBackup,
  type BackupFile,
} from "@/lib/storage/backup";
import { loadAllPlans } from "@/lib/storage/planRepo";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import {
  applyAnimations,
  DEFAULT_USER_PREFS,
  loadUserPrefs,
  updateUserPrefs,
  type UserPrefs,
} from "@/lib/userPrefs";
import { QuickGuideTrigger } from "../quick-guide-sheet";
import SegmentedControl from "../segmented-control";
import {
  disableReminders,
  enableReminders,
  remindersState,
  type ReminderState,
} from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";

const MAX_PLANS = 20;

function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date());
}

type Notice = { kind: "ok" | "error"; text: string } | null;

export default function SettingsView({
  isAnonymous: initialAnonymous,
  userEmail = null,
  timetableSummary = "8:00 am – 10:00 pm",
}: {
  isAnonymous: boolean;
  userEmail?: string | null;
  timetableSummary?: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [backupDays, setBackupDays] = useState<number | null | undefined>(
    undefined,
  );
  const [importSummary, setImportSummary] = useState<{
    text: string;
    backup: BackupFile;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // F6: anonymous trial user (server-provided — no client round trip).
  const [isAnonymous] = useState(initialAnonymous);
  const [linking, setLinking] = useState(false);
  // F9: reminders. "unknown" until checked after mount.
  const [reminderState, setReminderState] = useState<ReminderState>("unknown");
  const [reminderBusy, setReminderBusy] = useState(false);
  // 2.3: local device preferences (defaults, density, animations).
  const [prefs, setPrefs] = useState<UserPrefs>(DEFAULT_USER_PREFS);

  // Read the "last backup" date, the push reminder state, and the local
  // preferences (client-only concerns; the account kind came from the
  // server page).
  useEffect(() => {
    Promise.resolve().then(() => setBackupDays(daysSinceLastBackup()));
    Promise.resolve().then(async () => {
      setReminderState(await remindersState());
    });
    Promise.resolve().then(() => setPrefs(loadUserPrefs()));
  }, []);

  /**
   * 2.3: apply + persist a preference patch. The animations toggle flips
   * <html data-animations> so big motion disappears/appears immediately.
   */
  function changePrefs(patch: Partial<UserPrefs>) {
    const next = updateUserPrefs(patch);
    setPrefs(next);
    if (patch.animations !== undefined) {
      applyAnimations(patch.animations);
    }
  }

  // F9: turn session reminders on/off.
  async function handleEnableReminders() {
    setReminderBusy(true);
    setNotice(null);
    try {
      const result = await enableReminders();
      setReminderState(result.state);
      setNotice({
        kind: result.state === "on" ? "ok" : "error",
        text: result.message,
      });
    } finally {
      setReminderBusy(false);
    }
  }

  async function handleDisableReminders() {
    setReminderBusy(true);
    setNotice(null);
    try {
      const result = await disableReminders();
      setReminderState(result.state);
      setNotice({ kind: "ok", text: result.message });
    } finally {
      setReminderBusy(false);
    }
  }

  // F6: keep the trial's data by linking a Google identity — the user id is
  // preserved, so all plans/timetable rows survive (RLS keys off user_id).
  async function handleLinkGoogle() {
    setLinking(true);
    setNotice(null);
    const supabase = createClient();
    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setNotice({
        kind: "error",
        text: "Could not start Google linking. Please try again.",
      });
      setLinking(false);
    }
    // On success the browser goes to Google and returns via /auth/callback.
  }

  async function handleExport() {
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const [timetable, plans] = await Promise.all([
        loadTimetable(supabase),
        loadAllPlans(supabase),
      ]);
      downloadBackup(timetable, plans, todayInMalaysia());
      setBackupDays(0);
      setNotice({ kind: "ok", text: "Backup downloaded." });
    } catch {
      setNotice({
        kind: "error",
        text: "Could not build the backup. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file: File) {
    setNotice(null);
    setImportSummary(null);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setNotice({ kind: "error", text: "Could not read that file." });
      return;
    }
    const backup = parseBackup(text);
    if (!backup) {
      setNotice({ kind: "error", text: "That file is not a valid backup." });
      return;
    }
    if (backup.plans.length > MAX_PLANS) {
      setNotice({
        kind: "error",
        text: `That backup has ${backup.plans.length} plans; the maximum is ${MAX_PLANS}.`,
      });
      return;
    }
    const ids = new Set(backup.plans.map((p) => p.id));
    if (ids.size !== backup.plans.length) {
      setNotice({
        kind: "error",
        text: "That backup contains duplicate plans.",
      });
      return;
    }
    setImportSummary({ text: summarizeBackup(backup), backup });
  }

  async function confirmImport() {
    if (!importSummary) return;
    setImporting(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }

      // Replace the current data: plans first, then the timetable.
      const deletePlans = await supabase
        .from("plans")
        .delete()
        .eq("user_id", user.id);
      if (deletePlans.error) throw new Error("plans delete");

      if (importSummary.backup.plans.length > 0) {
        const insert = await supabase.from("plans").insert(
          importSummary.backup.plans.map((p) => ({
            id: p.id,
            title: p.title,
            data: p.data,
          })),
        );
        if (insert.error) throw new Error("plans insert");
      }

      if (importSummary.backup.timetable) {
        const upsert = await supabase.from("timetables").upsert({
          user_id: user.id,
          data: importSummary.backup.timetable,
        });
        if (upsert.error) throw new Error("timetable upsert");
      } else {
        const deleteTimetable = await supabase
          .from("timetables")
          .delete()
          .eq("user_id", user.id);
        if (deleteTimetable.error) throw new Error("timetable delete");
      }

      setImportSummary(null);
      if (fileRef.current) fileRef.current.value = "";
      setNotice({
        kind: "ok",
        text: "Backup imported — your data was replaced.",
      });
      router.push("/plan");
    } catch {
      setNotice({
        kind: "error",
        text: "The import failed partway. Nothing else was changed — try again.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      // "Delete my data" removes plans and timetables ONLY. ai_usage rows
      // are kept (no delete policy exists), so usage counters are kept.
      const deletePlans = await supabase
        .from("plans")
        .delete()
        .eq("user_id", user.id);
      const deleteTimetable = await supabase
        .from("timetables")
        .delete()
        .eq("user_id", user.id);
      if (deletePlans.error || deleteTimetable.error) {
        throw new Error("delete failed");
      }
      setConfirmDelete(false);
      setNotice({ kind: "ok", text: "Your plans and timetable were deleted." });
    } catch {
      setNotice({
        kind: "error",
        text: "Could not delete your data. Try again.",
      });
    } finally {
      setDeleting(false);
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const backupText =
    backupDays === undefined
      ? "Last backup: …"
      : backupDays === null
        ? "Last backup: never"
        : backupDays === 0
          ? "Last backup: today"
          : `Last backup: ${backupDays} day${backupDays === 1 ? "" : "s"} ago`;

  return (
    <section className="flex flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 pb-4 pt-5 md:px-6 lg:max-w-none">
          <div className="min-w-0">
            <h1 className="text-[20px] leading-[24px] font-bold tracking-[-0.02em] text-deep-navy">
              Settings
            </h1>
            <p className="mt-0.5 truncate font-mono text-[11.5px] tabular text-muted">
              {isAnonymous
                ? "Trial account — link Google to sync"
                : (userEmail ?? "Signed in with Google")}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="h-10 min-w-[84px] shrink-0 btn-outline bg-surface px-3 text-[12px] text-deep-navy"
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-5 md:px-6 lg:max-w-none">
        {notice ? (
          <p
            role="alert"
            className={`rounded-[12px] border-2 p-3 text-[13px] leading-5 font-medium ${
              notice.kind === "ok"
                ? "border-secondary bg-primary-surface text-primary-ink"
                : "border-danger-border bg-danger-bg text-danger-text"
            }`}
          >
            {notice.text}
          </p>
        ) : null}

        {/* Trial: link Google (F6) — always full-width above the 2 columns so
            it never splits a grid row or leaves an empty slot beside cards. */}
        {isAnonymous ? (
          <div className="flex flex-col gap-3 rounded-[16px] border-2 border-secondary bg-primary-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] leading-[20px] font-bold tracking-[-0.015em] text-deep-navy">
                You&apos;re on a trial
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-primary-ink/85">
                Your plans and timetable are saved on this device&apos;s trial
                account. Link Google to sync across devices — everything you
                made stays intact.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLinkGoogle}
              disabled={linking}
              className="h-11 shrink-0 btn-pandan px-5 text-[13px] leading-5 disabled:opacity-50"
            >
              {linking ? "Redirecting to Google…" : "Link Google account"}
            </button>
          </div>
        ) : null}

        {/* Two independent vertical stacks on desktop (eliminates awkward
            CSS-grid row gaps when cards have different heights) and a clean
            single-column stack on mobile. */}
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
          {/* LEFT COLUMN: Timetable quick link + Preferences */}
          <div className="flex min-w-0 flex-col gap-5">
            <Link
              href="/timetable"
              className="flex items-center justify-between gap-3 rounded-[16px] border-2 border-line bg-surface p-4 transition-colors hover:border-secondary"
            >
              <div className="min-w-0">
                <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                  Timetable &amp; study hours
                </h2>
                <p className="mt-0.5 truncate font-mono text-[11.5px] tabular text-muted">
                  {timetableSummary}
                </p>
              </div>
              <span
                className="shrink-0 text-base font-semibold text-muted"
                aria-hidden="true"
              >
                ›
              </span>
            </Link>

            {/* Preferences (2.3): defaults, density, animations — device-local. */}
            <div className="flex flex-col gap-4 rounded-[16px] border-2 border-line bg-surface p-4">
              <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                Preferences
              </h2>
              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] font-medium text-foreground">
                    Default finish-early buffer
                  </span>
                  <SegmentedControl
                    ariaLabel="Default finish-early buffer"
                    options={[
                      { value: "0", label: "Off" },
                      { value: "1", label: "1d" },
                      { value: "2", label: "2d" },
                      { value: "3", label: "3d" },
                    ]}
                    value={String(prefs.defaultBufferDays)}
                    onChange={(v) =>
                      changePrefs({
                        defaultBufferDays: Number(v) as 0 | 1 | 2 | 3,
                      })
                    }
                  />
                  <p className="text-[11px] text-muted">
                    New plans aim to finish this many days before the due date.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] font-medium text-foreground">
                    Default focus timer
                  </span>
                  <SegmentedControl
                    ariaLabel="Default focus timer"
                    options={[
                      { value: "50/10", label: "50/10" },
                      { value: "25/5", label: "25/5" },
                    ]}
                    value={prefs.defaultFocusPreset}
                    onChange={(defaultFocusPreset) =>
                      changePrefs({ defaultFocusPreset })
                    }
                  />
                  <p className="text-[11px] text-muted">
                    Work/break minutes used when you start a focus session.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] font-medium text-foreground">
                    Week grid density
                  </span>
                  <SegmentedControl
                    ariaLabel="Week grid density"
                    options={[
                      { value: "compact", label: "Compact" },
                      { value: "spacious", label: "Spacious" },
                    ]}
                    value={prefs.weekDensity}
                    onChange={(weekDensity) => changePrefs({ weekDensity })}
                  />
                  <p className="text-[11px] text-muted">
                    Compact shows more hours on screen; spacious gives blocks
                    more room.
                  </p>
                </div>

                {/* Animations toggle (device-local; helps mobile feel snappier
                    and battery-friendlier when off). */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      id="animations-label"
                      className="text-[12.5px] font-medium text-foreground"
                    >
                      Animations
                    </span>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted">
                      Progress fills, pops and slides. Turn off for a calmer,
                      faster app — great on older phones.
                    </p>
                  </div>
                  <SwitchPrimitive.Root
                    checked={prefs.animations}
                    onCheckedChange={(checked) =>
                      changePrefs({ animations: checked })
                    }
                    disabled={false}
                    aria-labelledby="animations-label"
                    className="relative flex h-[26px] w-[44px] shrink-0 items-center rounded-full border border-line bg-track transition-colors data-[state=checked]:bg-primary"
                  >
                    <SwitchPrimitive.Thumb className="block h-[22px] w-[22px] translate-x-0.5 rounded-full bg-white shadow-none transition-transform data-[state=checked]:translate-x-[18px]" />
                  </SwitchPrimitive.Root>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Reminders + Backup & restore + Danger zone */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* Reminders (F9) */}
            <div className="flex flex-col gap-2 rounded-[16px] border-2 border-line bg-surface p-4">
              <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                Session reminders
              </h2>
              <p className="text-xs text-muted">
                Get a push notification when a study session is about to start —
                even when the app is closed. On iPhone this needs the app
                installed on the home screen.
              </p>
              {reminderState === "unknown" ? (
                <p className="text-xs text-muted">Checking…</p>
              ) : reminderState === "unsupported" ? (
                <p className="text-xs text-muted">
                  This browser can&apos;t show push notifications (iPhone:
                  install the app on the home screen first).
                </p>
              ) : reminderState === "denied" ? (
                <p className="text-xs text-muted">
                  Notifications are blocked for this site — enable them in your
                  browser settings.
                </p>
              ) : (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span
                    id="reminders-label"
                    className="text-[13px] font-medium text-foreground"
                  >
                    {reminderState === "on"
                      ? "Reminders are on"
                      : "Reminders are off"}
                  </span>
                  {/* Accessible toggle (44x26 pill, primary on) per DESIGN.md. */}
                  <SwitchPrimitive.Root
                    checked={reminderState === "on"}
                    onCheckedChange={(checked) => {
                      if (checked) void handleEnableReminders();
                      else void handleDisableReminders();
                    }}
                    disabled={reminderBusy}
                    aria-labelledby="reminders-label"
                    className="relative flex h-[26px] w-[44px] shrink-0 items-center rounded-full border border-line bg-track transition-colors data-[state=checked]:bg-primary"
                  >
                    <SwitchPrimitive.Thumb className="block h-[22px] w-[22px] translate-x-0.5 rounded-full bg-white shadow-none transition-transform data-[state=checked]:translate-x-[18px]" />
                  </SwitchPrimitive.Root>
                </div>
              )}
            </div>

            {/* Backup & restore */}
            <div className="flex flex-col gap-3 rounded-[16px] border-2 border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-deep-navy">
                  Backup &amp; restore
                </h2>
                <span className="font-mono text-[11px] tabular text-muted">
                  {backupText}
                </span>
              </div>
              {typeof backupDays === "number" && backupDays >= 7 ? (
                <p className="text-xs text-urgent">
                  It&apos;s been a while — export a fresh backup now.
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={busy}
                  className="h-11 btn-outline bg-background px-3 text-[13px] text-deep-navy disabled:opacity-50"
                >
                  {busy ? "Exporting…" : "Export JSON"}
                </button>
                <label
                  htmlFor="import-file"
                  className="flex h-11 cursor-pointer items-center justify-center btn-outline bg-surface px-3 text-[13px] text-deep-navy"
                >
                  Import backup
                </label>
              </div>
              <input
                id="import-file"
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
                className="sr-only"
              />
              {importSummary ? (
                <div className="flex flex-col gap-2 rounded-[16px] border-2 border-line bg-background p-3 text-[13px] leading-5">
                  <p className="font-medium text-deep-navy">
                    {importSummary.text}
                  </p>
                  <p className="text-xs text-muted">
                    Importing replaces your current plans and timetable.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={confirmImport}
                      disabled={importing}
                      className="h-11 flex-1 btn-pandan px-4 text-[13px] leading-5 disabled:opacity-50"
                    >
                      {importing ? "Importing…" : "Replace my data"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImportSummary(null);
                        if (fileRef.current) fileRef.current.value = "";
                      }}
                      className="h-11 rounded-[8px] border border-line bg-surface px-4 text-[13px] leading-5 font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Danger zone — unmistakably red: tinted card + red frame, red
                heading, chunky red button. */}
            <div className="flex flex-col gap-2 rounded-[16px] border-2 border-danger/40 bg-danger/5 p-4">
              <h2 className="text-[15px] leading-[20px] font-semibold tracking-[-0.015em] text-danger">
                Delete my data
              </h2>
              <p className="text-xs text-muted">
                Permanently deletes your plans and timetable. Usage counters are
                kept.
              </p>
              {confirmDelete ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[13px] leading-5 font-medium text-danger">
                    Are you sure? This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={deleting}
                      className="h-11 flex-1 btn-danger px-4 text-[13px] leading-5"
                    >
                      {deleting ? "Deleting…" : "Yes, delete everything"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-11 btn-outline px-4 text-[13px] leading-5"
                    >
                      Keep my data
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-11 btn-danger px-4 text-[13px] leading-5"
                >
                  Delete my data
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Full-width quick guide row */}
        <QuickGuideTrigger label="How PlanDulu works" />

        {/* Mobile bottom Sign out (desktop already has Sign out in header) */}
        <button
          type="button"
          onClick={handleSignOut}
          className="btn-outline h-11 px-4 text-[13px] leading-5 lg:hidden"
        >
          Sign out
        </button>
      </div>
    </section>
  );
}
