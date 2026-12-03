// VAPID (RFC 8292) authorization for Web Push, implemented with WebCrypto
// so it runs on Cloudflare Workers. Keys are base64url:
//   publicKey  = 65-byte uncompressed EC point (0x04 || X || Y)
//   privateKey = 32-byte private scalar
// Never logged. The public key is not a secret (it identifies the server).

import { b64urlDecode, b64urlEncode } from "./base64";

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

async function importVapidPrivateKey(keys: VapidKeys): Promise<CryptoKey> {
  const pubRaw = b64urlDecode(keys.publicKey);
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) {
    throw new Error("Invalid VAPID public key (expected 65-byte EC point).");
  }
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(pubRaw.slice(1, 33)),
    y: b64urlEncode(pubRaw.slice(33, 65)),
    d: b64urlEncode(b64urlDecode(keys.privateKey)),
    ext: true,
  };
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}

/**
 * The VAPID Authorization header for one push endpoint:
 * `vapid t=<JWT>, k=<publicKey>`. `now` is injectable for tests.
 */
export async function createVapidAuthHeader(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  now: number = Date.now(),
): Promise<{ authorization: string }> {
  const aud = new URL(endpoint).origin;
  const header = b64urlEncode(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64urlEncode(
    JSON.stringify({
      aud,
      exp: Math.floor(now / 1000) + 12 * 60 * 60,
      sub: subject,
    }),
  );
  const jwtBase = `${header}.${claims}`;
  const key = await importVapidPrivateKey(keys);
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(jwtBase),
  );
  // WebCrypto ECDSA signatures are raw r||s (IEEE P1363) — exactly what
  // ES256 requires.
  return {
    authorization: `vapid t=${jwtBase}.${b64urlEncode(new Uint8Array(signature))}, k=${keys.publicKey}`,
  };
}
