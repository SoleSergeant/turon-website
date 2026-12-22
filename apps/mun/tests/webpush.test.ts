import { test } from 'node:test';
import assert from 'node:assert/strict';
import { b64url, encrypt, fromB64url, newVapidKey, vapidHeader } from '../supabase/functions/push-send/webpush.ts';
import { message } from '../supabase/functions/push-send/messages.ts';
import { TOPICS } from '../src/lib/adminApp.ts';
import { accessFor } from '../src/lib/adminNav.ts';

test('encrypts the example of RFC 8291 (section 5) to the same bytes', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const raw = fromB64url(pub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64url(raw.slice(1, 33)), y: b64url(raw.slice(33)) };
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  const keys = {
    publicKey: await crypto.subtle.importKey('jwk', jwk, alg, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, alg, true, ['deriveBits']),
  } as CryptoKeyPair;
  const body = await encrypt('When I grow up, I want to be a watermelon', {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, { keys, salt: fromB64url('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(b64url(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('the signature is a valid ES256 token for the push service', async () => {
  const key = await newVapidKey();
  const h = await vapidHeader('https://web.push.apple.com/abc', key, 'mailto:contact@turon.one', 1_800_000_000_000);
  const [, jwt, k] = /^vapid t=(\S+), k=(\S+)$/.exec(h)!;
  assert.equal(k, key.publicKey);
  const [head, body, sig] = jwt.split('.');
  assert.deepEqual(JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))), {
    aud: 'https://web.push.apple.com', exp: 1_800_000_000 + 43200, sub: 'mailto:contact@turon.one',
  });
  const pub = await crypto.subtle.importKey('raw', fromB64url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64url(sig), new TextEncoder().encode(`${head}.${body}`)));
});

test('every topic has a text and opens a page that exists', () => {
  for (const t of TOPICS) {
    const m = JSON.parse(message(t.id, 3)!);
    if (t.path) { assert.equal(m.url, t.path); assert.ok(accessFor(m.url)); }
    if (t.id !== 'telegram') assert.match(m.body, /^3 new /);
  }
  assert.equal(JSON.parse(message('mun_delegates', 1)!).body, '1 new delegate application');
  assert.equal(message('unknown', 1), null);
});
