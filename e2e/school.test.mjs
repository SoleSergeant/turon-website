// The Research School's weeks, database level (migration 097): who reads and writes what.
// Run: node --test e2e/school.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { as, sql, seed } from './lib/db.mjs';
import { GROUP, LEADER, OTHER, app, roundId, school, teamId } from './lib/school.mjs';

const rpc = async (email, fn, args) => (await as(email)).rpc(fn, args);
const [A, B, C, D, E, F, G] = ['aziza', 'bobur', 'charos', 'davron', 'elyor', 'feruza', 'gulnoz'].map(x => `${x}@test.local`);
const LEAD = 'research.lead@test.local';
const save = (who, p) => rpc(who, 'research_save_part', { p_part: 'methods', p_body: 'We asked 64 students.', p_images: [], p_version: 0, p_send: false, ...p });
const say = (who, p) => rpc(who, 'research_comment', { p_team: teamId(1), p_part: 'methods', p_body: 'How did you ask them?', p_decision: 'comment', p_version: 1, ...p });
const part = (s, id = 'methods') => s.team.parts.find(p => p.part === id);
const fails = async (q, why, match) => { const { error } = await q; assert.ok(error, why); if (match) assert.match(error.message, match); };
before(async () => { await seed(); await school(); });

test('a student sees the week, their own team and nobody’s contact details', async () => {
  const { data, error } = await rpc(A, 'my_research_school');
  assert.ifError(error);
  assert.equal(data.week, 3);
  assert.equal(data.sessions.length, 8);
  assert.deepEqual(data.group, { name: 'Group Ipak', leader: 'Lola Leader' });
  assert.deepEqual(data.team.members.map(m => [m.name, m.is_me]), [['Aziza Karimova', true], ['Bobur Aliyev', false], ['Charos Umarova', false]]);
  assert.equal(data.files[0].title, 'The sample paper');
  assert.doesNotMatch(JSON.stringify(data), /@test\.local|School 12/);
  assert.equal((await rpc(E, 'my_research_school')).data.team, null);
  assert.equal((await rpc('nobody@test.local', 'my_research_school')).data, null);
  await fails(rpc(null, 'my_research_school'), 'visitors');
});

test('the group leader names who leads a part; then only that student writes it', async () => {
  const set = (who, p) => rpc(who, 'research_set_part_lead', { p_team: teamId(1), p_part: 'methods', p_application: app(A), ...p });
  for (const who of [A, 'research.reviewer@test.local', 'vibe.lead@test.local']) await fails(set(who), who);
  await fails(set(LEADER, { p_team: teamId(1, OTHER) }), 'another group');
  await fails(set(LEADER, { p_application: app(D) }), 'not in the team');
  await fails(set(LEADER, { p_part: 'question' }), 'shared part');
  assert.ifError((await set(LEADER)).error);
  await fails(save(B), 'a teammate', /leads this part/);
  const { data, error } = await save(A);
  assert.ifError(error);
  assert.deepEqual([part(data).body, part(data).version, part(data).status], ['We asked 64 students.', 1, 'draft']);
  assert.equal(part((await rpc(B, 'my_research_school')).data).body, 'We asked 64 students.', 'the team reads it');
  assert.equal((await rpc(D, 'my_research_school')).data.team.parts.length, 0, 'another team doesn’t');
});

test('saving: no lost text, no odd input, nobody without a team', async () => {
  await fails(save(A, { p_version: 0, p_body: 'old screen' }), 'an old version', /changed since you opened/);
  for (const p of [{ p_part: 'title' }, { p_part: null }, { p_body: 'x'.repeat(20001) }, { p_images: ['a.jpg'] }, { p_images: [`${teamId(2)}/${GROUP}.jpg`] }, { p_images: [null] }, { p_send: true, p_body: '  ' }]) {
    await fails(save(A, { p_version: 1, ...p }), JSON.stringify(p).slice(0, 60));
  }
  for (const who of [E, G, 'student@test.local', LEADER, LEAD]) await fails(save(who), who);
  assert.equal(part((await save(A, { p_version: 1 })).data).version, 1, 'the same text isn’t a new version');
  const [x, y] = await Promise.all([save(B, { p_part: 'question', p_body: 'One?' }), save(C, { p_part: 'question', p_body: 'Two?' })]);
  assert.equal([x, y].filter(r => r.error).length, 1, 'two teammates at once: one is told');
});

test('send → ask for a change → send again → looks good', async () => {
  await fails(say(LEADER, { p_decision: 'done' }), 'not sent yet', /hasn’t sent|hasn't sent/);
  assert.equal(part((await save(A, { p_version: 1, p_send: true })).data).status, 'sent');
  for (const who of [A, F, 'research.reviewer@test.local', 'nobody@test.local', null]) await fails(say(who, { p_decision: 'done' }), String(who));
  await fails(say(LEADER, { p_decision: 'changes', p_body: ' ' }), 'say what to change');
  await fails(say(LEADER, { p_version: 0 }), 'read an older text', /while you were reading/);
  await fails(say(LEADER, { p_decision: null }), 'no decision');
  const g = (await say(LEADER, { p_decision: 'changes' })).data;
  assert.equal(g.teams[0].parts.find(p => p.part === 'methods').status, 'changes');
  let p = part((await rpc(A, 'my_research_school')).data);
  assert.deepEqual([p.status, p.comments[0].author, p.comments[0].body, p.comments[0].mine], ['changes', 'Lola Leader', 'How did you ask them?', false]);
  p = part((await save(A, { p_version: 1, p_body: 'We asked 64 students with a form.' })).data);
  assert.deepEqual([p.status, p.version], ['changes', 2], 'still to send');
  assert.equal(part((await save(A, { p_version: 2, p_body: p.body, p_send: true })).data).status, 'sent');
  assert.ifError((await say(LEAD, { p_decision: 'done', p_body: '', p_version: 2 })).error, 'the Lead can answer for a leader');
  await fails(say(LEADER, { p_decision: 'changes', p_version: 2 }), 'answered already', /already answered/);
  assert.equal(part((await save(A, { p_version: 2, p_body: 'Changed again.' })).data).status, 'draft', 'a changed text is sent again');
});

test('comments: your own can be deleted', async () => {
  const id = part((await rpc(A, 'my_research_school')).data).comments[0].id;
  await fails(rpc(A, 'research_delete_comment', { p_id: id }), 'a student');
  assert.ifError((await rpc(LEADER, 'research_delete_comment', { p_id: id })).error);
  assert.equal(sql('SELECT count(*) FROM research_comments'), '0');
});

test('attendance: the leader’s own group, only sessions that have started', async () => {
  const mark = (who, p) => rpc(who, 'research_set_attendance', { p_application: app(A), p_week: 2, p_present: true, ...p });
  for (const [who, p] of [[A, {}], [LEADER, { p_application: app(F) }], [LEADER, { p_application: app(G) }], [LEADER, { p_week: 4 }], [LEADER, { p_week: 0 }], ['research.reviewer@test.local', {}]]) await fails(mark(who, p), `${who} ${JSON.stringify(p)}`);
  assert.ifError((await mark(LEADER)).error);
  assert.ifError((await mark(LEADER, { p_week: 3, p_present: false })).error);
  assert.deepEqual((await rpc(A, 'my_research_school')).data.attendance, { 2: true, 3: false });
  assert.ifError((await mark(LEADER, { p_week: 3, p_present: null })).error);
  assert.deepEqual((await rpc(A, 'my_research_school')).data.attendance, { 2: true });
});

test('groups: a leader opens only theirs, without contact details; the Lead opens all', async () => {
  assert.deepEqual((await rpc(LEADER, 'my_research_groups')).data, [{ id: GROUP, name: 'Group Ipak', mine: true }]);
  assert.deepEqual((await rpc(LEAD, 'my_research_groups')).data.map(g => [g.name, g.mine]), [['Group Ipak', false], ['Group Paxta', false]]);
  assert.deepEqual((await rpc(A, 'my_research_groups')).data, []);
  const g = (await rpc(LEADER, 'research_group_page', { p_group: GROUP })).data;
  assert.equal(g.students.length, 5);
  assert.doesNotMatch(JSON.stringify(g), /@test\.local|parent_code/);
  assert.equal((await rpc(LEADER, 'research_group_page', { p_group: OTHER })).data, null);
  assert.equal((await rpc(A, 'research_group_page', { p_group: GROUP })).data, null);
});

test('moving students: leaders inside their group, the Lead anywhere, five in a team at most', async () => {
  const move = (who, email, group, team) => rpc(who, 'research_place_student', { p_application: app(email), p_group: group, p_team_no: team });
  await fails(move(LEADER, F, GROUP, 1), 'taking someone from another group');
  await fails(move(LEADER, A, OTHER, null), 'giving someone away');
  await fails(move(A, A, GROUP, 2), 'a student');
  await fails(move(LEAD, G, null, 1), 'a team without a group');
  await fails(move(LEAD, G, GROUP, 7), 'team 7');
  assert.ifError((await move(LEADER, E, GROUP, 1)).error);
  assert.ifError((await move(LEAD, G, GROUP, 1)).error);
  await fails(move(LEAD, D, GROUP, 1), 'full', /full/);
  assert.ifError((await move(LEADER, A, GROUP, 2)).error);
  assert.equal(sql(`SELECT lead_id IS NULL FROM research_parts WHERE part = 'methods' AND team_id = '${teamId(1)}'`), 't', 'the part they led is free');
  assert.ifError((await save(B, { p_version: +sql(`SELECT version FROM research_parts WHERE part = 'methods' AND team_id = '${teamId(1)}'`), p_body: 'Bobur goes on.' })).error);
  assert.ifError((await move(LEADER, A, GROUP, 1)).error);
});

test('pictures: a team adds and reads its own, the leader reads, nobody else', async () => {
  const jpg = new Blob([Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')], { type: 'image/jpeg' });
  const path = `${teamId(1)}/${GROUP}.jpg`;
  const up = async (who, p = path) => (await as(who)).storage.from('research').upload(p, jpg, { contentType: 'image/jpeg' });
  const url = async (who) => (await as(who)).storage.from('research').createSignedUrl(path, 60);
  for (const who of [D, F, LEADER, 'student@test.local', null]) assert.ok((await up(who)).error, `${who} adds`);
  assert.ok((await up(A, `${teamId(1)}/evil.svg`)).error, 'only our file names');
  assert.ifError((await up(A)).error);
  for (const who of [B, LEADER, LEAD]) assert.ifError((await url(who)).error);
  for (const who of [D, F, 'vibe.lead@test.local', null]) assert.ok((await url(who)).error, `${who} reads`);
  assert.ifError((await save(A, { p_part: 'results', p_images: [path] })).error);
});

test('tables: the Lead writes weeks and groups; everything else goes through functions', async () => {
  const lead = await as(LEAD), r = roundId();
  assert.ifError((await lead.from('research_sessions').upsert({ round_id: r, week: 3, starts_at: new Date(Date.now() - 864e5).toISOString(), join_url: 'https://meet.example/new' })).error);
  await fails(lead.from('research_sessions').upsert({ round_id: r, week: 3, join_url: 'javascript:alert(1)' }), 'links are https');
  await fails(lead.from('research_sessions').upsert({ round_id: sql(`SELECT id FROM program_rounds WHERE project = 'vibe' LIMIT 1`), week: 1 }), 'a Vibe round');
  await fails(lead.from('research_groups').insert({ round_id: r, name: 'X', leader_email: 'Big@Test.Local' }), 'emails are lower case');
  for (const who of [A, LEADER, 'research.reviewer@test.local', 'mun.lead@test.local']) {
    const c = await as(who);
    assert.equal((await c.from('research_groups').select('leader_email')).data.length, 0, who);
    await fails(c.from('research_sessions').upsert({ round_id: r, week: 8 }), who);
    assert.equal((await rpc(who, 'research_school_admin', { p_round: r })).data, null, who);
  }
  for (const t of ['research_teams', 'research_parts', 'research_comments', 'research_attendance']) await fails((await as('owner@test.local')).from(t).select('*'), t);
  for (const f of ['research_me', 'research_week', 'research_team_json']) assert.ok((await rpc('owner@test.local', f, f === 'research_me' ? {} : f === 'research_week' ? { p_round: r } : { p_team: teamId(1) })).error, f);
  assert.equal((await rpc(LEAD, 'research_school_admin', { p_round: r })).data.students.length, 7);
});

test('a student who loses the place loses the page, and doesn’t block the part they led', async () => {
  assert.ifError((await rpc(LEADER, 'research_set_part_lead', { p_team: teamId(1), p_part: 'discussion', p_application: app(A) })).error);
  sql(`UPDATE program_applications SET status = 'waitlisted' WHERE id = '${app(A)}'`);
  assert.equal((await rpc(A, 'my_research_school')).data, null);
  await fails(save(A, { p_part: 'question' }), 'no writing');
  assert.ifError((await save(B, { p_part: 'discussion' })).error);
  sql(`UPDATE program_applications SET status = 'accepted' WHERE id = '${app(A)}'`);
});

test('after closing day the paper is read-only; after the next round starts it still opens', async () => {
  sql(`UPDATE research_sessions SET starts_at = starts_at - interval '60 days' WHERE true`);
  assert.equal((await rpc(B, 'my_research_school')).data.week, 9);
  await fails(save(B, { p_part: 'conclusion' }), 'closed', /finished/);
  sql(`UPDATE program_rounds SET is_current = false WHERE project = 'research'`);
  const s = (await rpc(B, 'my_research_school')).data;
  assert.deepEqual([s.is_current, s.team.members.length > 0], [false, true]);
  assert.equal((await rpc(LEADER, 'my_research_groups')).data.length, 0, 'the leader’s access ends with the round');
  assert.equal((await rpc(LEADER, 'research_group_page', { p_group: GROUP })).data, null);
});
