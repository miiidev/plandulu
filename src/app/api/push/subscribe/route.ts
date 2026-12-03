import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

// POST /api/push/subscribe — store this browser's push subscription for the
// signed-in user (RLS scopes the row to them). The subscription keys are
// public values designed to be shared with the push service.
const subscribeSchema = z.object({
  endpoint: z.string().url().max(2000),
  p256dh: z.string().min(1).max(500),
  auth: z.string().min(1).max(500),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response(null, { status: 401 });
  }

  const body = subscribeSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: body.data.endpoint,
      p256dh: body.data.p256dh,
      auth: body.data.auth,
    },
    { onConflict: "user_id,endpoint" },
  );
  if (error) {
    return Response.json({ error: "store_failed" }, { status: 502 });
  }
  return Response.json({ ok: true });
}

// DELETE /api/push/subscribe — the user turned reminders off. RLS makes
// sure they can only delete their own row.
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response(null, { status: 401 });
  }

  const body = z
    .object({ endpoint: z.string().url().max(2000) })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }

  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id)
    .eq("endpoint", body.data.endpoint);
  if (error) {
    return Response.json({ error: "delete_failed" }, { status: 502 });
  }
  return Response.json({ ok: true });
}
