// Notifications (087_admin_push.sql) against the LOCAL database: who may subscribe, who gets what,
// grouping, and that a failure never blocks an application.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { as, anon, admin, sql, ids } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { message } from '../apps/mun/supabase/functions/push-send/messages.ts';
import { TOPICS } from '../apps/mun/src/lib/adminApp.ts';

const T = (n) => `${n}@test.local`;
const P256 = 'B' + 'A'.repeat(86), AUTH = 'A'.repeat(22);
const at = (n) => `https://fcm.googleapis.com/fcm/send/${n}`;
const save = (c, n, topics, endpoint = at(n)) => c.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: P256, p_auth: AUTH, p_topics: topics });
const claim = async () => { const { data, error } = await admin.rpc('push_claim'); assert.ifError(error); return data; };
const contact = async (n) => assert.ifError((await anon().from('contact_messages').insert({ full_name: 'Secret Name', email: `c${n}@test.local`, message: 'Hello there, a question.' })).error);

let fixtures0;
before(async () => { fixtures0 = fixtures(); await fixtures0; });
beforeEach(() => sql('DELETE FROM push_subscriptions; DELETE FROM push_queue; DELETE FROM contact_messages; DELETE FROM contact_rate;'));

test('the database and the app agree on topics and levels', () => {
  const db = sql(`SELECT json_agg(json_build_object('id', id, 'project', project, 'roles', roles)) FROM push_topics()`);
  assert.deepEqual(JSON.parse(db), TOPICS.map(({ id, project, roles }) => ({ id, project, roles })));
});

test('only admins can subscribe, and see only their own devices', async () => {
  assert.ok((await save(await as(T('nobody')), 'x', ['vibe'])).error);
  assert.ok((await save(anon(), 'x', ['vibe'])).error);
  const lead = await as(T('mun.lead')), owner = await as(T('owner'));
  assert.ifError((await save(lead, 'lead', ['mun_delegates', 'made_up'])).error);
  assert.deepEqual((await lead.from('push_subscriptions').select('topics')).data, [{ topics: ['mun_delegates'] }]);
  assert.deepEqual((await owner.from('push_subscriptions').select('topics')).data, []);
  assert.ok((await lead.from('push_subscriptions').select('auth')).error, 'keys are not readable');
  assert.ok((await lead.from('push_subscriptions').insert({ endpoint: at('y') })).error);
  await owner.rpc('delete_push_subscription', { p_endpoint: at('lead') });
  assert.equal(sql('SELECT count(*) FROM push_subscriptions'), '1');
});

test("the server only ever posts to the browsers' push services", async () => {
  const lead = await as(T('mun.lead'));
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evilpush.apple.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com@evil.example/x', 'https://notify.windows.com.evil.example/', 'https://push.helium.computer.evil.example/x', 'https://a.push.helium.computer/x']) {
    assert.ok((await save(lead, '', ['mun_delegates'], bad)).error, bad);
  }
  for (const good of ['https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-par02p.notify.windows.com/w/?token=a', 'https://push.helium.computer/wpush/v2/a']) {
    assert.ifError((await save(lead, '', ['mun_delegates'], good)).error);
  }
});

test('nobody can call the sending functions', async () => {
  const owner = await as(T('owner'));
  for (const [fn, args] of [['push_claim'], ['push_vapid_get'], ['push_vapid_init', { p_key: {} }], ['push_drop_dead', { p_endpoints: [] }], ['push_note', { p_topic: 'vibe' }], ['push_tick']]) {
    assert.ok((await owner.rpc(fn, args)).error, fn);
    assert.ok((await anon().rpc(fn, args)).error, fn);
  }
  assert.ok((await owner.from('push_queue').select('*')).error);
});

test('the signing key is kept once; admins read only its public half', async () => {
  sql("DELETE FROM vault.secrets WHERE name = 'push_vapid'");
  const first = await admin.rpc('push_vapid_init', { p_key: { publicKey: 'one', privateKey: { d: 's' } } });
  assert.equal(first.data.publicKey, 'one');
  assert.equal((await admin.rpc('push_vapid_init', { p_key: { publicKey: 'two' } })).data.publicKey, 'one');
  assert.equal((await (await as(T('mun.desk'))).rpc('push_public_key')).data, 'one');
  assert.equal((await (await as(T('nobody'))).rpc('push_public_key')).data, null);
  sql("DELETE FROM vault.secrets WHERE name = 'push_vapid'");
});

test('first one at once, the next ones grouped after 10 minutes', async () => {
  await save(await as(T('owner')), 'owner', ['mun_messages']);
  await contact(1);
  assert.deepEqual((await claim()).map(d => [d.topic, d.n, d.endpoint]), [['mun_messages', 1, at('owner')]]);
  assert.deepEqual(await claim(), [], 'never twice');
  await contact(2); await contact(3);
  assert.deepEqual(await claim(), [], 'too soon');
  sql("UPDATE push_queue SET last_sent_at = now() - interval '11 minutes'");
  assert.deepEqual((await claim()).map(d => d.n), [2]);
});

test('nothing piles up while nobody listens', async () => {
  await contact(1);
  await save(await as(T('owner')), 'owner', ['mun_messages']);
  assert.deepEqual(await claim(), []);
});

test('someone who lost the level, or was switched off, gets nothing', async () => {
  await save(await as(T('mun.lead')), 'lead', ['mun_messages']);
  await save(await as(T('mun.academics')), 'acad', ['mun_messages']);
  await save(await as(T('mun.desk')), 'desk', ['mun_messages']); // asked for a topic it may not have
  sql(`UPDATE admin_users SET is_active = false WHERE email = '${T('mun.academics')}'`);
  await contact(1);
  assert.deepEqual((await claim()).map(d => d.endpoint), [at('lead')]);
  sql(`UPDATE admin_users SET is_active = true WHERE email = '${T('mun.academics')}'`);
});

test('a phone that changes hands follows the person signed in now', async () => {
  await save(await as(T('mun.lead')), 'shared', ['mun_messages']);
  await save(await as(T('vibe.lead')), 'shared', ['vibe']);
  assert.equal(sql('SELECT user_id FROM push_subscriptions'), ids[T('vibe.lead')]);
  await contact(1);
  assert.deepEqual(await claim(), []);
});

test('each table goes to its own topic', async () => {
  await save(await as(T('owner')), 'owner', TOPICS.map(t => t.id));
  sql(`SET session_replication_role = replica; UPDATE telegram_sender SET enabled = true, stop_reason = NULL; SET session_replication_role = DEFAULT;
    INSERT INTO telegram_sender (id, enabled) VALUES (1, true) ON CONFLICT (id) DO NOTHING;
    UPDATE telegram_sender SET enabled = false;`);
  assert.deepEqual(await claim(), [], 'switched off by hand: no notification');
  sql(`UPDATE telegram_sender SET enabled = true; UPDATE telegram_sender SET enabled = false, stop_reason = 'PEER_FLOOD';
    ALTER TABLE applications DISABLE TRIGGER USER; ALTER TABLE applications ENABLE TRIGGER push_note;
    INSERT INTO applications (full_name, email, application_type) VALUES ('A', 'pa@test.local', 'delegate'), ('B', 'pb@test.local', 'chair');
    DELETE FROM applications WHERE email IN ('pa@test.local', 'pb@test.local');
    ALTER TABLE applications ENABLE TRIGGER USER;`);
  const F = await fixtures0;
  const r = await (await as(T('solo'))).rpc('apply_to_round', { p_round_id: F.vibeRound, p_team_name: 'Solo', p_answers: { idea: 'An idea', why: 'Because', skills: 'Code', laptop: 'Some of us do' },
    p_profile: { full_name: 'Solo', phone: '+998900000000', school: 'S', grade: '10', city: 'Fergana' } });
  assert.ifError(r.error);
  assert.deepEqual((await claim()).map(d => d.topic).sort(), ['mun_chairs', 'mun_delegates', 'telegram', 'vibe']);
});

test('a broken notification never blocks a message', async () => {
  await save(await as(T('owner')), 'owner', ['mun_messages']);
  sql('ALTER TABLE push_queue RENAME TO push_queue_gone');
  try { await contact(1); } finally { sql('ALTER TABLE push_queue_gone RENAME TO push_queue'); }
  assert.equal(sql('SELECT count(*) FROM contact_messages'), '1');
});

test('media work sent for review: Owners hear, nobody else, and older devices with everything on get the topic', async () => {
  const all = TOPICS.map(t => t.id);
  await save(await as(T('owner')), 'owner', all.filter(t => t !== 'media'));
  await save(await as(T('owner')), 'picky', ['mun_messages']);
  await save(await as(T('mun.lead')), 'lead', all);
  sql(readFileSync(new URL('../apps/mun/supabase/migrations/092_media_push_owners.sql', import.meta.url), 'utf8'));
  sql(`DELETE FROM media_tasks; DELETE FROM media_people;
    WITH p AS (INSERT INTO media_people (email, name, level) VALUES ('mate@test.local', 'Secret Name', 'member') RETURNING id),
         t AS (INSERT INTO media_tasks (title, project, assignee, deadline, status, given_by) SELECT 'Reel', 'mun', id, '2099-01-01', 'submitted', 'Olim' FROM p RETURNING id)
    INSERT INTO media_versions (task_id, n, made_by) SELECT id, g, 'Secret Name' FROM t, generate_series(1, 2) g;`);
  const due = await claim();
  assert.deepEqual(due.map(d => [d.topic, d.n, d.endpoint]), [['media', 2, at('owner')]]);
  const said = JSON.parse(message('media', 2));
  assert.deepEqual([said.title, said.body, said.url], ['Turon media', '2 new pieces of work to review', '/media-tasks']);
  sql('UPDATE media_versions SET review = $$changes$$ WHERE n = 1');
  assert.deepEqual(await claim(), [], 'a review is not new work');
  sql('DELETE FROM media_tasks; DELETE FROM media_people;');
});
