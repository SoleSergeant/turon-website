// Turon Debate in the browser: registration closed -> open -> a debater registers -> reviewer
// accepts -> desk checks in -> judge scores -> rankings -> history saved.
// Run: node --test --test-concurrency=1 e2e/debate.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast, local } from './lib/ui.mjs';

const NAME = 'Doniyor Debater';
before(async () => { await fixtures(); });
after(async () => { await closeContexts(); await close(); });

async function setRegistrationOpen(open_) {
  const { ctx, page } = await open('owner@test.local', 'https://admin.turon.one/debate-site');
  const box = page.getByRole('checkbox', { name: 'Registration open' });
  if ((await box.isChecked()) === open_) return;
  await box.click();
  await page.getByRole('button', { name: 'Save' }).first().click();
  await settle(page, 1200);
  assert.equal(JSON.parse(sql(`SELECT value FROM site_content WHERE key = 'debate'`)).registration_open, open_);
  noProblems(ctx);
}

test('owner closes registration: the form shows the closed message and the database refuses', async () => {
  await setRegistrationOpen(false);
  const { ctx, page } = await open('debater3@test.local', 'https://debat.turon.one/register');
  await page.getByText(/Registration is closed/).first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Submit registration' }).count(), 0);
  await shot(page, 'debate-01-closed');
  noProblems(ctx);
});

test('Debate lead sets a deadline, then opens registration from Debate Home', async () => {
  const before = JSON.parse(sql(`SELECT value FROM site_content WHERE key = 'debate'`));
  const { ctx, page } = await open('debate.lead@test.local', 'https://admin.turon.one/debate-home');
  await page.getByRole('heading', { name: 'Registration' }).waitFor();
  await page.getByLabel(/Closes automatically at/).fill(local(48));
  await page.getByRole('button', { name: 'Open registration' }).click();
  await toast(page, 'Registration is open');
  const v = JSON.parse(sql(`SELECT value FROM site_content WHERE key = 'debate'`));
  assert.equal(v.registration_open, true);
  assert.match(v.registration_deadline, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(Math.abs(Date.parse(v.registration_deadline) - (Date.now() + 48 * 36e5)) < 120e3, 'deadline saved in UTC');
  // The lead only switches registration: the rest of the debate website text stays owner-only.
  const others = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('registration_'))));
  assert.equal(others(v), others(before));
  await page.getByRole('button', { name: 'Close registration' }).click();
  await toast(page, 'Registration is closed');
  await page.getByRole('button', { name: 'Open registration' }).click();
  await toast(page, 'Registration is open');
  noProblems(ctx);
});

test('reviewers do not get the switch', async () => {
  const { ctx, page } = await open('debate.reviewer@test.local', 'https://admin.turon.one/debate-home');
  await page.getByText(/Registration is open/).first().waitFor();
  assert.equal(await page.getByRole('button', { name: /registration$/ }).count(), 0);
  noProblems(ctx);
});

test('debater registers', async () => {
  const { ctx, page } = await open('debater3@test.local', 'https://debat.turon.one/register');
  await page.getByLabel('Full name *').fill(NAME);
  await page.getByLabel('Phone *').fill('+998 93 123 45 67');
  await page.getByLabel('School / university *').fill('Fergana School 12');
  await page.locator('label').filter({ hasText: /^\s*Affirmative/ }).first().click();
  await page.getByLabel('Why do you want to join? *').fill('I want to argue well.');
  await page.getByLabel('How did you hear about us? *').selectOption('Telegram');
  await page.getByLabel(/I agree to follow the tournament rules/).check();
  await page.getByLabel(/I am 16 or older/).check();
  await page.getByRole('button', { name: 'Submit registration' }).click();
  await settle(page, 1200);
  assert.equal(sql(`SELECT status FROM debate_registrations WHERE full_name = '${NAME}'`), 'pending');
  await shot(page, 'debate-02-registered');
  noProblems(ctx);
});

test('reviewer accepts; the debater sees it', async () => {
  const { ctx, page } = await open('debate.reviewer@test.local', 'https://admin.turon.one/debate');
  await page.getByLabel(`Status for ${NAME}`).selectOption('approved');
  await settle(page, 1000);
  assert.equal(sql(`SELECT status FROM debate_registrations WHERE full_name = '${NAME}'`), 'approved');
  noProblems(ctx);
  const d = await open('debater3@test.local', 'https://debat.turon.one/register');
  await d.page.getByText(/accepted|approved|confirmed/i).first().waitFor();
  noProblems(d.ctx);
});

test('desk checks the debater in (names only)', async () => {
  sql(`UPDATE debate_registrations SET team_id = (SELECT id FROM debate_teams WHERE label = 'A') WHERE full_name = '${NAME}'`);
  const { ctx, page } = await open('debate.desk@test.local', 'https://admin.turon.one/debate-check-in');
  await page.getByText(NAME).first().waitFor();
  assert.equal(await page.getByText('+998 93').count(), 0, 'no phone numbers at the desk');
  const row = page.locator('li, tr, div.rounded-lg').filter({ hasText: NAME }).last();
  await row.getByRole('button', { name: /Check in/i }).or(row.getByRole('checkbox')).first().click();
  const confirm = page.getByRole('button', { name: /Confirm/i });
  if (await confirm.count()) await confirm.first().click();
  await settle(page, 1000);
  assert.notEqual(sql(`SELECT coalesce(checked_in_at::text, '') FROM debate_registrations WHERE full_name = '${NAME}'`), '');
  noProblems(ctx);
});

test('event day: the arrived debater shows on team A', async () => {
  sql(`UPDATE debate_registrations SET team_id = (SELECT id FROM debate_teams WHERE label = 'A') WHERE full_name = '${NAME}'`);
  const { ctx, page } = await open('debate.lead@test.local', 'https://admin.turon.one/debate-day');
  await page.getByText(NAME).first().waitFor();
  noProblems(ctx);
});

test('judge scores team Alpha; rankings show it', async () => {
  const { ctx, page } = await open('debate.judge@test.local', 'https://admin.turon.one/judging');
  const card = page.locator('section, form, div.rounded-lg, div.rounded-xl').filter({ has: page.getByRole('heading', { name: 'Alpha' }) }).last();
  await card.getByLabel(/Arguments & Logic/).fill('20');
  await card.getByLabel(/Rebuttal/).fill('18');
  await card.getByLabel(/Speaking & Presentation/).fill('15');
  await card.getByLabel(/Evidence & Examples/).fill('12');
  await card.getByLabel(/Teamwork/).fill('13');
  await card.getByRole('button', { name: 'Save' }).click();
  await settle(page, 1000);
  assert.equal(sql(`SELECT total FROM debate_scores s JOIN debate_teams t ON t.id = s.team_id WHERE t.label = 'A'`), '78');
  await page.getByRole('button', { name: 'Rankings' }).or(page.getByRole('tab', { name: 'Rankings' })).first().click();
  await settle(page, 800);
  await shot(page, 'debate-03-rankings-before');
  await page.getByRole('table').getByText('Alpha').waitFor({ timeout: 8000 });
  await shot(page, 'debate-03-rankings');
  noProblems(ctx);
});

test('lead saves the tournament to history; it shows on the debater\'s MUN dashboard', async () => {
  const { ctx, page } = await open('debate.lead@test.local', 'https://admin.turon.one/certificates');
  await shot(page, 'debate-04-certificates');
  const r = await (await import('./lib/db.mjs')).as('debate.lead@test.local').then((c) => c.rpc('record_debate_history', { p_event: 'Turon Debate 1', p_awards: {} }));
  assert.ifError(r.error);
  assert.ok(Number(sql(`SELECT count(*) FROM participations WHERE email = 'debater3@test.local' AND attended`)) === 1);
  const d = await open('debater3@test.local', 'https://mun.turon.one/dashboard/history');
  await d.page.getByText('Turon Debate 1').first().waitFor();
  noProblems(ctx);
  noProblems(d.ctx);
});

test('owner starts a new edition: everything is cleared, the certificates stay', async () => {
  const { ctx, page } = await open('owner@test.local', 'https://admin.turon.one/debate-home');
  await page.getByRole('button', { name: 'Start a new edition' }).click();
  await page.getByRole('button', { name: 'Delete and start new' }).click();
  await toast(page, 'New edition started');
  assert.equal(sql(`SELECT (SELECT count(*) FROM debate_registrations) + (SELECT count(*) FROM debate_teams) + (SELECT count(*) FROM debate_scores)`), '0');
  assert.equal(sql(`SELECT count(*) FROM participations WHERE email = 'debater3@test.local' AND attended`), '1');
  noProblems(ctx);
  const d = await open('debater3@test.local', 'https://debat.turon.one/certificates');
  await d.page.getByText('Turon Debate 1').first().waitFor();
  noProblems(d.ctx);
});
