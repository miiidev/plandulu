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
import {
  disableReminders,
  enableReminders,
  remindersState,
  type ReminderState,
} from "@/lib/push/client";
import { createClient } from "@/lib/supabase/client";

const MAX_PLANS = 20;

function todayInMalaysia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(
    new Date(),
  );
}

type Notice = { kind: "ok" | "error"; text: string } | null;

export default function SettingsView() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [backupDays, setBackupDays] = useState<number | null | undefined>(undefined);
  const [importSummary, setImportSummary] = useState<{ text: string; backup: BackupFile } | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // undefined = still checking; true = anonymous trial user (F6).
  const [isAnonymous, setIsAnonymous] = useState<boolean | undefined>(undefined);
  const [linking, setLinking] = useState(false);
  // F9: reminders. "unknown" until checked after mount.
  const [reminderState, setReminderState] = useState<ReminderState>("unknown");
  const [reminderBusy, setReminderBusy] = useState(false);

  // Read the "last backup" date and the account kind (async to keep React's
  // render rules happy).
  useEffect(() => {
    Promise.resolve().then(() => setBackupDays(daysSinceLastBackup()));
    Promise.resolve().then(async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setIsAnonymous(user?.is_anonymous ?? false);
    });
    Promise.resolve().then(async () => {
      setReminderState(await remindersState());
    });
  }, []);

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
      setNotice({ kind: "error", text: "Could not build the backup. Try again." });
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
      setNotice({ kind: "error", text: "That backup contains duplicate plans." });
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
      const { data: { user } } = await supabase.auth.getUser();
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
      setNotice({ kind: "ok", text: "Backup imported — your data was replaced." });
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
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      // "Delete my data" removes plans and timetables ONLY. ai_usage rows
      // are kept (no delete policy exists), so usage counters are kept.
      const deletePlans = await supabase.from("plans").delete().eq("user_id", user.id);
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
      setNotice({ kind: "error", text: "Could not delete your data. Try again." });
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
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      {notice ? (
        <p
          role="alert"
          className={`rounded-xl p-3 text-sm ${
            notice.kind === "ok"
              ? "bg-teal-50 text-teal-800"
              : "bg-red-50 text-red-700"
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      {/* Trial: link Google (F6) */}
      {isAnonymous ? (
        <div className="flex flex-col gap-2 rounded-xl border border-teal-200 bg-teal-50 p-4">
          <h2 className="text-sm font-semibold">You&apos;re on a trial</h2>
          <p className="text-xs text-zinc-600">
            This trial has its own account, so your plans and timetable are
            safe right now. Link your Google account to sign in from any
            device — everything you&apos;ve made stays, because the account
            (and its data) is the same one afterwards.
          </p>
          <button
            type="button"
            onClick={handleLinkGoogle}
            disabled={linking}
            className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {linking ? "Redirecting to Google…" : "Link your Google account"}
          </button>
        </div>
      ) : null}

      {/* Reminders (F9) */}
      <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-4">
        <h2 className="text-sm font-semibold">Session reminders</h2>
        <p className="text-xs text-zinc-600">
          Get a push notification when a study session is about to start —
          even when the app is closed. On iPhone this needs the app
          installed on the home screen.
        </p>
        {reminderState === "unknown" ? (
          <p className="text-xs text-zinc-500">Checking…</p>
        ) : reminderState === "unsupported" ? (
          <p className="text-xs text-zinc-500">
            This browser can&apos;t show push notifications (iPhone: install
            the app on the home screen first).
          </p>
        ) : reminderState === "denied" ? (
          <p className="text-xs text-zinc-500">
            Notifications are blocked for this site — enable them in your
            browser settings.
          </p>
        ) : (
          <button
            type="button"
            onClick={reminderState === "on" ? handleDisableReminders : handleEnableReminders}
            disabled={reminderBusy}
            className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {reminderBusy
              ? "Working…"
              : reminderState === "on"
                ? "Turn off reminders"
                : "Turn on session reminders"}
          </button>
        )}
      </div>

      {/* Backup */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 shadow-sm p-4">
        <h2 className="text-sm font-semibold">Backup</h2>
        <p className="text-xs text-zinc-500">
          {backupText}
          {typeof backupDays === "number" && backupDays >= 7
            ? " — it's been a while, export a new one now."
            : ""}
        </p>
        <button
          type="button"
          onClick={handleExport}
          disabled={busy}
          className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Exporting…" : "Export backup"}
        </button>

        <div className="flex flex-col gap-2 border-t border-zinc-200 pt-3">
          <label htmlFor="import-file" className="text-sm font-medium">
            Import backup
          </label>
          <input
            id="import-file"
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
            className="text-sm"
          />
          {importSummary ? (
            <div className="flex flex-col gap-2 rounded-xl bg-zinc-50 p-3 text-sm">
              <p className="font-medium">{importSummary.text}</p>
              <p className="text-xs text-zinc-600">
                Importing replaces your current plans and timetable.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={confirmImport}
                  disabled={importing}
                  className="h-11 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {importing ? "Importing…" : "Replace my data"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportSummary(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                  className="h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Timetable */}
      <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 shadow-sm p-4">
        <h2 className="text-sm font-semibold">Timetable</h2>
        <Link
          href="/timetable"
          className="flex h-11 items-center justify-center rounded-xl border border-zinc-300 text-sm font-medium"
        >
          Edit timetable
        </Link>
      </div>

      {/* Danger zone */}
      <div className="flex flex-col gap-2 rounded-xl border border-red-200 p-4">
        <h2 className="text-sm font-semibold text-red-700">Delete my data</h2>
        <p className="text-xs text-zinc-600">
          Permanently deletes your plans and timetable. Usage counters are kept.
        </p>
        {confirmDelete ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-red-700">
              Are you sure? This cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Yes, delete everything"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium"
              >
                Keep my data
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="h-11 rounded-xl border border-red-300 px-4 text-sm font-medium text-red-700"
          >
            Delete my data
          </button>
        )}
      </div>

      {/* Sign out */}
      <button
        type="button"
        onClick={handleSignOut}
        className="h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium"
      >
        Sign out
      </button>
    </section>
  );
}
