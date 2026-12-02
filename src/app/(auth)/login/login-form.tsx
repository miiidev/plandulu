"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Login form. Rendered inside a Suspense boundary by page.tsx because it
// reads search params (the ?error=signin flag from the OAuth callback).
export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signInFailed = searchParams.get("error") === "signin";
  const message = error ?? (signInFailed ? "Sign-in failed. Please try again." : null);

  // If a session already exists, skip the login screen.
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) router.replace("/");
    });
  }, [router]);

  async function handleGoogle() {
    setLoading(true);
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
      setLoading(false);
    }
    // On success the browser is redirected to Google, then /auth/callback.
  }

  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Assignment Divider
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          Turn your assignment brief into a study plan that fits your real
          free time.
        </p>
      </div>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="h-12 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {loading ? "Redirecting to Google…" : "Continue with Google"}
      </button>

      {message ? (
        <p role="alert" className="text-sm text-red-600">
          {message}
        </p>
      ) : null}

      <p className="text-xs leading-5 text-zinc-500">
        Your plans and timetable are saved to your account. The brief you
        paste is sent to an AI model to be read and is not stored.
      </p>
    </section>
  );
}
