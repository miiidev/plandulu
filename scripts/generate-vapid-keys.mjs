// Generates a VAPID key pair for Web Push (feature F9).
//
// Usage:  node scripts/generate-vapid-keys.mjs
//
// Output: two base64url values. Set them as server-side secrets
// (Cloudflare + Vercel dashboards):
//   VAPID_PUBLIC_KEY   (65-byte uncompressed point)
//   VAPID_PRIVATE_KEY  (32-byte private scalar)
// NEVER commit them. They are used only server-side.
import { webcrypto } from "node:crypto";

const b64url = (bytes) =>
  Buffer.from(bytes)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

const pair = await webcrypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);

const publicRaw = new Uint8Array(await webcrypto.subtle.exportKey("raw", pair.publicKey));
const jwk = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
const privateRaw = new Uint8Array(Buffer.from(jwk.d, "base64"));

console.log("VAPID_PUBLIC_KEY=" + b64url(publicRaw));
console.log("VAPID_PRIVATE_KEY=" + b64url(privateRaw));
console.log("");
console.log("Set both as secrets on Cloudflare and Vercel.");
console.log("Also set VAPID_SUBJECT (mailto:you@domain) and CRON_SECRET,");
console.log("and run the ALTER DATABASE step in supabase/schema-push.sql.");
