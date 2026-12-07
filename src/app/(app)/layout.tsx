import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/lib/supabase/auth";
import { assignPlanColors } from "@/lib/courseColors";
import { planHeaderStats } from "@/lib/planView";
import { loadAllPlans } from "@/lib/storage/planRepo";
import AppShell from "./app-shell";

// Protected layout for the whole (app) route group.
// Always verifies the user server-side with supabase.auth.getUser() (via
// the request-cached helper) — never trust the cookie alone. The layout
// persists across client navigations, so the plans fetch runs on full page
// loads only (not per tab switch). The plan list feeds the desktop
// sidebar's Active plans cards.
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const [user, plans] = await Promise.all([
    getVerifiedUser(),
    loadAllPlans(supabase).catch(() => []),
  ]);

  if (!user) {
    redirect("/login");
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (user.email ? user.email.split("@")[0] : null) ||
    (user.is_anonymous ? "Trial account" : "Student");

  const planColors = assignPlanColors(plans);

  return (
    <AppShell
      plans={plans.map((p) => ({
        id: p.id,
        title: p.title,
        color: planColors.get(p.id),
        ...planHeaderStats(p.data),
      }))}
      userName={rawName}
    >
      <main className="min-h-dvh pb-24 md:pb-10 lg:pb-0">{children}</main>
    </AppShell>
  );
}
