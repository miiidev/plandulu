import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Simple liveness check. Protected: verifies the user server-side and
// returns 401 when not signed in.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  return NextResponse.json({ status: "ok" });
}
