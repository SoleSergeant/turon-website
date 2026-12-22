// Web Push with WebCrypto only: message encryption (RFC 8291 + RFC 8188, aes128gcm)
// and the sender's signature (VAPID, RFC 8292). No dependencies, so Node tests it as it is
// (tests/webpush.test.ts, with the example from RFC 8291).

type Bytes = Uint8Array<ArrayBuffer>;
const text = { encode: (s: string) => new Uint8Array(new TextEncoder().encode(s)) as Bytes };

export const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64url = (s: string): Bytes =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')), c => c.charCodeAt(0));

const concat = (...parts: Bytes[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };

export interface Device { endpoint: string; p256dh: string; auth: string }

/** The encrypted body. `fixed` (own key pair and salt) is only for the test. */
export async function encrypt(payload: string, device: Pick<Device, 'p256dh' | 'auth'>, fixed?: { keys: CryptoKeyPair; salt: Bytes }) {
  const keys = fixed?.keys ?? await crypto.subtle.generateKey(ECDH, true, ['deriveBits']) as CryptoKeyPair;
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const theirs = fromB64url(device.p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, ECDH, false, []) }, keys.privateKey, 256));

  const ikm = await hkdf(fromB64url(device.auth), shared, concat(text.encode('WebPush: info\0'), theirs, ours), 32);
  const cek = await hkdf(salt, ikm, text.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, text.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // 0x02 marks the last (here the only) record.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(text.encode(payload), new Uint8Array([2]))));

  // Header: salt, record size (4096), length of our key, our key.
  return concat(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, sealed);
}

export interface VapidKey { publicKey: string; privateKey: JsonWebKey }

export async function newVapidKey(): Promise<VapidKey> {
  const pair = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']) as CryptoKeyPair;
  return {
    publicKey: b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

export async function vapidHeader(endpoint: string, key: VapidKey, contact: string, now = Date.now()) {
  const part = (o: unknown) => b64url(text.encode(JSON.stringify(o)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const signer = await crypto.subtle.importKey('jwk', key.privateKey, ECDSA, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, text.encode(body));
  return `vapid t=${body}.${b64url(new Uint8Array(signature))}, k=${key.publicKey}`;
}

/** Sends one notification; returns the push service's status (201 = accepted, 404/410 = the device is gone). */
export async function sendPush(device: Device, payload: string, key: VapidKey, contact: string, topic: string): Promise<number> {
  const res = await fetch(device.endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: await vapidHeader(device.endpoint, key, contact),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
      // A phone that was off gets only the newest one of each kind.
      Topic: topic,
    },
    body: await encrypt(payload, device),
  });
  await res.body?.cancel();
  return res.status;
}
