// Turon Research, database level (migration 095): the student's checklist, the parent's permission
// without an account, and people who offer help. Run: node --test e2e/research.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { as, sql, sqlRaw } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';

const F = {};
const rpc = async (email, fn, args) => (await as(email)).rpc(fn, args);
const decide = (status) => rpc('research.reviewer@test.local', 'decide_program_application', { p_id: F.researchApp, p_status: status, p_note: null });
const code = () => sql(`SELECT parent_code FROM research_students WHERE application_id = '${F.researchApp}'`);
before(async () => { Object.assign(F, await fixtures()); });

test('nobody has a checklist before an acceptance', async () => {
  assert.equal((await rpc('student@test.local', 'my_research_place')).data, null);
  assert.ok((await rpc('student@test.local', 'research_step', { p_step: 'commit' })).error);
  assert.ok((await rpc(null, 'my_research_place')).error, 'visitors cannot call it');
});

test('an accepted student commits, says they are an adult or not, and opens the group', async () => {
  assert.ifError((await decide('accepted')).error);
  let p = (await rpc('student@test.local', 'my_research_place')).data;
  assert.match(p.parent_code, /^[0-9a-f]{20}$/);
  assert.equal(p.committed_at, null);
  for (const step of ['commit', 'adult', 'group']) p = (await rpc('student@test.local', 'research_step', { p_step: step })).data;
  assert.ok(p.committed_at && p.adult_at && p.group_opened_at);
  p = (await rpc('student@test.local', 'research_step', { p_step: 'minor' })).data;
  assert.equal(p.adult_at, null);
  for (const [who, step] of [['student@test.local', 'parent'], ['student@test.local', null], ['student2@test.local', 'commit'], ['captain@test.local', 'commit']]) {
    assert.ok((await rpc(who, 'research_step', { p_step: step })).error, `${who} ${step}`);
  }
});

test('a parent agrees by link, without an account, and can take it back', async () => {
  const c = code();
  let r = await rpc(null, 'research_parent_page', { p_code: c });
  assert.deepEqual(r.data, { student: 'Sara Student', agreed_at: null, withdrawn_at: null }, 'only the name, no contact details');
  assert.ok((await rpc(null, 'research_parent_answer', { p_code: c, p_agree: false, p_name: '' })).error, 'nothing to take back yet');
  for (const name of ['', 'Al', 'x'.repeat(121)]) assert.ok((await rpc(null, 'research_parent_answer', { p_code: c, p_agree: true, p_name: name })).error);
  r = await rpc(null, 'research_parent_answer', { p_code: c.toUpperCase(), p_agree: true, p_name: ' Parent Student ' });
  assert.ifError(r.error);
  assert.ok(r.data.agreed_at);
  assert.equal(r.data.parent_name, undefined, 'the page does not repeat the parent’s name');
  assert.equal(sql(`SELECT parent_name FROM research_students`), 'Parent Student');
  assert.ok((await rpc('student@test.local', 'my_research_place')).data.parent_agreed_at);
  r = await rpc(null, 'research_parent_answer', { p_code: c, p_agree: false, p_name: null });
  assert.ok(r.data.withdrawn_at && !r.data.agreed_at);
});

test('a wrong code opens nothing, and a code stops working when the place is taken back', async () => {
  const c = code();
  for (const bad of ['', 'example', c.slice(0, 19), '%', null]) assert.equal((await rpc(null, 'research_parent_page', { p_code: bad })).data, null, String(bad));
  assert.ok((await rpc(null, 'research_parent_answer', { p_code: 'f'.repeat(20), p_agree: true, p_name: 'Someone Else' })).error);
  await decide('waitlisted');
  assert.equal((await rpc(null, 'research_parent_page', { p_code: c })).data, null);
  assert.ok((await rpc(null, 'research_parent_answer', { p_code: c, p_agree: true, p_name: 'Parent Student' })).error);
  assert.equal((await rpc('student@test.local', 'my_research_place')).data, null);
  await decide('accepted');
  assert.equal(code(), c, 'accepted again: the same link');
});

test('tables: staff read the checklist without the code; nobody else reads or writes', async () => {
  const cols = 'application_id, committed_at, parent_name';
  for (const [who, n] of [['owner', 1], ['research.lead', 1], ['research.reviewer', 1], ['vibe.lead', 0], ['mun.lead', 0], ['student', 0]]) {
    const { data, error } = await (await as(`${who}@test.local`)).from('research_students').select(cols);
    assert.ifError(error);
    assert.equal(data.length, n, who);
  }
  assert.ok((await (await as('research.lead@test.local')).from('research_students').select('parent_code')).error, 'the code stays with the student');
  assert.ok((await (await as(null)).from('research_students').select(cols)).error);
  assert.ok((await (await as('owner@test.local')).from('research_students').update({ parent_agreed_at: new Date().toISOString() }).eq('application_id', F.researchApp)).error, 'no one signs for a parent');
});

test('the lead sets the group link and date; only a Telegram link is taken', async () => {
  const lead = await as('research.lead@test.local');
  const row = { round_id: F.researchRound, group_url: 'https://t.me/+group', confirm_by: '2027-02-01T10:00:00Z' };
  assert.ifError((await lead.from('research_rounds').upsert(row)).error);
  assert.ok((await lead.from('research_rounds').upsert({ ...row, group_url: 'https://evil.example/x' })).error);
  assert.ok((await lead.from('research_rounds').upsert({ ...row, round_id: F.vibeRound })).error, 'only Research rounds');
  assert.equal((await rpc('student@test.local', 'my_research_place')).data.group_url, 'https://t.me/+group');
  for (const who of ['research.reviewer', 'vibe.lead', 'student']) {
    const c = await as(`${who}@test.local`);
    assert.equal((await c.from('research_rounds').select('group_url')).data.length, 0, who);
    assert.ok((await c.from('research_rounds').upsert({ ...row, group_url: null })).error, who);
  }
});

test('offers to help: checks, limit per address, and only the lead reads them', async () => {
  sqlRaw('DELETE FROM contact_rate');
  const offer = (p, ip = '10.1.1.1') => as(null).then(c => c.rpc('research_offer_help', { p_role: 'mentor', p_name: 'Nodira', p_contact: '@nodira', p_about: 'MSc biology', ...p }).setHeader('x-forwarded-for', ip));
  for (const p of [{ p_role: 'boss' }, { p_role: null }, { p_name: 'N' }, { p_name: null }, { p_contact: '' }, { p_about: 'x'.repeat(2001) }]) assert.ok((await offer(p)).error, JSON.stringify(p).slice(0, 40));
  for (let i = 0; i < 10; i++) assert.ifError((await offer({})).error);
  assert.match((await offer({})).error?.message ?? '', /Too many/);
  const lead = await as('research.lead@test.local');
  const { data } = await lead.from('research_helpers').select('id, role');
  assert.equal(data.length, 10);
  for (const who of ['research.reviewer@test.local', 'mun.lead@test.local', 'student@test.local']) assert.equal((await (await as(who)).from('research_helpers').select('id')).data.length, 0, who);
  assert.ok((await (await as(null)).from('research_helpers').select('id')).error);
  assert.ok((await (await as(null)).from('research_helpers').insert({ role: 'mentor', full_name: 'Skip', contact: 'limit' })).error, 'only through the function');
  assert.ifError((await lead.from('research_helpers').update({ contacted_at: new Date().toISOString() }).eq('id', data[0].id)).error);
  assert.ok((await lead.from('research_helpers').update({ full_name: 'Changed' }).eq('id', data[0].id)).error);
  assert.ifError((await lead.from('research_helpers').delete().eq('id', data[1].id)).error);
  assert.equal(sql('SELECT count(*) FROM research_helpers'), '9');
});

test('withdrawing or deleting the application removes the checklist and the parent’s name', async () => {
  sql(`DELETE FROM program_applications WHERE id = '${F.researchApp}'`);
  assert.equal(sql('SELECT count(*) FROM research_students'), '0');
});
