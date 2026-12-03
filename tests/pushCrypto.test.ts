import { describe, expect, it } from "vitest";
import { b64urlDecode, b64urlEncode } from "../src/lib/push/base64";
import { encryptPushPayload } from "../src/lib/push/encryption";
import { createVapidAuthHeader } from "../src/lib/push/vapid";

// WebPush crypto round-trips (F9). The ENCRYPT test decrypts from the
// CLIENT side (the browser's keys) — this verifies the server encryption
// matches RFC 8291, not just self-consistency of one module.

async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string; publicJwk: JsonWebKey }> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return {
    publicKey: b64urlEncode(publicRaw),
    privateKey: b64urlEncode(new Uint8Array(Buffer.from(jwk.d!, "base64"))),
    publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey),
  };
}

describe("createVapidAuthHeader", () => {
  it("produces a verifiable ES256 JWT with aud/exp/sub claims", async () => {
    const keys = await generateVapidKeys();
    const now = Date.parse("2026-12-03T04:00:00Z");
    const { authorization } = await createVapidAuthHeader(
      "https://fcm.googleapis.com/fcm/send/abc",
      keys,
      "mailto:owner@example.com",
      now,
    );

    expect(authorization.startsWith("vapid t=")).toBe(true);
    const [token, kPart] = authorization
      .slice("vapid t=".length)
      .split(", k=");
    expect(kPart).toBe(keys.publicKey);

    const [h64, p64, s64] = token.split(".");
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h64)));
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(p64)));
    expect(header).toEqual({ typ: "JWT", alg: "ES256" });
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.sub).toBe("mailto:owner@example.com");
    expect(claims.exp).toBe(Math.floor(now / 1000) + 12 * 60 * 60);

    // Signature verifies against the VAPID public key.
    const verifyKey = await crypto.subtle.importKey(
      "jwk",
      keys.publicJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const sigBytes = b64urlDecode(s64);
    expect(sigBytes.length).toBe(64); // raw r||s
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      sigBytes as BufferSource,
      new TextEncoder().encode(`${h64}.${p64}`),
    );
    expect(ok).toBe(true);
  });
});

describe("encryptPushPayload (RFC 8291 round-trip)", () => {
  it("encrypts so that the CLIENT key holder can decrypt", async () => {
    // The browser's subscription keys.
    const client = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveBits"],
    );
    const clientPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", client.publicKey));
    const authSecret = crypto.getRandomValues(new Uint8Array(16));

    const payload = JSON.stringify({
      title: "Time to study: Draft",
      body: "Marketing essay · 2:00 pm–4:00 pm today",
    });

    const { body } = await encryptPushPayload(payload, {
      p256dh: b64urlEncode(clientPubRaw),
      auth: b64urlEncode(authSecret),
    });

    // Parse the aes128gcm header: salt(16) rs(4) idlen(1) keyId(idlen).
    const salt = body.slice(0, 16);
    const rs = new DataView(body.buffer, body.byteOffset).getUint32(16, false);
    const idLen = body[20];
    const ephemeralPub = body.slice(21, 21 + idLen);
    const ciphertext = body.slice(21 + idLen);
    expect(idLen).toBe(65);
    expect(ciphertext.length).toBeLessThanOrEqual(rs - 17);

    // CLIENT-side decryption (what the browser does): ECDH(clientPrivate,
    // serverEphemeralPublic) -> same HKDF chain -> AES-GCM.
    const serverPubKey = await crypto.subtle.importKey(
      "raw",
      ephemeralPub as BufferSource,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    const sharedSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "ECDH", public: serverPubKey },
        client.privateKey,
        256,
      ),
    );

    const ikmInput = new Uint8Array(
      13 + 1 + clientPubRaw.length + ephemeralPub.length,
    );
    const info0 = new TextEncoder().encode("WebPush: info");
    ikmInput.set(info0, 0);
    ikmInput[info0.length] = 0;
    ikmInput.set(clientPubRaw, info0.length + 1);
    ikmInput.set(ephemeralPub, info0.length + 1 + clientPubRaw.length);

    // ikm uses the AUTH secret as HKDF salt.
    const ikmKey = await crypto.subtle.importKey(
      "raw",
      sharedSecret as BufferSource,
      "HKDF",
      false,
      ["deriveBits"],
    );
    const ikm = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "HKDF", hash: "SHA-256", salt: authSecret as BufferSource, info: ikmInput as BufferSource },
        ikmKey,
        256,
      ),
    );

    // CEK and nonce: HKDF(salt = header salt, IKM = the derived ikm).
    const derive = async (info: Uint8Array, length: number) => {
      const ikmForCek = await crypto.subtle.importKey(
        "raw",
        ikm as BufferSource,
        "HKDF",
        false,
        ["deriveBits"],
      );
      return new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource },
          ikmForCek,
          length * 8,
        ),
      );
    };

    const cek = await derive(
      new TextEncoder().encode("Content-Encoding: aes128gcm\u0000"),
      16,
    );
    const nonce = await derive(
      new TextEncoder().encode("Content-Encoding: nonce\u0000"),
      12,
    );

    const plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: nonce as BufferSource },
        await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, [
          "decrypt",
        ]),
        ciphertext as BufferSource,
      ),
    );

    // Strip the padding delimiter (0x02) and any zero padding.
    const delim = plaintext.indexOf(0x02);
    expect(delim).toBeGreaterThan(0);
    const decoded = new TextDecoder().decode(plaintext.slice(0, delim));
    expect(decoded).toBe(payload);
  });

  it("rejects a malformed p256dh key", async () => {
    await expect(
      encryptPushPayload("x", { p256dh: "!!", auth: b64urlEncode(new Uint8Array(16)) }),
    ).rejects.toThrow();
  });
});
