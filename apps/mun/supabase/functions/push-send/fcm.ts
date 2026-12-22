// Phones with the Android app: sent through Firebase (FCM, HTTP v1). WebCrypto only, like webpush.ts.
// The service account is the secret FCM_SERVICE_ACCOUNT; without it phones are skipped.
import { b64url } from './webpush.ts';

export interface ServiceAccount { project_id: string; client_email: string; private_key: string }

const text = (s: string) => new Uint8Array(new TextEncoder().encode(s)) as Uint8Array<ArrayBuffer>;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** The signed request that Google exchanges for an hour's access. */
export async function assertion(a: ServiceAccount, now = Date.now()) {
  const part = (o: unknown) => b64url(text(JSON.stringify(o)));
  const iat = Math.floor(now / 1000);
  const body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
  const der = Uint8Array.from(atob(a.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return `${body}.${b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, text(body))))}`;
}

export async function accessToken(a: ServiceAccount): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await assertion(a) }),
  });
  if (!res.ok) throw new Error(`Google refused the service account (${res.status})`);
  return (await res.json()).access_token;
}

/** `payload` is what messages.ts makes: { title, body, url, tag }. */
export function fcmBody(token: string, payload: string) {
  const { title, body, url, tag } = JSON.parse(payload) as Record<string, string>;
  return {
    message: {
      token, notification: { title, body }, data: { url },
      // A newer one of the same kind takes the older one's place, also while the phone is off.
      android: { priority: 'HIGH', ttl: '86400s', collapse_key: tag, notification: { channel_id: 'new', tag } },
    },
  };
}

/** Returns the status, with 410 for a phone where the app is gone. */
export async function sendFcm(a: ServiceAccount, access: string, token: string, payload: string): Promise<number> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(fcmBody(token, payload)),
  });
  if (res.ok) { await res.body?.cancel(); return res.status; }
  return /"UNREGISTERED"/.test(await res.text()) ? 410 : res.status;
}
