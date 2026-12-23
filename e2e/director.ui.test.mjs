// The team Director level (090_team_director.sql): team applications and nothing else. LOCAL database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const TEAM = 'https://team.turon.one';
const T = (n) => `${n}@test.local`;
const DIRECTOR = T('team.director');
const F = {};
const status = (id) => sql(`SELECT status FROM program_applications WHERE id = '${id}'`);

before(async () => {
  Object.assign(F, await fixtures());
  F.round = sql(`SELECT id FROM program_rounds WHERE project = 'team' AND is_current`);
  // One plain question, so the test doesn't depend on the live form's wording.
  sql(`UPDATE program_rounds SET questions = '[{"id":"why","label":"Why Turon?","type":"long","required":true}]' WHERE id = '${F.round}'`);
  const r = await (await as(T('solo'))).rpc('apply_to_round', { p_round_id: F.round, p_team_name: null,
    p_answers: { why: 'I want to help' }, p_profile: { full_name: 'Sardor Solo', phone: '+998901234567' } });
  assert.ifError(r.error);
  F.app = r.data;
});
after(async () => { await closeContexts(); await close(); });

test('database: a director reads and decides team applications only', async () => {
  const c = await as(DIRECTOR);
  const apps = await c.from('program_applications').select('id, project');
  assert.deepEqual(apps.data, [{ id: F.app, project: 'team' }]);
  const members = await c.from('program_members').select('application_id, phone');
  assert.deepEqual(members.data, [{ application_id: F.app, phone: '+998901234567' }]);
  const decide = (id) => c.rpc('decide_program_application', { p_id: id, p_status: 'waitlisted', p_note: null });
  assert.ifError((await decide(F.app)).error);
  assert.equal(status(F.app), 'waitlisted');
  for (const id of [F.vibeApp, F.researchApp]) { assert.ok((await decide(id)).error); assert.equal(status(id), 'pending'); }
});

test('database: a director cannot reach anything an owner keeps', async () => {
  const c = await as(DIRECTOR);
  const refused = [
    ['update_program_round', { p_round_id: F.round, p_opens_at: null, p_closes_at: null, p_questions: null, p_team_max: null }],
    ['start_program_round', { p_project: 'team', p_name: 'Next', p_team_max: 1 }],
    ['delete_program_round', { p_round_id: F.round }],
    ['mark_program_decision_emailed', { p_ids: [F.app] }],
    ['add_admin_membership', { p_email: T('nobody'), p_full_name: 'N', p_project: 'team', p_role: 'director' }],
    ['program_checkin_list', { p_round_id: F.round }],
  ];
  for (const [fn, args] of refused) {
    const { error } = await c.rpc(fn, args);
    assert.ok(error && error.code !== 'PGRST202', `${fn}: ${JSON.stringify(error)}`);
  }
  await c.from('program_applications').delete().eq('id', F.app);
  assert.equal(status(F.app), 'waitlisted');
  for (const t of ['applications', 'volunteer_applications', 'debate_registrations', 'contact_messages', 'activity_log', 'team_member_private', 'telegram_templates']) {
    assert.deepEqual((await c.from(t).select('*')).data ?? [], [], t);
  }
  const mail = await c.rpc('allowed_email_recipients', { p_kind: 'custom', p_emails: [T('solo')] });
  assert.deepEqual(mail.data ?? [], []);
});

test('database: only owners add or remove directors; other levels see no team applications', async () => {
  for (const by of ['mun.lead', 'vibe.lead', 'vibe.reviewer']) {
    const c = await as(T(by));
    assert.ok((await c.rpc('add_admin_membership', { p_email: T('nobody'), p_full_name: 'N', p_project: 'team', p_role: 'director' })).error, by);
    assert.deepEqual((await c.from('program_applications').select('id').eq('project', 'team')).data, [], by);
  }
  const owner = await as(T('owner'));
  assert.ok((await owner.rpc('add_admin_membership', { p_email: T('nobody'), p_full_name: 'N', p_project: 'vibe', p_role: 'director' })).error);
});

test('a director sees one tab, accepts an applicant, and gets no owner buttons', async () => {
  const { ctx, page } = await open(DIRECTOR, `${TEAM}/admin`);
  await page.getByText('Sardor Solo').waitFor();
  assert.deepEqual(await page.getByRole('navigation', { name: 'Team admin' }).getByRole('link').allInnerTexts(), ['Applications']);
  assert.equal(await page.getByRole('button', { name: /Export CSV|Email their results/ }).count(), 0);
  await shot(page, 'director-list');
  await page.getByText('Sardor Solo').click();
  await page.getByText('I want to help').waitFor();
  await page.getByRole('group', { name: 'Decision' }).getByRole('button', { name: /^Accept/ }).click();
  await toast(page, 'Sardor Solo: accepted');
  assert.equal(status(F.app), 'accepted');
  await shot(page, 'director-application');
  noProblems(ctx);
});

test("owners' team pages and the admin panel both lead a director back to the applications", async () => {
  for (const url of [`${TEAM}/admin/form`, `${TEAM}/admin/people`]) {
    const { page } = await open(DIRECTOR, url);
    await page.waitForURL(`${TEAM}/admin`);
    await page.getByText('Sardor Solo').waitFor();
  }
  const { page } = await open(DIRECTOR, 'https://admin.turon.one/today');
  await page.waitForURL(`${TEAM}/admin`);
});

test('someone without access is refused; an owner keeps all three tabs', async () => {
  const no = await open(T('mun.lead'), `${TEAM}/admin`);
  await no.page.getByText('This page is for Turon owners and directors').waitFor();
  const yes = await open(T('owner'), `${TEAM}/admin/form`);
  await yes.page.getByRole('link', { name: 'Team list' }).waitFor();
  assert.equal(await yes.page.getByRole('navigation', { name: 'Team admin' }).getByRole('link').count(), 3);
});

test('an owner adds a director in Admin accounts and removes them again', async () => {
  const { ctx, page } = await open(T('owner'), 'https://admin.turon.one/accounts');
  await page.getByRole('button', { name: 'Add access' }).click();
  await page.getByLabel('Full name').fill('Nodira New');
  await page.getByLabel('Email').fill(T('nobody'));
  await page.getByLabel('Where').selectOption({ label: 'Turon team' });
  assert.deepEqual(await page.getByLabel('Level').locator('option').allInnerTexts(), ['Director']);
  await shot(page, 'director-add');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await toast(page, 'Access added');
  const c = await as(T('nobody'));
  assert.equal((await c.from('program_applications').select('id')).data.length, 1);
  await page.getByRole('button', { name: 'Remove Turon team · Director from Nodira New' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await toast(page, 'Access removed');
  assert.equal((await c.from('program_applications').select('id')).data.length, 0);
  noProblems(ctx);
});
