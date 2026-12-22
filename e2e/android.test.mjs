// The Android app's database side (088_admin_android_app.sql) against the LOCAL database.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { as, anon, admin, sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';

const T = (n) => `${n}@test.local`;
const TOKEN = 'cA1-b_2:APA91b' + 'x'.repeat(130);
before(async () => { await fixtures(); });
beforeEach(() => sql("DELETE FROM push_subscriptions; DELETE FROM push_queue; DELETE FROM contact_messages; DELETE FROM contact_rate; DELETE FROM app_releases;"));
const save = (c, token = TOKEN, topics = ['mun_messages', 'team']) => c.rpc('save_push_device', { p_token: token, p_topics: topics });

test('a phone hears only what its level may, and changes hands with the sign-in', async () => {
  const lead = await as(T('mun.lead')), desk = await as(T('mun.desk'));
  assert.ok((await save(await as(T('nobody')))).error);
  assert.ok((await save(anon())).error);
  assert.ifError((await save(lead)).error);
  sql("SELECT push_note('mun_messages'); SELECT push_note('team');");
  const { data } = await admin.rpc('push_claim');
  assert.deepEqual(data, [{ topic: 'mun_messages', n: 1, endpoint: `fcm:${TOKEN}`, p256dh: null, auth: null }]);
  assert.ifError((await save(desk)).error);
  assert.equal(sql('SELECT count(*) FROM push_subscriptions'), '1');
  sql("UPDATE push_queue SET last_sent_at = NULL; SELECT push_note('mun_messages');");
  assert.deepEqual((await admin.rpc('push_claim')).data, [], 'a desk gets no messages');
  assert.ifError((await desk.rpc('delete_push_subscription', { p_endpoint: `fcm:${TOKEN}` })).error);
  assert.equal(sql('SELECT count(*) FROM push_subscriptions'), '0');
});

test('only a token fits: no address, no browser without its keys', async () => {
  const lead = await as(T('mun.lead'));
  for (const bad of ['', 'short', 'x/../y'.repeat(9), `${TOKEN} `, 'https://evil.example/aaaaaaaaaaaaaaaa']) assert.ok((await save(lead, bad)).error, bad);
  assert.throws(() => sql("INSERT INTO push_subscriptions (user_id, endpoint) SELECT id, 'https://fcm.googleapis.com/x' FROM auth.users LIMIT 1"));
});

test('the installer: admins download, only owners add, nobody else sees it', async () => {
  const owner = await as(T('owner')), desk = await as(T('vibe.desk')), out = await as(T('nobody'));
  const path = 'TuronAdmin-1.0.0-1-1.apk', apk = new Blob(['x'], { type: 'application/vnd.android.package-archive' });
  const files = (c) => c.storage.from('admin-app');
  const row = { version_code: 1, version_name: '1.0.0', path };
  assert.ok((await files(desk).upload(path, apk)).error);
  assert.ok((await desk.from('app_releases').insert(row)).error);
  await files(owner).remove([path]);
  assert.ifError((await files(owner).upload(path, apk)).error);
  assert.ifError((await owner.from('app_releases').insert(row)).error);
  assert.equal((await desk.from('app_releases').select('path')).data.length, 1);
  assert.ifError((await files(desk).createSignedUrl(path, 60)).error);
  assert.equal((await out.from('app_releases').select('path')).data.length, 0);
  assert.ok((await anon().from('app_releases').select('path')).error);
  for (const c of [out, anon()]) assert.ok((await files(c).createSignedUrl(path, 60)).error);
  assert.ok((await files(owner).upload('evil.html', new Blob(['x'], { type: 'text/html' }))).error, 'only installers');
  await files(owner).remove([path]);
});
