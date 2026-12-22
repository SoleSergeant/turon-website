// The security fixes of 086_security_hardening.sql, against the LOCAL database.
// Each test repeats something that worked before that migration (December 2026 audit).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { as, sql, sqlRaw, ids, API, ANON, PASSWORD } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { totp } from './lib/totp.mjs';

const { createClient } = createRequire(new URL('../apps/mun/package.json', import.meta.url))('@supabase/supabase-js');
const F = {};
const RUN = Date.now(); // stored files outlive resetDb(), so names are new every run
before(async () => {
  Object.assign(F, await fixtures());
});
const T = (n) => `${n}@test.local`;

// ── Debate registrations ───────────────────────────────────────────────
test('a pending debater cannot set check-in, contacted or email', async () => {
  sqlRaw(`UPDATE debate_registrations SET status = 'pending' WHERE id = '${F.reg1}'`);
  const now = new Date().toISOString();
  await (await as(T('debater1'))).from('debate_registrations')
    .update({ checked_in_at: now, contacted_at: now, email: T('debater4'), city: 'Fergana' }).eq('id', F.reg1);
  assert.equal(sql(`SELECT email || '|' || (checked_in_at IS NULL) || '|' || (contacted_at IS NULL) || '|' || city FROM debate_registrations WHERE id = '${F.reg1}'`),
    `${T('debater1')}|true|true|Fergana`);
  sqlRaw(`UPDATE debate_registrations SET status = 'approved' WHERE id = '${F.reg1}'`);
});

test('a new registration gets the account email and no check-in', async () => {
  sql(`INSERT INTO site_content (key, value) VALUES ('debate', '{"registration_open": true}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  const r = await (await as(T('debater3'))).from('debate_registrations').insert({
    user_id: ids[T('debater3')], full_name: 'Three', email: T('debater4'), phone: '+998900000013', institution: 'S', agreed_to_rules: true, checked_in_at: new Date().toISOString(),
  });
  assert.ifError(r.error);
  assert.equal(sql(`SELECT email || '|' || (checked_in_at IS NULL) FROM debate_registrations WHERE user_id = '${ids[T('debater3')]}'`), `${T('debater3')}|true`);
});

test('the check-in desk can still check a debater in and out', async () => {
  const desk = await as(T('debate.desk'));
  assert.ifError((await desk.rpc('set_check_in', { p_kind: 'debater', p_id: F.reg1, p_checked: true })).error);
  assert.equal(sql(`SELECT checked_in_at IS NOT NULL FROM debate_registrations WHERE id = '${F.reg1}'`), 't');
});

test('saving history never overwrites a row that belongs to another account', async () => {
  sqlRaw(`INSERT INTO participations (email, full_name, event, role, award, attended, user_id)
          VALUES ('${T('debater2')}', 'Victim Name', 'Cup', 'debater', 'Best Speaker', true, '${ids[T('debater4')]}')`);
  const r = await (await as(T('owner'))).rpc('record_debate_history', { p_event: 'Cup' });
  assert.ifError(r.error);
  assert.equal(sql(`SELECT full_name || '|' || award FROM participations WHERE email = '${T('debater2')}' AND event = 'Cup'`), 'Victim Name|Best Speaker');
  assert.equal(sql(`SELECT count(*) FROM participations WHERE email = '${T('debater1')}' AND event = 'Cup'`), '1');
});

// ── Admin accounts ─────────────────────────────────────────────────────
test('only an owner changes an admin email, so memberships cannot be moved', async () => {
  sql(`INSERT INTO admin_memberships (email, project, role) VALUES ('${T('chair')}', 'debate', 'lead')`);
  const ac = await as(T('mun.academics'));
  const r = await ac.from('admin_users').update({ email: T('nobody') }).eq('email', T('chair')).select('email');
  assert.ok(r.error, 'must be refused');
  assert.equal(sql(`SELECT count(*) FROM admin_memberships WHERE email = '${T('nobody')}'`), '0');
  assert.ok((await ac.from('admin_users').delete().eq('email', T('chair')).select('email')).error, 'deleting would drop the other role');
  assert.ok((await ac.from('admin_users').update({ is_active: false }).eq('email', T('chair')).select('email')).error, 'switching off would too');
  assert.ifError((await ac.from('admin_users').update({ full_name: 'Chara C.' }).eq('email', T('chair')).select('email')).error);
  sql(`DELETE FROM admin_memberships WHERE email = '${T('chair')}'`);
  const o = await (await as(T('owner'))).from('admin_users').update({ email: T('cochair') }).eq('email', T('chair')).select('email');
  assert.equal(o.data?.length, 1, o.error?.message);
  sql(`UPDATE admin_users SET email = '${T('chair')}' WHERE email = '${T('cochair')}'`);
});

for (const [by, sees] of [['owner', 'all'], ['mun.lead', 'all'], ['debate.lead', 'all'], ['mun.academics', 'chairs'], ['mun.desk', 'self'], ['mun.logistics', 'self'], ['debate.judge', 'self'], ['chair', 'self']]) {
  test(`admin list: ${by} sees ${sees}`, async () => {
    const { data } = await (await as(T(by))).from('admin_users').select('email, role');
    const others = data.filter((x) => x.email !== T(by));
    assert.ok(data.some((x) => x.email === T(by)), 'own row');
    if (sees === 'all') assert.ok(others.length > 10);
    if (sees === 'self') assert.equal(others.length, 0);
    if (sees === 'chairs') assert.ok(others.length > 0 && others.every((x) => ['chair', 'co_chair'].includes(x.role)));
  });
}

// ── MUN Desk and Logistics ─────────────────────────────────────────────
for (const by of ['mun.desk', 'mun.logistics']) {
  test(`${by} gets a check-in list without contact details, and no applications`, async () => {
    const c = await as(T(by));
    assert.equal((await c.from('applications').select('id')).data.length, 0);
    assert.equal((await c.from('participations').select('id')).data.length, 0);
    const { data, error } = await c.rpc('mun_checkin_list');
    assert.ifError(error);
    assert.deepEqual([...new Set(data.map((x) => x.kind))].sort(), ['chair', 'delegate']);
    assert.deepEqual(Object.keys(data[0]).sort(), ['checked_in_at', 'committee_id', 'country', 'full_name', 'id', 'kind', 'payment_status', 'role']);
  });
}
test('MUN desk does not see volunteer applications', async () => {
  assert.equal((await (await as(T('mun.desk'))).from('volunteer_applications').select('id')).data.length, 0);
});
test('overview counts: logistics yes, desk no; no names in it', async () => {
  const r = await (await as(T('mun.logistics'))).rpc('mun_application_stats');
  assert.ifError(r.error);
  assert.equal(r.data.length, 2);
  assert.ok(!('full_name' in r.data[0]) && !('email' in r.data[0]));
  assert.ok((await (await as(T('mun.desk'))).rpc('mun_application_stats')).error);
});
test('check-in list is refused for other projects and applicants', async () => {
  for (const by of ['debate.desk', 'vibe.desk', 'delegate1', 'chair']) assert.ok((await (await as(T(by))).rpc('mun_checkin_list')).error, by);
});

// ── Name on an application ─────────────────────────────────────────────
test('a delegate changes their name while pending, not after a decision', async () => {
  const c = await as(T('delegate1'));
  assert.ok((await c.rpc('update_own_application_name', { p_full_name: 'Someone Else' })).error);
  assert.equal(sql(`SELECT full_name FROM applications WHERE id = '${F.app1}'`), 'Delia One');
  sqlRaw(`UPDATE applications SET status = 'pending' WHERE id = '${F.app1}'`);
  assert.ifError((await c.rpc('update_own_application_name', { p_full_name: 'Delia Uno' })).error);
  assert.equal(sql(`SELECT full_name FROM applications WHERE id = '${F.app1}'`), 'Delia Uno');
  sqlRaw(`UPDATE applications SET status = 'approved' WHERE id = '${F.app1}'`);
});

// ── Files ──────────────────────────────────────────────────────────────
const file = (type, body = 'x') => new Blob([body], { type });
test('uploads: only images and documents, only in the known folders', async () => {
  const c = (await as(T('delegate1'))).storage.from('applications');
  for (const [name, type] of [['a.html', 'text/html'], ['a.svg', 'image/svg+xml'], ['a.exe', 'application/x-msdownload']]) {
    assert.ok((await c.upload(`photos/${RUN}-${name}`, file(type))).error, `${type} must be refused`);
  }
  assert.ok((await c.upload('flags/fake.png', file('image/png'))).error, 'other folders are refused');
  assert.ifError((await c.upload(`photos/one-${RUN}.png`, file('image/png'), { upsert: false })).error);
});
test('application files are private: no public link; the owner and academic staff get a short-lived one', async () => {
  const path = `position_papers/paper-${RUN}.pdf`;
  const mine = await as(T('delegate1'));
  assert.ifError((await mine.storage.from('applications').upload(path, file('application/pdf'))).error);
  sqlRaw(`INSERT INTO position_papers (application_id, committee_id, file_url, status) VALUES ('${F.app1}', '${F.committee}', '${path}', 'submitted')`);
  assert.notEqual((await fetch(`${API}/storage/v1/object/public/applications/${path}`)).status, 200);
  for (const [by, may] of [['delegate1', true], ['mun.academics', true], ['chair', true], ['mun.desk', false], ['mun.logistics', false], ['delegate2', false], ['debate.lead', false]]) {
    const r = await (await as(T(by))).storage.from('applications').createSignedUrl(path, 60);
    assert.equal(!r.error, may, `${by}: ${r.error?.message}`);
  }
  assert.ok((await (await as(T('chair'))).storage.from('applications').createSignedUrl(`photos/one-${RUN}.png`, 60)).error, 'a chair reads papers, not photos');
  await (await as(T('mun.desk'))).storage.from('applications').remove([path]);
  assert.ifError((await mine.storage.from('applications').createSignedUrl(path, 60)).error);
});
test('public image buckets accept images only from staff', async () => {
  const c = (await as(T('mun.academics'))).storage;
  assert.ok((await c.from('committees').upload('flags/x.html', file('text/html'))).error);
  assert.ifError((await c.from('committees').upload('flags/x.png', file('image/png'), { upsert: true })).error);
  assert.ok((await c.from('resources').upload('resources/x.html', file('text/html'))).error);
  assert.ifError((await c.from('resources').upload('resources/x.pdf', file('application/pdf'), { upsert: true })).error);
});

// ── Contact form ───────────────────────────────────────────────────────
test('one visitor is stopped after 10 messages an hour; others can still write', async () => {
  sql('DELETE FROM contact_messages; DELETE FROM contact_rate');
  const visitor = (ip) => createClient(API, ANON, { auth: { persistSession: false }, global: { headers: { 'cf-connecting-ip': ip } } });
  const send = (ip, n) => visitor(ip).from('contact_messages').insert({ full_name: 'x', email: `v${ip}-${n}@test.local`, message: 'hi' });
  for (let i = 0; i < 10; i++) assert.ifError((await send('203.0.113.1', i)).error);
  assert.ok((await send('203.0.113.1', 11)).error);
  assert.ifError((await send('203.0.113.2', 1)).error);
  assert.equal(sql(`SELECT count(*) FROM contact_rate WHERE visitor LIKE '%203.0%'`), '0', 'the address itself is not stored');
  assert.ok((await visitor('x').from('contact_rate').select('*')).error);
});

// ── Email ──────────────────────────────────────────────────────────────
test('staff may email only people in their project; owners anyone', async () => {
  sql(`INSERT INTO contact_messages (full_name, email, message) VALUES ('Guest', 'guest@test.local', 'Hello')`);
  const all = ['stranger@example.com', T('delegate1'), T('debater1'), T('volunteer'), 'guest@test.local'];
  const allowed = async (by, kind) => {
    const { data, error } = await (await as(T(by))).rpc('allowed_email_recipients', { p_kind: kind, p_emails: all });
    return error ? 'refused' : data.map((x) => x.email ?? x).sort();
  };
  assert.deepEqual(await allowed('owner', 'custom'), [...all].sort());
  assert.deepEqual(await allowed('mun.academics', 'custom'), [T('delegate1')]);
  assert.deepEqual(await allowed('mun.logistics', 'custom'), [T('delegate1'), T('volunteer')]);
  assert.deepEqual(await allowed('debate.reviewer', 'custom'), [T('debater1')]);
  assert.deepEqual(await allowed('mun.academics', 'message_reply'), ['guest@test.local']);
  assert.deepEqual(await allowed('mun.desk', 'custom'), []);
  assert.deepEqual(await allowed('delegate1', 'custom'), []);
});
test('daily email allowance counts what was sent', async () => {
  sql(`INSERT INTO activity_log (actor_email, action, entity, summary, details) VALUES ('${T('mun.academics')}', 'email_sent', 'email', 'x', '{"recipients":["a@b.c","d@e.f"]}')`);
  assert.equal((await (await as(T('mun.academics'))).rpc('email_allowance_left')).data, 298);
  assert.equal((await (await as(T('owner'))).rpc('email_allowance_left')).data, null);
});

// ── Two-step sign-in ───────────────────────────────────────────────────
test('once two-step is on, a password alone gives no admin access; the code does', async () => {
  const fresh = async () => {
    const c = createClient(API, ANON, { auth: { persistSession: false } });
    assert.ifError((await c.auth.signInWithPassword({ email: T('vibe.lead'), password: PASSWORD })).error);
    return c;
  };
  const role = async (c) => (await c.rpc('has_project_role', { p_project: 'vibe', p_roles: ['lead'] })).data;
  const a = await fresh();
  assert.equal(await role(a), true, 'not set up yet: works as before');
  const en = await a.auth.mfa.enroll({ factorType: 'totp' });
  assert.ifError(en.error);
  assert.equal(await role(await fresh()), true, 'started but not confirmed: still works');
  const code = totp(en.data.totp.secret);
  assert.ifError((await a.auth.mfa.challengeAndVerify({ factorId: en.data.id, code })).error);
  assert.equal(await role(a), true);
  const b = await fresh();
  assert.equal(await role(b), false, 'password only');
  assert.equal((await b.rpc('two_step_ok')).data, false);
  assert.equal((await b.from('program_applications').select('id')).data?.length ?? 0, 0);
  assert.ok((await b.rpc('add_admin_membership', { p_email: 'x@test.local', p_full_name: 'X', p_project: 'vibe', p_role: 'desk' })).error);
  assert.ok((await b.rpc('my_memberships')).data.length > 0, 'the panel can still see that a code is needed');
});

// ── Position papers and program emails ─────────────────────────────────
test('a delegate cannot grade a paper, and cannot change or delete it once graded', async () => {
  const app = sql(`SELECT id FROM applications WHERE email = '${T('delegate1')}' LIMIT 1`);
  assert.ok(app, 'fixture: delegate1 has an application');
  sqlRaw(`DELETE FROM position_papers WHERE application_id = '${app}'`);
  const committee = sql('SELECT id FROM committees LIMIT 1');
  const me = await as(T('delegate1'));
  const ins = await me.from('position_papers').insert({ application_id: app, committee_id: committee, title: 'Mine', score: 100, chair_feedback: 'Great', status: 'approved' }).select('id').single();
  assert.ifError(ins.error);
  const row = () => sql(`SELECT title || '|' || coalesce(score::text, '-') || '|' || coalesce(chair_feedback, '-') || '|' || status FROM position_papers WHERE id = '${ins.data.id}'`);
  assert.equal(row(), 'Mine|-|-|submitted');
  assert.ifError((await me.from('position_papers').update({ title: 'Mine, v2' }).eq('id', ins.data.id)).error);
  assert.ifError((await (await as(T('owner'))).from('position_papers').update({ score: 60, chair_feedback: 'Fine' }).eq('id', ins.data.id)).error);
  assert.match((await me.from('position_papers').update({ title: 'Swapped' }).eq('id', ins.data.id)).error?.message ?? '', /reviewed/);
  assert.match((await me.from('position_papers').delete().eq('id', ins.data.id)).error?.message ?? '', /reviewed/);
  assert.equal(row(), 'Mine, v2|60|Fine|submitted');
});

test('a program application uses the account email, whatever was typed', () => {
  assert.equal(sql(`SELECT program_clean_profile('{"full_name":"A B","email":"someone@else.test"}'::jsonb, 'Me@Test.local') ->> 'email'`), 'me@test.local');
});

test('a delegate submits an uploaded paper by its path, but not a path from another application', async () => {
  const me = await as(T('delegate1'));
  sqlRaw(`DELETE FROM position_papers WHERE application_id = '${F.app1}'`);
  const paper = (file_url) => me.from('position_papers').insert({ application_id: F.app1, committee_id: F.committee, file_url, status: 'submitted' });
  assert.ok((await paper(`position_papers/${F.app2}_1.pdf`)).error, "someone else's file");
  assert.ok((await paper('javascript:alert(1)')).error, 'not a file');
  assert.ifError((await paper(`position_papers/${F.app1}_1.pdf`)).error);
});
