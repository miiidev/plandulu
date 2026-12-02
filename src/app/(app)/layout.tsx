import { createClient } from "@/lib/supabase/server";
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
        <span className="text-sm font-semibold tracking-tight">
          Assignment Divider
        </span>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        {children}
      </main>
    </div>
  );
}
