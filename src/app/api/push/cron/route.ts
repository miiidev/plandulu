import { buildPushes } from "@/lib/push/cronPayloads";
import { sendWebPush, type VapidKeys } from "@/lib/push/send";
import { malaysiaNow } from "@/lib/push/window";
import { createClient } from "@/lib/supabase/server";

// POST /api/push/cron — the reminder sender (F9). Originally called by a
// Cloudflare Cron Trigger every 15 minutes; that deployment is gone, and no
// scheduler triggers it today. The endpoint stays so it can be wired to a
// vercel.json cron or an external cron service later. Protected by the
// CRON_SECRET (not by a user session).
// Reads only opaque codes; never logs session or payload content.
export const maxDuration = 60; // Vercel function limit

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization") ?? "";
  if (!secret || provided !== `Bearer ${secret}`) {
    return new Response(null, { status: 401 });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  const keys: VapidKeys = { publicKey, privateKey };
  const subject = process.env.VAPID_SUBJECT ?? "mailto:plandulu@example.com";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("due_soon_sessions", {
    p_secret: secret,
  });
  if (error) {
    return Response.json({ error: "query_failed" }, { status: 502 });
  }

  const { today, nowMinutes } = malaysiaNow();
  const pushes = buildPushes(
    (data ?? []) as Parameters<typeof buildPushes>[0],
    today,
    nowMinutes,
  );

  let sent = 0;
  let removed = 0;
  for (const push of pushes) {
    const result = await sendWebPush(push.subscription, JSON.stringify(push.payload), {
      keys,
      subject,
    });
    if (result.ok) {
      sent += 1;
    } else if (result.expired) {
      // The subscription is gone (browser cleared it) — remove the dead row.
      const { error: removeError } = await supabase.rpc("remove_push_subscription", {
        p_secret: secret,
        p_endpoint: push.subscription.endpoint,
      });
      if (!removeError) removed += 1;
    }
  }

  return Response.json({ sent, removed, matched: pushes.length });
}
