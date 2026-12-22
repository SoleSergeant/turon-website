import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { assertion, fcmBody, sendFcm } from '../supabase/functions/push-send/fcm.ts';
import { message } from '../supabase/functions/push-send/messages.ts';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = { project_id: 'p', client_email: 'a@p.example', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string };

test('the request to Google is signed with the service account', async () => {
  const [h, b, sig] = (await assertion(account, 1_800_000_000_000)).split('.');
  assert.ok(createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, Buffer.from(sig, 'base64url')));
  const claims = JSON.parse(Buffer.from(b, 'base64url').toString());
  assert.equal(claims.iss, 'a@p.example');
  assert.equal(claims.exp - claims.iat, 3600);
});

test('a phone gets the same words as a browser, and a newer one replaces the older', () => {
  const m = fcmBody('tok', message('mun_delegates', 3)!).message;
  assert.deepEqual(m.notification, { title: 'TuronMUN', body: '3 new delegate applications' });
  assert.equal(m.data.url, '/delegates');
  assert.equal(m.android.collapse_key, 'mun_delegates');
  assert.equal(m.android.notification.tag, 'mun_delegates');
});

test('a phone without the app any more counts as gone; other errors do not', async (t) => {
  const answer = (status: number, body: string) => t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }));
  answer(404, '{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}');
  assert.equal(await sendFcm(account, 'x', 'tok', message('vibe', 1)!), 410);
  answer(404, '{"error":{"message":"project not found"}}');
  assert.equal(await sendFcm(account, 'x', 'tok', message('vibe', 1)!), 404);
});
