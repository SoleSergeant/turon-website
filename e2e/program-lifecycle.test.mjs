// Vibe Turon + Turon Research, database level: from "coming soon" (no dates) to a new round.
// Each step runs as the real signed-in person through the same RPCs the pages call.
// Run: node --test --test-concurrency=1 e2e/program-lifecycle.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { seed, as, sql } from './lib/db.mjs';

const S = {};
const day = 864e5;
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const ANS = { idea: 'Bus timetable bot', why: 'Buses are late', skills: 'Code and design', laptop: 'Some of us do' };
const prof = (name, extra = {}) => ({ full_name: name, phone: '+998900000000', telegram: '@x', school: 'School 1', grade: '10', city: 'Fergana', ...extra });
async function rpc(email, fn, args) { return (await as(email)).rpc(fn, args); }
const err = (r) => r.error && r.error.message;

before(async () => {
  await seed();
  S.vibe = sql(`SELECT id FROM program_rounds WHERE project = 'vibe' AND is_current`);
  S.research = sql(`SELECT id FROM program_rounds WHERE project = 'research' AND is_current`);
  S.questions = JSON.parse(sql(`SELECT questions FROM program_rounds WHERE id = '${S.vibe}'`));
});

test('coming soon: no dates set, so nobody can apply', async () => {
  const r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'X', p_answers: ANS, p_profile: prof('Kamol') });
  assert.match(err(r), /closed/);
});

test('Vibe status switch: coming_soon -> open keeps the other Vibe texts', async () => {
  sql(`INSERT INTO site_content (key, value) VALUES ('vibe', '{"title":"Vibe Turon","status":"coming_soon"}')`);
  const r = await rpc('vibe.lead@test.local', 'set_vibe_status', { p_status: 'open' });
  assert.ifError(r.error);
  assert.deepEqual(JSON.parse(sql(`SELECT value FROM site_content WHERE key = 'vibe'`)), { title: 'Vibe Turon', status: 'open' });
  const bad = await rpc('vibe.lead@test.local', 'set_vibe_status', { p_status: 'party' });
  assert.ok(bad.error);
});

test('lead edits questions and sets dates in the future: still closed', async () => {
  const qs = [...S.questions, { id: 'github', label: 'GitHub link (optional)', type: 'short', required: false }];
  let r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(day), p_closes_at: iso(7 * day), p_questions: qs, p_team_max: 4 });
  assert.ifError(r.error);
  r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'X', p_answers: ANS, p_profile: prof('Kamol') });
  assert.match(err(r), /closed/);
  r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(7 * day), p_closes_at: iso(day), p_questions: null, p_team_max: null });
  assert.match(err(r), /after the opening/);
  r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-day), p_closes_at: iso(7 * day), p_questions: [{ id: 'a', label: 'A', type: 'essay' }], p_team_max: null });
  assert.match(err(r), /unknown type/);
});

test('open: answers are checked (required, choice options, unknown ids dropped)', async () => {
  let r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-day), p_closes_at: iso(7 * day), p_questions: null, p_team_max: null });
  assert.ifError(r.error);
  r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'X', p_answers: { idea: 'x' }, p_profile: prof('Kamol') });
  assert.match(err(r), /Please answer/);
  r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'X', p_answers: { ...ANS, laptop: 'Maybe' }, p_profile: prof('Kamol') });
  assert.match(err(r), /Pick one/);
  r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'X', p_answers: ANS, p_profile: { phone: '1' } });
  assert.match(err(r), /full name/);
  r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'Bus Busters', p_answers: { ...ANS, hack: '<script>' }, p_profile: prof('Kamol Captain') });
  assert.ifError(r.error);
  S.app = r.data;
  const row = JSON.parse(sql(`SELECT row_to_json(a) FROM program_applications a WHERE id = '${S.app}'`));
  assert.equal(row.status, 'pending');
  assert.equal(row.answers.hack, undefined);
  assert.match(row.join_code, /^[A-HJ-NP-Z2-9]{6}$/);
  S.code = row.join_code;
  const email = sql(`SELECT email FROM program_members WHERE application_id = '${S.app}'`);
  assert.equal(email, 'captain@test.local', 'email defaults to the sign-in email');
});

test('questions lock once someone has applied; dates still change', async () => {
  let r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-day), p_closes_at: iso(8 * day), p_questions: S.questions, p_team_max: null });
  assert.match(err(r), /questions can't change/);
  r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-day), p_closes_at: iso(8 * day), p_questions: null, p_team_max: null });
  assert.ifError(r.error);
});

test('applying twice is refused', async () => {
  const r = await rpc('captain@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'Again', p_answers: ANS, p_profile: prof('Kamol') });
  assert.match(err(r), /already applied/);
});

test('teammates join with the code, up to 4; the 5th is refused', async () => {
  for (const m of ['mate1', 'mate2', 'mate3']) {
    const r = await rpc(`${m}@test.local`, 'join_team', { p_code: S.code.toLowerCase(), p_profile: prof(`${m} Name`) });
    assert.ifError(r.error);
  }
  const r = await rpc('mate4@test.local', 'join_team', { p_code: S.code, p_profile: prof('Mate Four') });
  assert.match(err(r), /full/);
  const bad = await rpc('mate4@test.local', 'join_team', { p_code: 'ZZZZZZ', p_profile: prof('Mate Four') });
  assert.match(err(bad), /No team has this code/);
});

test('nobody can be in two teams of one round', async () => {
  let r = await rpc('solo@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: null, p_answers: ANS, p_profile: prof('Solo') });
  assert.ifError(r.error, 'applying alone is fine');
  S.soloApp = r.data;
  S.soloCode = sql(`SELECT join_code FROM program_applications WHERE id = '${S.soloApp}'`);
  r = await rpc('mate1@test.local', 'join_team', { p_code: S.soloCode, p_profile: prof('Mate One') });
  assert.match(err(r), /already in a team/);
  r = await rpc('mate1@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: 'Mine', p_answers: ANS, p_profile: prof('Mate One') });
  assert.match(err(r), /already applied/);
});

test('team size cannot drop below the biggest team', async () => {
  const r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-day), p_closes_at: iso(8 * day), p_questions: null, p_team_max: 3 });
  assert.match(err(r), /can't go below/);
});

test('leave and remove: captain removes, members leave, captain with a team cannot withdraw', async () => {
  let r = await rpc('captain@test.local', 'leave_team', { p_application_id: S.app });
  assert.match(err(r), /Remove your teammates first/);
  const mate3 = sql(`SELECT m.id FROM program_members m JOIN auth.users u ON u.id = m.user_id WHERE u.email = 'mate3@test.local'`);
  r = await rpc('mate1@test.local', 'remove_team_member', { p_member_id: mate3 });
  assert.match(err(r), /Only the captain/);
  r = await rpc('captain@test.local', 'remove_team_member', { p_member_id: mate3 });
  assert.ifError(r.error);
  const capId = sql(`SELECT id FROM program_members WHERE application_id = '${S.app}' AND is_captain`);
  r = await rpc('captain@test.local', 'remove_team_member', { p_member_id: capId });
  assert.match(err(r), /captain can't be removed/);
  r = await rpc('mate2@test.local', 'leave_team', { p_application_id: S.app });
  assert.ifError(r.error);
  assert.equal(sql(`SELECT count(*) FROM program_members WHERE application_id = '${S.app}'`), '2');
  r = await rpc('mate4@test.local', 'join_team', { p_code: S.code, p_profile: prof('Mate Four') });
  assert.ifError(r.error, 'a freed place can be taken');
});

test('captain edits answers and teammates edit their own details while open', async () => {
  let r = await rpc('captain@test.local', 'update_my_application', { p_application_id: S.app, p_team_name: 'Bus Busters 2', p_answers: { ...ANS, idea: 'Better bot' } });
  assert.ifError(r.error);
  r = await rpc('mate1@test.local', 'update_my_application', { p_application_id: S.app, p_team_name: 'Hijack', p_answers: ANS });
  assert.match(err(r), /Only the captain/);
  const mine = (await rpc('mate1@test.local', 'my_program_applications', { p_project: 'vibe' })).data[0];
  r = await rpc('mate1@test.local', 'update_my_profile', { p_member_id: mine.my_member_id, p_profile: prof('Mona Mate', { city: 'Margilan' }) });
  assert.ifError(r.error);
  const capMember = mine.members.find((m) => m.is_captain).id;
  r = await rpc('mate1@test.local', 'update_my_profile', { p_member_id: capMember, p_profile: prof('Hacked') });
  assert.match(err(r), /your own details/);
});

test('a lone captain withdraws (application removed)', async () => {
  const r = await rpc('solo@test.local', 'leave_team', { p_application_id: S.soloApp });
  assert.ifError(r.error);
  assert.equal(sql(`SELECT count(*) FROM program_applications WHERE id = '${S.soloApp}'`), '0');
});

test('round closes: no applying, joining, editing or leaving', async () => {
  let r = await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-7 * day), p_closes_at: iso(-60e3), p_questions: null, p_team_max: null });
  assert.ifError(r.error);
  const checks = [
    ['solo@test.local', 'apply_to_round', { p_round_id: S.vibe, p_team_name: null, p_answers: ANS, p_profile: prof('Solo') }],
    ['mate3@test.local', 'join_team', { p_code: S.code, p_profile: prof('Mate Three') }],
    ['captain@test.local', 'update_my_application', { p_application_id: S.app, p_team_name: 'Late', p_answers: ANS }],
    ['mate1@test.local', 'leave_team', { p_application_id: S.app }],
  ];
  for (const [who, fn, args] of checks) {
    r = await rpc(who, fn, args);
    assert.match(err(r) || 'no error', /closed/, `${fn} by ${who}`);
  }
  const mine = (await rpc('captain@test.local', 'my_program_applications', { p_project: 'vibe' })).data[0];
  assert.equal(mine.is_open, false);
  assert.equal(mine.members.length, 3);
});

test('reviewer accepts; pending teams cannot be checked in; desk checks in accepted members', async () => {
  const list0 = await rpc('vibe.desk@test.local', 'program_checkin_list', { p_round_id: S.vibe });
  assert.equal(list0.data.length, 0, 'pending teams are not on the door list');
  const anyMember = sql(`SELECT id FROM program_members WHERE application_id = '${S.app}' LIMIT 1`);
  let r = await rpc('vibe.desk@test.local', 'set_program_check_in', { p_member_id: anyMember, p_checked: true });
  assert.match(err(r), /Only accepted/);
  r = await rpc('vibe.reviewer@test.local', 'decide_program_application', { p_id: S.app, p_status: 'waitlisted', p_note: 'strong idea' });
  assert.ifError(r.error);
  r = await rpc('vibe.reviewer@test.local', 'decide_program_application', { p_id: S.app, p_status: 'accepted', p_note: null });
  assert.ifError(r.error);
  const row = JSON.parse(sql(`SELECT row_to_json(a) FROM program_applications a WHERE id = '${S.app}'`));
  assert.equal(row.status, 'accepted');
  assert.equal(row.admin_notes, 'strong idea', 'a null note keeps the note');
  assert.equal(row.decided_by, 'vibe.reviewer@test.local');
  const mine = (await rpc('captain@test.local', 'my_program_applications', { p_project: 'vibe' })).data[0];
  assert.equal(mine.status, 'accepted', 'the applicant sees the decision');
  assert.equal(mine.admin_notes, undefined);
  const list = await rpc('vibe.desk@test.local', 'program_checkin_list', { p_round_id: S.vibe });
  assert.equal(list.data.length, 3);
  for (const m of list.data) {
    r = await rpc('vibe.desk@test.local', 'set_program_check_in', { p_member_id: m.member_id, p_checked: true });
    assert.ifError(r.error);
  }
  assert.equal(sql(`SELECT count(*) FROM program_members WHERE checked_in_at IS NOT NULL`), '3');
  assert.ok(Number(sql(`SELECT count(*) FROM activity_log WHERE action = 'status_changed'`)) >= 2, 'decisions are logged');
});

test('decided applications are frozen even if the round reopens', async () => {
  await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: S.vibe, p_opens_at: iso(-day), p_closes_at: iso(day), p_questions: null, p_team_max: null });
  const r = await rpc('captain@test.local', 'update_my_application', { p_application_id: S.app, p_team_name: 'Changed', p_answers: ANS });
  assert.match(err(r), /already been decided/);
  const j = await rpc('mate3@test.local', 'join_team', { p_code: S.code, p_profile: prof('Mate Three') });
  assert.match(err(j), /already been decided/);
});

test('event finished: status switch to finished, owner emails decisions and starts Vibe 2028', async () => {
  let r = await rpc('vibe.lead@test.local', 'set_vibe_status', { p_status: 'finished' });
  assert.ifError(r.error);
  r = await rpc('owner@test.local', 'mark_program_decision_emailed', { p_ids: [S.app] });
  assert.ifError(r.error);
  assert.notEqual(sql(`SELECT decision_emailed_at FROM program_applications WHERE id = '${S.app}'`), '');
  r = await rpc('owner@test.local', 'start_program_round', { p_project: 'vibe', p_name: 'Vibe Turon 2028', p_team_max: 4 });
  assert.ifError(r.error);
  const next = JSON.parse(sql(`SELECT row_to_json(r) FROM program_rounds r WHERE id = '${r.data}'`));
  assert.equal(next.is_current, true);
  assert.equal(next.opens_at, null, 'a new round starts closed');
  assert.equal(next.questions.length, S.questions.length + 1, 'questions copied from the last round');
  assert.equal(sql(`SELECT count(*) FROM program_rounds WHERE project = 'vibe' AND is_current`), '1');
  const mine = (await rpc('captain@test.local', 'my_program_applications', { p_project: 'vibe' })).data;
  assert.equal(mine.length, 1, 'last year\'s application is still visible');
  assert.equal(mine[0].is_current, false);
  await rpc('vibe.lead@test.local', 'update_program_round', { p_round_id: next.id, p_opens_at: iso(-day), p_closes_at: iso(day), p_questions: null, p_team_max: null });
  const again = await rpc('captain@test.local', 'apply_to_round', { p_round_id: next.id, p_team_name: 'Bus Busters 2028', p_answers: ANS, p_profile: prof('Kamol') });
  assert.ifError(again.error, 'the same person can apply in the new round');
});

test('Research: individual only, no team name or code, team size stays 1', async () => {
  let r = await rpc('research.lead@test.local', 'update_program_round', { p_round_id: S.research, p_opens_at: iso(-day), p_closes_at: iso(day), p_questions: null, p_team_max: 4 });
  assert.ifError(r.error);
  assert.equal(sql(`SELECT team_max FROM program_rounds WHERE id = '${S.research}'`), '1');
  r = await rpc('student@test.local', 'apply_to_round', { p_round_id: S.research, p_team_name: 'Team?', p_answers: { wonder: 'Soil', why: 'Farming', time: 'Yes', net: 'Yes' }, p_profile: prof('Sara Student') });
  assert.ifError(r.error);
  const row = JSON.parse(sql(`SELECT row_to_json(a) FROM program_applications a WHERE id = '${r.data}'`));
  assert.equal(row.team_name, null);
  assert.equal(row.join_code, null);
  r = await rpc('research.reviewer@test.local', 'decide_program_application', { p_id: row.id, p_status: 'rejected', p_note: '' });
  assert.ifError(r.error);
  const mine = (await rpc('student@test.local', 'my_program_applications', { p_project: 'research' })).data[0];
  assert.equal(mine.status, 'rejected');
  r = await rpc('owner@test.local', 'start_program_round', { p_project: 'research', p_name: 'Second intake', p_team_max: 5 });
  assert.ifError(r.error);
  assert.equal(sql(`SELECT team_max FROM program_rounds WHERE id = '${r.data}'`), '1');
});
