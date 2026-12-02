import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { redirect } from "next/navigation";

// Protected layout for the whole (app) route group.
// Always verifies the user server-side with supabase.auth.getUser() —
// never trust the cookie alone.
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-zinc-200 px-4 py-3">
        <div className="mx-auto flex w-full max-w-md flex-wrap items-center justify-between gap-y-1">
          <span className="text-sm font-semibold tracking-tight">
            Assignment Divider
          </span>
          <nav className="flex gap-3 text-xs font-medium text-teal-700">
            <Link href="/">Home</Link>
            <Link href="/plan">Plan</Link>
            <Link href="/start">Start</Link>
            <Link href="/timetable">Timetable</Link>
            <Link href="/settings">Settings</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {children}
      </main>
    </div>
  );
}
