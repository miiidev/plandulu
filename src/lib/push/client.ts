// Browser-side reminder helpers (F9). Runs only in the client component on
// the Settings screen. All server traffic goes through the authenticated
// /api/push/* routes; nothing here touches keys or storage directly.

import { b64urlEncode } from "./base64";
import type { WebPushSubscription } from "./send";

export type ReminderState = "unknown" | "unsupported" | "denied" | "off" | "on";

export interface EnableResult {
  state: ReminderState;
  message: string;
}

function supported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function existingSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return null;
  return (await registration.pushManager.getSubscription()) ?? null;
}

/** Current reminder state, for the Settings section. */
export async function remindersState(): Promise<ReminderState> {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const sub = await existingSubscription();
  return sub ? "on" : "off";
}

/** Turn session reminders on: SW + permission + subscribe + store. */
export async function enableReminders(): Promise<EnableResult> {
  if (!supported()) {
    return {
      state: "unsupported",
      message:
        "This browser can't show push notifications. On iPhone, add the app to the home screen first.",
    };
  }

  await navigator.serviceWorker.register("/sw.js", { scope: "/" });

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      state: "denied",
      message: "Notifications are not allowed — enable them in your browser settings.",
    };
  }

  const keyResponse = await fetch("/api/push/key");
  if (!keyResponse.ok) {
    return {
      state: "off",
      message: "Reminders are not set up on the server yet. Try again later.",
    };
  }
  const { publicKey } = (await keyResponse.json()) as { publicKey: string };

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
  });

  const keys: Partial<WebPushSubscription> = {
    endpoint: subscription.endpoint,
  };
  const p256dh = subscription.getKey("p256dh");
  const auth = subscription.getKey("auth");
  if (!p256dh || !auth) {
    return { state: "off", message: "Could not read the subscription keys. Try again." };
  }
  keys.p256dh = b64urlEncode(new Uint8Array(p256dh));
  keys.auth = b64urlEncode(new Uint8Array(auth));

  const storeResponse = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(keys),
  });
  if (!storeResponse.ok) {
    return { state: "off", message: "Could not save the reminder subscription. Try again." };
  }
  return { state: "on", message: "Session reminders are on." };
}

/** Turn session reminders off: unsubscribe + remove the stored row. */
export async function disableReminders(): Promise<EnableResult> {
  if (!supported()) {
    return { state: "unsupported", message: "Push is not supported in this browser." };
  }
  const subscription = await existingSubscription();
  if (subscription) {
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
    await subscription.unsubscribe();
  }
  return { state: "off", message: "Session reminders are off." };
}

/** The VAPID public key arrives base64url; pushManager wants bytes. */
export function urlBase64ToUint8Array(base64url: string): Uint8Array {
  const padded = base64url.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
