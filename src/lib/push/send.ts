// Sends one encrypted Web Push message. Injectable fetch (same pattern as
// src/lib/ai/providers.ts) keeps it testable; runs on Workers.

import { createVapidAuthHeader, type VapidKeys } from "./vapid";
import { encryptPushPayload, type PushSubscriptionKeys } from "./encryption";

export type { VapidKeys };

export interface WebPushSubscription extends PushSubscriptionKeys {
  endpoint: string;
}

export interface SendOptions {
  keys: VapidKeys;
  /** e.g. "mailto:you@example.com" — required by the Web Push spec. */
  subject: string;
  fetchImpl?: typeof fetch;
  ttlSeconds?: number;
}

export type SendResult =
  | { ok: true; status: number }
  | { ok: false; /** true when the subscription is gone (404/410). */ expired: boolean; status: number }
  | { ok: false; expired: false; status: 0; error: string };

export async function sendWebPush(
  subscription: WebPushSubscription,
  payload: string,
  options: SendOptions,
): Promise<SendResult> {
  const doFetch = options.fetchImpl ?? fetch;
  try {
    const { body } = await encryptPushPayload(payload, subscription);
    const auth = await createVapidAuthHeader(
      subscription.endpoint,
      options.keys,
      options.subject,
    );
    const response = await doFetch(subscription.endpoint, {
      method: "POST",
      headers: {
        // Push service requirements (RFC 8030 / 8291).
        TTL: String(options.ttlSeconds ?? 3600),
        Urgency: "normal",
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        Authorization: auth.authorization,
      },
      body: body as unknown as BodyInit,
    });
    if (response.ok) {
      return { ok: true, status: response.status };
    }
    return {
      ok: false,
      expired: response.status === 404 || response.status === 410,
      status: response.status,
    };
  } catch (e) {
    return { ok: false, expired: false, status: 0, error: (e as Error).message };
  }
}
