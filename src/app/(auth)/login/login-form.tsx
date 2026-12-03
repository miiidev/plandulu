"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadTimetable } from "@/lib/storage/timetableRepo";

// Login form. Rendered inside a Suspense boundary by page.tsx because it
// reads search params (the ?error=signin flag from the OAuth callback).
export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loadingKind, setLoadingKind] = useState<"google" | "anonymous" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const signInFailed = searchParams.get("error") === "signin";
  const message = error ?? (signInFailed ? "Sign-in failed. Please try again." : null);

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
      // Friendly message only — never surface raw provider errors.
      setError("Could not start sign-in. Please try again.");
      setLoadingKind(null);
    }
    // On success the browser is redirected to Google, then /auth/callback.
  }

  // F6: anonymous "try-first" sign-in. The user gets a real account (own
  // auth.uid, RLS-isolated data) without entering anything.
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
    // Route like the OAuth callback: first-time users land on /timetable.
    try {
      const hasTimetable = (await loadTimetable(supabase)) !== null;
      router.replace(hasTimetable ? "/" : "/timetable");
    } catch {
      router.replace("/timetable");
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6">
      <div>
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-xs font-bold text-white shadow-sm">
            AD
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">
            Assignment Divider
          </h1>
        </div>
        <p className="mt-2 text-sm text-zinc-600">
          Turn your assignment brief into a study plan that fits your real
          free time.
        </p>
      </div>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="h-12 rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {loadingKind === "google"
          ? "Redirecting to Google…"
          : "Continue with Google"}
      </button>

      <button
        type="button"
        onClick={handleAnonymous}
        disabled={loading}
        className="h-12 rounded-xl border border-zinc-300 px-4 text-sm font-medium text-zinc-700 disabled:opacity-50"
      >
        {loadingKind === "anonymous" ? "Starting…" : "Try without an account"}
      </button>

      <p className="text-xs leading-5 text-zinc-500">
        Trying without an account creates a trial with its own account —
        your plans and timetable are kept when you later link your Google
        account in Settings. The brief you paste is sent to an AI model to
        be read and is not stored.
      </p>

      {message ? (
        <p role="alert" className="text-sm text-red-600">
          {message}
        </p>
      ) : null}
    </section>
  );
}
