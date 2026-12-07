"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadTimetable } from "@/lib/storage/timetableRepo";
import GhostWeek from "./ghost-week";

// Login screen (Figma R1 Mobile + D3 Desktop 50/50 split).
// Mobile: drenched deep-navy top with GhostWeek + crisp white bottom sheet.
// Desktop (lg+): full-bleed 50/50 split — deep-navy editorial pitch + framed
// GhostWeek on the left, full-bleed white auth panel on the right.
// All auth logic preserved: Google OAuth + F6 anonymous try-first + ?error=signin.
export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loadingKind, setLoadingKind] = useState<"google" | "anonymous" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const signInFailed = searchParams.get("error") === "signin";
  const message =
    error ?? (signInFailed ? "Sign-in failed. Please try again." : null);

  const loading = loadingKind !== null;

  // If a session already exists, skip the login screen.
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) router.replace("/");
    });
  }, [router]);

  async function handleGoogle() {
    setLoadingKind("google");
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setError("Could not start sign-in. Please try again.");
      setLoadingKind(null);
    }
  }

  // F6: anonymous "try-first" sign-in. Real auth.uid, RLS-isolated data.
  async function handleAnonymous() {
    setLoadingKind("anonymous");
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInAnonymously();
    if (error) {
      setError("Could not start the trial. Please try again.");
      setLoadingKind(null);
      return;
    }
    try {
      const hasTimetable = (await loadTimetable(supabase)) !== null;
      router.replace(hasTimetable ? "/" : "/timetable");
    } catch {
      router.replace("/timetable");
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-navy lg:grid lg:grid-cols-2">
      {/* Left / top: deep-navy showcase */}
      <div className="pd-login-stage flex flex-col justify-center px-5 pb-7 pt-8 sm:px-8 lg:px-14 xl:px-20">
        <div className="mx-auto w-full max-w-[440px] lg:max-w-[500px]">
          {/* Desktop D3 editorial pitch */}
          <div className="mb-7 hidden lg:block">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--label-on-primary)]">
              PlanDulu · Assignment Scheduler
            </p>
            <h1 className="mt-3 text-[38px] font-bold leading-[1.12] tracking-tight text-white xl:text-[42px]">
              One brief in.
              <br />
              Your week, planned.
            </h1>
            <p className="mt-3.5 text-[15px] leading-relaxed text-white/75">
              Paste your lecturer&apos;s brief. AI extracts the deliverables and
              hours; deterministic code fits them backward from each due date
              around your real classes.
            </p>
          </div>

          <GhostWeek compact />
        </div>
      </div>

      {/* Right / bottom: crisp white action sheet (mobile) / full-bleed panel (desktop D3) */}
      <div className="pd-login-sheet flex flex-1 flex-col justify-center rounded-t-[16px] bg-surface px-6 pb-8 pt-7 lg:min-h-dvh lg:w-full lg:rounded-none lg:px-12">
        <div className="mx-auto flex w-full max-w-[352px] flex-col">
          <div className="pd-login-item-1 flex flex-col items-center text-center">
            <Image
              src="/plandulu-logo.svg"
              alt="PlanDulu logo"
              width={48}
              height={48}
              unoptimized
            />
            <h2 className="mt-4 text-[22px] font-bold tracking-tight text-deep-navy lg:hidden">
              PlanDulu
            </h2>
            <h2 className="mt-4 hidden text-[22px] font-bold tracking-tight text-deep-navy lg:block">
              Sign in to PlanDulu
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-muted lg:hidden">
              Paste your assignment brief. We fit the work into your real free
              time.
            </p>
            <p className="mt-1.5 hidden text-[14px] leading-relaxed text-muted lg:block">
              Sync your timetable and plans across your phone, tablet, and
              laptop.
            </p>
          </div>

          {message ? (
            <p
              role="alert"
              className="mt-5 rounded-[12px] border-2 border-danger-border bg-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-danger-text"
            >
              {message}
            </p>
          ) : null}

          <div className="pd-login-item-2 mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2.5 btn-pandan px-4 text-[14.5px] disabled:opacity-50"
            >
              {loadingKind === "google"
                ? "Redirecting to Google…"
                : "Continue with Google"}
            </button>

            <button
              type="button"
              onClick={handleAnonymous}
              disabled={loading}
              className="flex h-12 w-full items-center justify-center btn-outline bg-surface px-4 text-[14.5px] text-deep-navy disabled:opacity-50"
            >
              {loadingKind === "anonymous"
                ? "Starting trial…"
                : "Try without an account"}
            </button>
          </div>

          <div className="pd-login-item-3 mt-6 space-y-2 text-center">
            <p className="text-[12px] font-medium text-muted">
              We read your brief. We never store it or write your work.
            </p>
            <p className="text-[11px] leading-relaxed text-muted">
              Trial accounts keep your plans and timetable when you later link
              Google in Settings.
            </p>
            <p className="pt-1 font-mono text-[10.5px] tabular text-faint">
              Malaysian university students · MYT (UTC+8)
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
