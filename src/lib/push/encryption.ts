// aes128gcm payload encryption for Web Push (RFC 8291), implemented with
// WebCrypto so it runs on Cloudflare Workers. Matches the reference
// web-push implementations:
//   ikm  = HKDF(salt=auth, ikm=ECDH(client p256dh, ephemeral),
//               info="WebPush: info" || 0x00 || clientPub || ephemeralPub)
//   key  = HKDF(salt=salt16, ikm, info="Content-Encoding: aes128gcm" || 0x00, 16)
//   nonce= HKDF(salt=salt16, ikm, info="Content-Encoding: nonce" || 0x00, 12)
//   body = salt(16) || rs(4) || idlen(1) || ephemeralPub(65) || ciphertext
// The plaintext is payload || 0x02 (padding delimiter, no padding bytes).
// Correctness is verified by a client-side decrypt round-trip in tests.

import { b64urlDecode } from "./base64";

export interface PushSubscriptionKeys {
  /** Client's ECDH public key (base64url). */
  p256dh: string;
  /** Authentication secret (base64url). */
  auth: string;
}

export interface EncryptedPayload {
  /** The full request body: header + ciphertext. */
  body: Uint8Array;
  /** The ephemeral public key (raw, 65 bytes) — goes in the header. */
  ephemeralPublicKey: Uint8Array;
}

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    ikm as BufferSource,
    "HKDF",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

const RECORD_SIZE = 4096;

export async function encryptPushPayload(
  payload: string,
  keys: PushSubscriptionKeys,
): Promise<EncryptedPayload> {
  const clientPub = b64urlDecode(keys.p256dh);
  const authSecret = b64urlDecode(keys.auth);
  if (clientPub.length !== 65 || clientPub[0] !== 0x04) {
    throw new Error("Invalid subscription key p256dh.");
  }

  // Ephemeral server key pair for this one push.
  const ephemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const clientKey = await crypto.subtle.importKey(
    "raw",
    clientPub as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: clientKey },
      ephemeral.privateKey,
      256,
    ),
  );
  const ephemeralPub = new Uint8Array(
    await crypto.subtle.exportKey("raw", ephemeral.publicKey),
  );

  // Input key material (RFC 8291 section 3.3).
  const ikm = await hkdf(
    authSecret,
    sharedSecret,
    concat(utf8("WebPush: info"), new Uint8Array([0]), clientPub, ephemeralPub),
    32,
  );

  // Per-push random salt.
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(
    salt,
    ikm,
    concat(utf8("Content-Encoding: aes128gcm"), new Uint8Array([0])),
    16,
  );
  const nonce = await hkdf(
    salt,
    ikm,
    concat(utf8("Content-Encoding: nonce"), new Uint8Array([0])),
    12,
  );

  // Padding delimiter (0x02) then zero padding bytes.
  const content = concat(utf8(payload), new Uint8Array([0x02]));
  if (content.length + 17 > RECORD_SIZE) {
    throw new Error("Push payload too large.");
  }
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce as BufferSource },
      await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, [
        "encrypt",
      ]),
      content as BufferSource,
    ),
  );

  // Header: salt(16) || rs(4, big-endian) || keyId length(1) || keyId.
  const header = new Uint8Array(16 + 4 + 1 + ephemeralPub.length);
  header.set(salt, 0);
  const view = new DataView(header.buffer);
  view.setUint32(16, RECORD_SIZE, false);
  header[20] = ephemeralPub.length;
  header.set(ephemeralPub, 21);

  return { body: concat(header, ciphertext), ephemeralPublicKey: ephemeralPub };
}
