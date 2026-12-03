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
      {/* Sticky, blurred header with the brand mark (UI refresh). */}
      <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md flex-col gap-1.5 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-teal-700 shadow-sm transition-transform active:scale-[0.98] text-[11px] font-bold text-white shadow-sm">
              AD
            </span>
            <span className="text-sm font-semibold tracking-tight">
              Assignment Divider
            </span>
          </div>
          <nav className="flex flex-wrap gap-1 text-xs font-medium">
            {[
              { href: "/", label: "Home" },
              { href: "/plan", label: "Plan" },
              { href: "/start", label: "Start" },
              { href: "/timetable", label: "Timetable" },
              { href: "/settings", label: "Settings" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex min-h-[36px] items-center rounded-full px-3 py-1.5 text-zinc-600 transition-colors hover:bg-teal-50 hover:text-teal-700 active:bg-teal-100"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {children}
      </main>
    </div>
  );
}
