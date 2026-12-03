import { createClient } from "@/lib/supabase/server";

// GET /api/push/key — the VAPID PUBLIC key (not a secret; it identifies the
// server to push services). Authenticated like every other API route.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response(null, { status: 401 });
  }
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  return Response.json({ publicKey });
}
