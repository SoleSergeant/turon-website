// Who can see and do what, per role, against the LOCAL copy of the turon-one schema.
// Source of truth: apps/mun/docs/ADMIN_V2_SPEC.md section 1 (the "Admin levels" sheet).
// Run: node --test e2e/permissions.test.mjs   (see e2e/README.md for setup)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { as, sql, sqlRaw, ids, STAFF } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';

const EVERYONE = [...STAFF.map((s) => s[0]), 'chair@test.local', 'delegate1@test.local', 'captain@test.local',
  'mate1@test.local', 'debater1@test.local', 'volunteer@test.local', 'nobody@test.local', null];
const who = (e) => e || 'anonymous';
const F = {}; // fixture ids

async function ok(email, fn) {
  const c = await as(email);
  const { error, data } = await fn(c);
  return { ok: !error, error, data };
}
async function count(email, table, filter) {
  const c = await as(email);
  let q = c.from(table).select('*', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count: n, error } = await q;
  return error ? -1 : n;
}

before(async () => { Object.assign(F, await fixtures()); });

// ── Who sees rows in each table ────────────────────────────────────────
const SEES = {
  applications: ['owner', 'mun.lead', 'mun.academics', 'mun.logistics', 'mun.desk', 'chair', 'delegate1'],
  contact_messages: ['owner', 'mun.lead', 'mun.academics'],
  volunteer_applications: ['owner', 'mun.lead', 'mun.academics', 'mun.logistics', 'mun.desk', 'volunteer'],
  debate_registrations: ['owner', 'debate.lead', 'debate.reviewer', 'debater1'],
  program_applications: ['owner', 'vibe.lead', 'vibe.reviewer', 'research.lead', 'research.reviewer'],
  program_members: ['owner', 'vibe.lead', 'vibe.reviewer', 'research.lead', 'research.reviewer', 'captain', 'mate1'],
  telegram_templates: ['owner'],
  activity_log: ['owner'],
  debate_teams: ['owner', 'debate.lead', 'debate.reviewer', 'debate.judge', 'debate.judge2'],
};
const short = (e) => (e ? e.replace('@test.local', '') : 'anonymous');
for (const [table, allowed] of Object.entries(SEES)) {
  for (const email of EVERYONE) {
    const yes = allowed.includes(short(email));
    test(`${table}: ${who(email)} ${yes ? 'sees rows' : 'sees nothing'}`, async () => {
      const n = await count(email, table);
      if (yes) assert.ok(n > 0, `expected rows, got ${n}`);
      else assert.ok(n <= 0, `expected nothing, got ${n} rows`);
    });
  }
}

test('chair sees only their own committee delegates', async () => {
  const c = await as('chair@test.local');
  const { data } = await c.from('applications').select('id');
  assert.deepEqual(data.map((x) => x.id), [F.app1]);
});

test('Vibe and Research staff only see their own project', async () => {
  for (const [email, project] of [['vibe.reviewer@test.local', 'vibe'], ['research.reviewer@test.local', 'research']]) {
    const { data } = await (await as(email)).from('program_applications').select('project');
    assert.ok(data.length > 0 && data.every((x) => x.project === project), `${email}: ${JSON.stringify(data)}`);
  }
});

test('team members see only their own member row (no teammate contact details)', async () => {
  const { data } = await (await as('mate1@test.local')).from('program_members').select('email, phone, user_id');
  assert.equal(data.length, 1);
  assert.equal(data[0].user_id, ids['mate1@test.local']);
});

test('my_program_applications: no admin notes, teammates without contact details', async () => {
  const { data, error } = await (await as('mate1@test.local')).rpc('my_program_applications', { p_project: 'vibe' });
  assert.ifError(error);
  assert.equal(data.length, 1);
  const app = data[0];
  assert.equal(app.admin_notes, undefined);
  assert.equal(app.join_code, F.code);
  const captain = app.members.find((m) => m.is_captain);
  assert.equal(captain.phone, undefined);
  assert.equal(captain.email, undefined);
  const me = app.members.find((m) => m.is_me);
  assert.equal(me.phone, '+998905556677');
});

// ── Admin accounts ─────────────────────────────────────────────────────
test('admin_memberships: a lead sees their project only, others see their own row', async () => {
  const lead = await (await as('vibe.lead@test.local')).from('admin_memberships').select('project');
  assert.ok(lead.data.length >= 3 && lead.data.every((m) => m.project === 'vibe'), JSON.stringify(lead.data));
  const desk = await (await as('mun.desk@test.local')).from('admin_memberships').select('email');
  assert.deepEqual(desk.data.map((m) => m.email), ['mun.desk@test.local']);
  const own = await (await as('owner@test.local')).from('admin_memberships').select('id');
  assert.equal(own.data.length, STAFF.length);
});

const addCases = [
  // who, [email, project, role], allowed
  ['owner', ['new.lead@test.local', 'vibe', 'lead'], true],
  ['owner', ['new.owner@test.local', 'all', 'owner'], true],
  ['vibe.lead', ['new.vrev@test.local', 'vibe', 'reviewer'], true],
  ['vibe.lead', ['new.vdesk@test.local', 'vibe', 'desk'], true],
  ['vibe.lead', ['new.vlead@test.local', 'vibe', 'lead'], false],
  ['vibe.lead', ['new.drev@test.local', 'debate', 'reviewer'], false],
  ['debate.lead', ['new.judge@test.local', 'debate', 'judge'], false],
  ['debate.lead', ['new.ddesk@test.local', 'debate', 'desk'], true],
  ['mun.lead', ['new.acad@test.local', 'mun', 'academics'], false],
  ['mun.lead', ['new.mdesk@test.local', 'mun', 'desk'], true],
  ['research.lead', ['new.rrev@test.local', 'research', 'reviewer'], true],
  ['vibe.reviewer', ['new.x@test.local', 'vibe', 'desk'], false],
  ['mun.academics', ['new.y@test.local', 'mun', 'desk'], false],
  ['owner', ['new.bad@test.local', 'research', 'desk'], false],
];
for (const [by, [email, project, role], allowed] of addCases) {
  test(`add_admin_membership: ${by} ${allowed ? 'can' : 'cannot'} add ${project} ${role}`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('add_admin_membership', { p_email: email, p_full_name: 'New Person', p_project: project, p_role: role }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

test('remove_admin_membership: lead removes desk in own project, not elsewhere; last owner stays', async () => {
  const id = (email, p, r) => sql(`SELECT id FROM admin_memberships WHERE email='${email}' AND project='${p}' AND role='${r}'`);
  let r = await ok('mun.lead@test.local', (c) => c.rpc('remove_admin_membership', { p_id: id('vibe.desk@test.local', 'vibe', 'desk') }));
  assert.equal(r.ok, false);
  r = await ok('vibe.lead@test.local', (c) => c.rpc('remove_admin_membership', { p_id: id('vibe.lead@test.local', 'vibe', 'lead') }));
  assert.equal(r.ok, false, 'a lead cannot remove a lead');
  const tmp = sql(`INSERT INTO admin_users (email, full_name, role, password_hash) VALUES ('tmp.desk@test.local','Tmp','staff','existing_user');
                   INSERT INTO admin_memberships (email, project, role) VALUES ('tmp.desk@test.local','vibe','desk') RETURNING id`);
  r = await ok('vibe.lead@test.local', (c) => c.rpc('remove_admin_membership', { p_id: tmp }));
  assert.equal(r.ok, true, r.error?.message);
  // Only one active owner left once the extra owner from addCases is gone.
  sql(`DELETE FROM admin_memberships WHERE email = 'new.owner@test.local'`);
  r = await ok('owner@test.local', (c) => c.rpc('remove_admin_membership', { p_id: id('owner@test.local', 'all', 'owner') }));
  assert.equal(r.ok, false);
  assert.match(r.error.message, /last owner/);
});

test('admin_users: a lead cannot make themselves owner by writing tables directly', async () => {
  const c = await as('vibe.lead@test.local');
  const ins = await c.from('admin_memberships').insert({ email: 'vibe.lead@test.local', project: 'all', role: 'owner' });
  assert.ok(ins.error, 'insert into admin_memberships must fail');
  const upd = await c.from('admin_users').update({ role: 'sg' }).eq('email', 'vibe.lead@test.local').select();
  assert.ok(upd.error || upd.data.length === 0, 'update of own admin_users row must not apply');
});

// ── Vibe / Research staff actions ──────────────────────────────────────
const decide = [
  ['owner', 'vibeApp', true], ['vibe.lead', 'vibeApp', true], ['vibe.reviewer', 'vibeApp', true],
  ['vibe.desk', 'vibeApp', false], ['research.reviewer', 'vibeApp', false], ['mun.lead', 'vibeApp', false],
  ['captain', 'vibeApp', false], ['research.reviewer', 'researchApp', true], ['vibe.lead', 'researchApp', false],
];
for (const [by, app, allowed] of decide) {
  test(`decide_program_application: ${by} ${allowed ? 'can' : 'cannot'} decide the ${app}`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('decide_program_application', { p_id: F[app], p_status: null, p_note: `note by ${by}` }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

for (const [by, allowed] of [['owner', true], ['vibe.lead', true], ['vibe.reviewer', false], ['vibe.desk', false], ['mun.lead', false]]) {
  test(`set_vibe_status: ${by} ${allowed ? 'can' : 'cannot'} switch the status`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('set_vibe_status', { p_status: 'open' }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

for (const [by, allowed] of [['owner', true], ['debate.lead', true], ['debate.reviewer', false], ['debate.judge', false], ['debate.desk', false], ['vibe.lead', false], ['mun.lead', false], ['debater1', false]]) {
  test(`set_debate_registration: ${by} ${allowed ? 'can' : 'cannot'} open/close Debate registration`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('set_debate_registration', { p_open: true, p_deadline: null }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

for (const [by, allowed] of [['owner', true], ['vibe.lead', true], ['vibe.reviewer', false], ['research.lead', false]]) {
  test(`update_program_round (vibe dates): ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('update_program_round', {
      p_round_id: F.vibeRound, p_opens_at: new Date(Date.now() - 864e5).toISOString(),
      p_closes_at: new Date(Date.now() + 7 * 864e5).toISOString(), p_questions: null, p_team_max: null }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

for (const [by, allowed] of [['vibe.lead', false], ['research.lead', false], ['mun.lead', false]]) {
  test(`start_program_round: ${by} cannot start a new round`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('start_program_round', { p_project: 'vibe', p_name: 'Vibe 2028', p_team_max: 4 }));
    assert.equal(r.ok, allowed);
  });
}

for (const [by, allowed] of [['owner', true], ['vibe.lead', false], ['vibe.reviewer', false]]) {
  test(`mark_program_decision_emailed: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('mark_program_decision_emailed', { p_ids: [F.vibeApp] }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

test('program check-in list: desk sees names only; reviewer and other projects are refused', async () => {
  sql(`UPDATE program_applications SET status = 'accepted' WHERE id = '${F.vibeApp}'`);
  const desk = await ok('vibe.desk@test.local', (c) => c.rpc('program_checkin_list', { p_round_id: F.vibeRound }));
  assert.ifError(desk.error);
  assert.equal(desk.data.length, 2);
  assert.deepEqual(Object.keys(desk.data[0]).sort(), ['application_id', 'checked_in_at', 'full_name', 'is_captain', 'member_id', 'status', 'team_name']);
  for (const by of ['vibe.reviewer', 'mun.desk', 'debate.desk']) {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('program_checkin_list', { p_round_id: F.vibeRound }));
    assert.equal(r.ok, false, by);
  }
  const member = desk.data[0].member_id;
  let r = await ok('vibe.desk@test.local', (c) => c.rpc('set_program_check_in', { p_member_id: member, p_checked: true }));
  assert.ifError(r.error);
  r = await ok('mun.desk@test.local', (c) => c.rpc('set_program_check_in', { p_member_id: member, p_checked: false }));
  assert.equal(r.ok, false);
  sql(`UPDATE program_applications SET status = 'pending' WHERE id = '${F.vibeApp}'`);
});

// ── Website text, Telegram, seasons: owners only ───────────────────────
for (const by of ['owner', 'vibe.lead', 'mun.lead', 'debate.lead', 'mun.academics']) {
  const allowed = by === 'owner';
  test(`site_content write: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('site_content').upsert({ key: 'homepage', value: { by } }).select('key, value, updated_at');
    assert.equal(!error && data.length === 1, allowed, error?.message);
  });
  test(`telegram_outbox/templates write: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('telegram_templates').insert({ name: `T ${by}`, body: 'x' }).select();
    assert.equal(!error && data.length === 1, allowed, error?.message);
  });
  test(`start_new_season: ${by} ${allowed ? 'can' : 'cannot'} (checked without running it)`, async () => {
    if (allowed) return; // running it for real is covered by the lifecycle tests
    const r = await ok(`${by}@test.local`, (c) => c.rpc('start_new_season', { p_number: 99, p_name: 'Nope' }));
    assert.equal(r.ok, false);
  });
}

// ── MUN ────────────────────────────────────────────────────────────────
for (const [by, allowed] of [['owner', true], ['mun.lead', true], ['mun.academics', true], ['mun.logistics', false], ['mun.desk', false], ['vibe.lead', false]]) {
  test(`form_settings (MUN form and fees): ${by} ${allowed ? 'can' : 'cannot'} edit`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('form_settings').update({ closed_message: `by ${by}` }).eq('form_type', 'delegate').select();
    assert.equal(!error && data.length === 1, allowed, error?.message);
  });
}
for (const [by, allowed] of [['owner', true], ['mun.lead', true], ['mun.academics', true], ['mun.logistics', false], ['mun.desk', false], ['chair', false]]) {
  test(`applications accept/reject: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('applications').update({ notes: `by ${by}` }).eq('id', F.app2).select('id');
    assert.equal(!error && data.length === 1, allowed, error?.message);
  });
}
for (const [by, allowed] of [['owner', true], ['mun.lead', true], ['mun.logistics', true], ['mun.academics', false], ['mun.desk', false]]) {
  test(`volunteer applications decide: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('volunteer_applications').update({ admin_notes: `by ${by}` }).eq('email', 'volunteer@test.local').select('id');
    assert.equal(!error && data.length === 1, allowed, error?.message);
  });
}
for (const [by, kind, allowed] of [
  ['mun.desk', 'delegate', true], ['mun.logistics', 'delegate', true], ['debate.desk', 'delegate', false], ['vibe.desk', 'delegate', false],
  ['debate.desk', 'debater', true], ['debate.lead', 'debater', true], ['mun.desk', 'debater', false], ['debate.judge', 'debater', false],
]) {
  test(`set_check_in ${kind}: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const id = kind === 'delegate' ? F.app1 : F.reg1;
    const r = await ok(`${by}@test.local`, (c) => c.rpc('set_check_in', { p_kind: kind, p_id: id, p_checked: true }));
    assert.equal(r.ok, allowed, r.error?.message);
  });
}

// ── Debate ─────────────────────────────────────────────────────────────
for (const [by, allowed] of [['debate.lead', true], ['debate.desk', true], ['debate.judge', false], ['debate.reviewer', false], ['mun.desk', false]]) {
  test(`debate_checkin_list: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const r = await ok(`${by}@test.local`, (c) => c.rpc('debate_checkin_list'));
    assert.equal(r.ok, allowed, r.error?.message);
    if (allowed) {
      assert.ok(r.data.some((x) => x.kind === 'judge'), 'judges come from memberships');
      assert.ok(!('phone' in r.data[0]) && !('email' in r.data[0]));
    }
  });
}
for (const [by, allowed] of [['debate.lead', true], ['debate.judge', true], ['debate.reviewer', false], ['debate.desk', false]]) {
  test(`debate pairings (start a round): ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('debate_pairings').insert({ round: 1, a_id: F.reg1, b_id: F.reg2, position: Math.floor(Math.random() * 1e6) }).select('id');
    assert.equal(!error && data?.length === 1, allowed, error?.message);
  });
}
test('debate scores: a judge writes their own score, not someone else\'s', async () => {
  const c = await as('debate.judge@test.local');
  let r = await c.from('debate_scores').insert({ team_id: F.team, judge_id: ids['debate.judge@test.local'], scores: { a: 1 }, total: 1 }).select('id');
  assert.ifError(r.error);
  r = await c.from('debate_scores').insert({ team_id: F.team2, judge_id: ids['debate.judge2@test.local'], scores: { a: 1 }, total: 1 }).select('id');
  assert.ok(r.error, 'writing another judge\'s score must fail');
  const rev = await (await as('debate.reviewer@test.local')).from('debate_scores').insert({ team_id: F.team2, judge_id: ids['debate.reviewer@test.local'], scores: {}, total: 0 }).select('id');
  assert.ok(rev.error, 'reviewers do not score');
});
for (const [by, allowed] of [['debate.lead', true], ['debate.reviewer', true], ['debate.judge', false], ['debate.desk', false]]) {
  test(`debate registrations accept/reject: ${by} ${allowed ? 'can' : 'cannot'}`, async () => {
    const c = await as(`${by}@test.local`);
    const { data, error } = await c.from('debate_registrations').update({ admin_notes: `by ${by}` }).eq('id', F.reg1).select('id');
    assert.equal(!error && data?.length === 1, allowed, error?.message);
  });
}
test('debater cannot approve their own registration', async () => {
  const c = await as('debater1@test.local');
  sqlRaw(`UPDATE debate_registrations SET status = 'pending' WHERE id = '${F.reg1}'`);
  await c.from('debate_registrations').update({ status: 'approved', admin_notes: 'self' }).eq('id', F.reg1);
  assert.equal(sql(`SELECT status || '|' || coalesce(admin_notes,'') FROM debate_registrations WHERE id = '${F.reg1}'`).split('|')[0], 'pending');
  sqlRaw(`UPDATE debate_registrations SET status = 'approved' WHERE id = '${F.reg1}'`);
});

// ── Anonymous visitors ─────────────────────────────────────────────────
test('anonymous: reads public tables, cannot call staff or applicant functions', async () => {
  const c = await as(null);
  for (const t of ['program_rounds', 'committees', 'seasons']) {
    const { error } = await c.from(t).select('*').limit(1);
    assert.ifError(error);
  }
  // Site text is public, but not who edited it (078_privacy_and_form_limits).
  assert.ifError((await c.from('site_content').select('key, value, updated_at').limit(1)).error);
  assert.ok((await c.from('site_content').select('updated_by').limit(1)).error, 'updated_by must not be readable');
  for (const [fn, args] of [
    ['apply_to_round', { p_round_id: F.vibeRound, p_team_name: 'x', p_answers: {}, p_profile: {} }],
    ['decide_program_application', { p_id: F.vibeApp, p_status: 'accepted', p_note: null }],
    ['list_admin_memberships', {}], ['set_vibe_status', { p_status: 'open' }], ['debate_checkin_list', {}],
    ['my_program_applications', { p_project: 'vibe' }],
  ]) {
    const { error } = await c.rpc(fn, args);
    assert.ok(error, `${fn} must be refused for anonymous visitors`);
  }
  const { error } = await c.from('program_applications').select('id').limit(1);
  assert.ok(error, 'program_applications not readable by anon');
});

// ── 078: who edited the site text, form limits ─────────────────────────
test('site_content_editors: admins see the editor, others are refused', async () => {
  sqlRaw(`INSERT INTO site_content (key, value) VALUES ('e2e_editors', '{}') ON CONFLICT (key) DO NOTHING`);
  sqlRaw(`UPDATE site_content SET updated_by = 'someone@test.local' WHERE key = 'e2e_editors'`);
  const owner = await as('owner@test.local');
  const r = await owner.rpc('site_content_editors');
  assert.ifError(r.error);
  assert.ok(r.data.some((e) => e.key === 'e2e_editors'));
  assert.ok((await (await as(null)).rpc('site_content_editors')).error, 'anon refused');
  const applicant = await as('debater1@test.local');
  const a = await applicant.rpc('site_content_editors');
  assert.ok(a.error || a.data.length === 0, 'non-admins get nothing');
  sqlRaw(`DELETE FROM site_content WHERE key = 'e2e_editors'`);
});

test('contact form: size limits and 3 messages per address per hour', async () => {
  const c = await as(null);
  const send = (email, message = 'Hello') =>
    c.from('contact_messages').insert({ full_name: 'Visitor', email, subject: 'Hi', message });
  for (let i = 0; i < 3; i++) assert.ifError((await send('visitor@test.local')).error);
  const fourth = await send('visitor@test.local');
  assert.match(fourth.error?.message ?? '', /Too many messages/);
  assert.ok((await send('other@test.local', 'x'.repeat(6000))).error, 'message over 5000 characters refused');
  assert.ok((await send('not-an-email')).error, 'bad email refused');
  assert.ifError((await send('other@test.local')).error);
  sqlRaw(`DELETE FROM contact_messages`);
});

test('newsletter: bad emails refused', async () => {
  const c = await as(null);
  assert.ifError((await c.from('newsletter_subscribers').insert({ email: 'reader@test.local' })).error);
  assert.ok((await c.from('newsletter_subscribers').insert({ email: 'nope' })).error);
  sqlRaw(`DELETE FROM newsletter_subscribers`);
});
