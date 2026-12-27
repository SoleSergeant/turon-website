// Vibe Turon in the browser, from "coming soon" to next year's round.
// Real pages (dist/) on real host names, local Supabase, Tashkent time.
// Run: node --test --test-concurrency=1 e2e/vibe.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { seed, sql } from './lib/db.mjs';
import { settle, shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast, local, signUpOnApply } from './lib/ui.mjs';

const as = open;

before(async () => { await seed(); });
after(async () => { await closeContexts(); await close(); });

test('status set to Registration open but no dates: the landing still says coming soon', async () => {
  sql(`INSERT INTO site_content (key, value) VALUES ('vibe', '{"status":"open"}') ON CONFLICT (key) DO UPDATE SET value = '{"status":"open"}'`);
  const { ctx, page } = await as(null, 'https://vibe.turon.one/');
  await page.getByText(/Coming soon/i).first().waitFor();
  assert.equal(await page.getByRole('link', { name: /^Register/i }).count(), 0, 'no Register button that leads to a closed form');
  noProblems(ctx);
});

test('coming soon: landing shows Telegram, apply page says not open yet', async () => {
  const { ctx, page } = await as(null, 'https://vibe.turon.one/');
  await page.getByText(/Coming soon/i).first().waitFor();
  assert.ok(await page.getByRole('link', { name: /Telegram/i }).first().isVisible());
  assert.equal(await page.getByRole('link', { name: /^Register/i }).count(), 0);
  await page.goto('https://vibe.turon.one/apply');
  await page.getByRole('heading', { name: 'Applications are not open' }).waitFor();
  await shot(page, 'vibe-01-coming-soon-apply');
  noProblems(ctx);
});

test('Vibe lead opens the round (dates); the site follows the dates', async () => {
  const { ctx, page } = await as('vibe.lead@test.local', 'https://admin.turon.one/vibe/round');
  await page.getByText('Closed: set both dates to open it').waitFor();
  await page.getByLabel('Applications open').fill(local(-1));
  await page.getByLabel('Applications close').fill(local(24 * 7));
  await page.getByRole('button', { name: 'Save round' }).click();
  await toast(page, 'Round saved');
  await page.getByText(/^Open now, until/).waitFor();
  await page.getByRole('radio', { name: /Follow the dates/ }).waitFor();
  assert.equal(await page.getByRole('radio', { name: /Follow the dates/ }).getAttribute('aria-checked'), 'true');
  await page.getByText('Now: Register button (applications are open)').waitFor();
  await shot(page, 'vibe-02-round-open');
  noProblems(ctx);
});

test('landing now leads to the apply form', async () => {
  const { ctx, page } = await as(null, 'https://vibe.turon.one/');
  const reg = page.getByRole('link', { name: /Register/i }).first();
  await reg.waitFor();
  assert.match(await reg.getAttribute('href'), /\/apply$/);
  await reg.click();
  await page.waitForURL('**/apply');
  await page.getByText('Sign in or create an account to start your application.').waitFor();
  noProblems(ctx);
});

const S = {};
test('captain creates an account on the apply page and applies as a team', async () => {
  const { ctx, page } = await as(null, 'https://vibe.turon.one/apply');
  await signUpOnApply(page, 'Kamola Captain', 'kamola@test.local');
  // Sending with nothing filled marks every empty field and moves to the first one.
  await page.getByRole('button', { name: 'Send application' }).click();
  await page.getByText('Please fill this in.').nth(2).waitFor();
  assert.equal(await page.getByLabel('Phone').evaluate((el) => el === document.activeElement), true, 'the first empty field has the focus');
  await page.getByLabel('Phone').fill('+998 90 111 22 33');
  await page.getByLabel(/School/).fill('Presidential School');
  await page.getByLabel('Grade or year').fill('11');
  await page.getByLabel('Team name').fill('Route Finders');
  await page.getByLabel(/What do you want to build/).fill('A bus timetable for Fergana');
  await page.getByLabel(/Why does this problem matter/).fill('Buses are often late');
  await page.getByLabel(/What skills does your team bring/).fill('Code and design');
  await page.getByLabel('Some of us do').check();
  await page.getByLabel(/I am 16 or older/).check();
  await page.getByRole('button', { name: 'Send application' }).click();
  await page.getByText('Under review').waitFor({ timeout: 15000 });
  S.code = (await page.locator('[aria-label^="Team code"]').first().innerText()).trim();
  assert.match(S.code, /^[A-HJ-NP-Z2-9]{6}$/);
  await shot(page, 'vibe-03-applied');
  noProblems(ctx);
});

test('teammate signs up and joins with the code (lower-case, spaces)', async () => {
  const { ctx, page } = await as(null, 'https://vibe.turon.one/apply');
  await signUpOnApply(page, 'Timur Teammate', 'timur@test.local');
  await page.getByRole('button', { name: 'Join a team' }).click();
  await page.getByLabel('Team code').fill(` ${S.code.toLowerCase().slice(0, 3)} ${S.code.toLowerCase().slice(3)} `);
  await page.getByLabel('Phone').fill('+998 90 444 55 66');
  await page.getByLabel(/School/).fill('School 21');
  await page.getByLabel(/I am 16 or older/).check();
  await page.getByRole('button', { name: 'Join the team' }).click();
  await page.getByText('Route Finders').first().waitFor({ timeout: 15000 });
  await page.getByText('Kamola Captain').waitFor();
  await shot(page, 'vibe-04-joined');
  noProblems(ctx);
});

test('reviewer finds the team, reads it and accepts', async () => {
  const { ctx, page } = await as('vibe.reviewer@test.local', 'https://admin.turon.one/vibe/applications');
  await page.getByRole('button', { name: /Route Finders/ }).click();
  await page.getByText('A bus timetable for Fergana').waitFor();
  await page.getByText('timur@test.local').waitFor();
  // Owner-only tools are not shown to reviewers.
  assert.equal(await page.getByRole('button', { name: /Export|CSV/i }).count(), 0, 'CSV export is owner-only');
  assert.equal(await page.getByRole('button', { name: /Email their results|Send decision/i }).count(), 0, 'decision emails are owner-only');
  await page.getByRole('dialog').getByRole('button', { name: /^Accept/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo' }).waitFor();
  await settle(page, 600);
  assert.equal(sql(`SELECT status FROM program_applications WHERE team_name = 'Route Finders'`), 'accepted');
  await shot(page, 'vibe-05-accepted');
  noProblems(ctx);
});

test('captain sees the decision', async () => {
  const { ctx, page } = await as('kamola@test.local', 'https://vibe.turon.one/apply');
  await page.getByText(/accepted/i).first().waitFor();
  await shot(page, 'vibe-06-captain-accepted');
  noProblems(ctx);
});

test('desk checks the team in, seeing names only', async () => {
  const { ctx, page } = await as('vibe.desk@test.local', 'https://admin.turon.one/vibe/check-in');
  await page.getByText('Timur Teammate').waitFor();
  assert.equal(await page.getByText('timur@test.local').count(), 0, 'no contact details at the desk');
  assert.equal(await page.getByText('+998').count(), 0, 'no phone numbers at the desk');
  for (const box of await page.getByRole('checkbox').all()) {
    await box.click();
    await page.waitForFunction((el) => el.checked, await box.elementHandle());
  }
  await settle(page, 600);
  assert.equal(sql(`SELECT count(*) FROM program_members WHERE checked_in_at IS NOT NULL`), '2');
  await shot(page, 'vibe-07-checked-in');
  noProblems(ctx);
});

test('lead closes the event: status Finished, landing shows it', async () => {
  const { ctx, page } = await as('vibe.lead@test.local', 'https://admin.turon.one/vibe/round');
  await page.getByRole('radio', { name: /Finished/ }).click();
  await toast(page, 'Vibe Turon site: Finished');
  const pub = await ctx.newPage();
  await pub.goto('https://vibe.turon.one/');
  await settle(pub);
  assert.equal(await pub.getByRole('link', { name: /^Register/i }).count(), 0);
  await shot(pub, 'vibe-08-finished-landing');
  noProblems(ctx);
});

test('owner starts Vibe Turon 2028: new round closed, questions kept, old team still listed in admin', async () => {
  const { ctx, page } = await as('owner@test.local', 'https://admin.turon.one/vibe/round');
  await page.getByLabel('Name').fill('Vibe Turon 2028');
  await page.getByRole('button', { name: /Start/ }).last().click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Start round' }).click();
  await toast(page, 'New round started');
  await page.getByRole('heading', { name: 'Vibe Turon 2028' }).waitFor();
  await page.getByText('Closed: set both dates to open it').waitFor();
  assert.equal(sql(`SELECT jsonb_array_length(questions) FROM program_rounds WHERE name = 'Vibe Turon 2028'`), '4');
  await page.goto('https://admin.turon.one/vibe/applications');
  await settle(page);
  await page.getByLabel('Round').selectOption({ label: 'Vibe Turon 2027' });
  await page.getByRole('button', { name: /Route Finders/ }).waitFor();
  noProblems(ctx);
});

test('captain on the apply page after the new round started', async () => {
  const { ctx, page } = await as('kamola@test.local', 'https://vibe.turon.one/apply');
  await page.getByRole('heading', { name: /not open/ }).waitFor();
  await shot(page, 'vibe-09-new-round-captain');
  noProblems(ctx);
});
