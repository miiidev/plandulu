import { buildPushes } from "@/lib/push/cronPayloads";
import { sendWebPush, type VapidKeys } from "@/lib/push/send";
import { malaysiaNow } from "@/lib/push/window";
import { createClient } from "@/lib/supabase/server";

// /api/push/cron — the reminder sender (F9). Triggered today by an external
// cron service (cron-job.org) pointed at the deployment; the Vercel-CLI-less
// setup documents it in the README. Both POST and GET are accepted because
// external schedulers default to GET. Protected by the CRON_SECRET via the
// `Authorization: Bearer <secret>` header (not by a user session).
// Reads only opaque codes; never logs session or payload content.
export const maxDuration = 60; // Vercel function limit

async function handleCron(request: Request) {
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

export const POST = handleCron;
export const GET = handleCron;
