// Turon Research in the browser: static site, apply form (individual, sign-in), review, result, next intake.
// Run: node --test --test-concurrency=1 e2e/research.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { seed, sql } from './lib/db.mjs';
import { shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast, local, signUpOnApply } from './lib/ui.mjs';

before(async () => { await seed(); });
after(async () => { await closeContexts(); await close(); });

test('static site is "coming soon" and loads with its strict CSP (no console errors)', async () => {
  const { ctx, page } = await open(null, 'https://research.turon.one/');
  await page.getByText(/coming soon/i).first().waitFor();
  await shot(page, 'research-01-site');
  noProblems(ctx);
});

test('apply page before dates are set', async () => {
  const { ctx, page } = await open(null, 'https://research.turon.one/apply');
  await page.getByRole('heading', { name: 'Applications are not open' }).waitFor();
  noProblems(ctx);
});

test('Research lead opens the intake; there is no team size and no Vibe status switch', async () => {
  const { ctx, page } = await open('research.lead@test.local', 'https://admin.turon.one/research/round');
  await page.getByLabel('Applications open').fill(local(-1));
  await page.getByLabel('Applications close').fill(local(48));
  assert.equal(await page.getByLabel('Largest team').count(), 0, 'Research is individual');
  assert.equal(await page.getByRole('radio', { name: /Registration open/ }).count(), 0);
  await page.getByRole('button', { name: 'Save round' }).click();
  await toast(page, 'Round saved');
  noProblems(ctx);
});

test('student creates an account and applies alone (no team name, no code)', async () => {
  const { ctx, page } = await open(null, 'https://research.turon.one/apply');
  await signUpOnApply(page, 'Sabina Student', 'sabina@test.local');
  assert.equal(await page.getByRole('button', { name: 'Join a team' }).count(), 0);
  assert.equal(await page.getByLabel('Team name').count(), 0);
  await page.getByLabel('Phone').fill('+998 91 000 11 22');
  await page.locator('input[autocomplete=organization]').fill('Fergana School 5');
  await page.getByLabel(/What question or topic/).fill('How much water does cotton farming use in Fergana?');
  await page.getByLabel(/Why does it interest you/).fill('My family farms cotton.');
  await page.getByRole('button', { name: 'Send application' }).click();
  await page.getByText(/confirm the age and parent/).waitFor();
  await page.getByLabel(/I am 16 or older/).check();
  await page.getByRole('button', { name: 'Send application' }).click();
  await page.getByText('Under review').waitFor({ timeout: 15000 });
  assert.equal(await page.locator('[aria-label^="Team code"]').count(), 0);
  await shot(page, 'research-02-applied');
  noProblems(ctx);
});

test('student edits the answers while the intake is open', async () => {
  const { ctx, page } = await open('sabina@test.local', 'https://research.turon.one/apply');
  await page.getByRole('region', { name: 'Your answers' }).or(page.locator('section[aria-labelledby="answers-title"]')).getByRole('button', { name: /Edit/ }).click();
  await page.getByLabel(/Why does it interest you/).fill('My family farms cotton, and the canals are drying.');
  await page.getByRole('button', { name: /^Save/ }).click();
  await page.getByText('the canals are drying').waitFor();
  noProblems(ctx);
});

test('Vibe staff cannot see Research applications; Research reviewer rejects', async () => {
  const v = await open('vibe.reviewer@test.local', 'https://admin.turon.one/research/applications');
  assert.notEqual(new URL(v.page.url()).pathname, '/research/applications');
  const { ctx, page } = await open('research.reviewer@test.local', 'https://admin.turon.one/research/applications');
  await page.getByRole('button', { name: /Sabina Student/ }).click();
  await page.getByText('the canals are drying').waitFor();
  await page.getByRole('dialog').getByLabel(/Internal note/).fill('Good topic, too broad for now.');
  await page.getByRole('dialog').getByRole('button', { name: /^Reject/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo' }).waitFor();
  assert.equal(sql(`SELECT status FROM program_applications WHERE project = 'research'`), 'rejected');
  noProblems(ctx);
});

test('student sees the result but not the internal note', async () => {
  const { ctx, page } = await open('sabina@test.local', 'https://research.turon.one/apply');
  await page.getByText('Not accepted this time').waitFor();
  assert.equal(await page.getByText('too broad for now').count(), 0, 'internal notes stay internal');
  await shot(page, 'research-03-result');
  noProblems(ctx);
});
