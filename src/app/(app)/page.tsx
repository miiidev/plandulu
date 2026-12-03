"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Stage 1 placeholder home: proves sign-in works and offers sign-out.
export default function HomePage() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The layout already verified the user server-side; this read is only to
  // show the email without another round trip.
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      setEmail(user?.email ?? null);
    });
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      // Friendly message only — never surface raw provider errors.
      setError("Could not sign out. Please try again.");
      setSigningOut(false);
      return;
    }
    router.replace("/login");
  }

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          You&apos;re signed in
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          {email === null ? "Loading account…" : email}
        </p>
      </div>

      <p className="text-sm text-zinc-600">
        Paste an assignment brief and get a study plan that fits your real
        free time.
      </p>

      <Link
        href="/start"
        className="flex h-11 items-center justify-center rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-sm font-semibold text-white"
      >
        Make my plan →
      </Link>

      <Link
        href="/timetable"
        className="flex h-11 items-center justify-center rounded-xl border border-zinc-300 text-sm font-medium"
      >
        Set up / edit your timetable
      </Link>

      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        className="h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium disabled:opacity-50"
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </section>
  );
}
