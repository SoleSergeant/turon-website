// TuronMUN in the browser: form closed -> open -> a delegate registers -> accepted -> paid ->
// seated -> chair sees them -> checked in -> season closed and kept in their history.
// Run: node --test --test-concurrency=1 e2e/mun.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const NAME = 'Dilnoza Delegate';
before(async () => { await fixtures(); });
after(async () => { await closeContexts(); await close(); });

test('form closed: the delegate form says so', async () => {
  const { ctx, page } = await open('delegate3@test.local', 'https://mun.turon.one/register/delegate');
  await page.getByText(/closed|not open/i).first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Next Step' }).count(), 0);
  await shot(page, 'mun-01-form-closed');
  noProblems(ctx);
});

test('academics open the delegate form', async () => {
  const { ctx, page } = await open('mun.academics@test.local', 'https://admin.turon.one/forms');
  await page.getByRole('button', { name: /Closed — not accepting applications/ }).click();
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await settle(page, 800);
  assert.equal(sql(`SELECT is_open FROM form_settings WHERE form_type = 'delegate'`), 't');
  noProblems(ctx);
});

test('delegate registers through all five steps (two committees: two preferences)', async () => {
  const { ctx, page } = await open('delegate3@test.local', 'https://mun.turon.one/register/delegate');
  // Nothing filled in: each missing answer is named beside its field, and the first one gets the focus.
  await page.getByRole('button', { name: 'Next Step' }).click();
  assert.equal(await page.getByLabel('School, university or workplace *').getAttribute('aria-invalid'), 'true');
  assert.ok(await page.evaluate(() => document.activeElement?.getAttribute('aria-invalid') === 'true'), 'focus on the first problem');
  await page.getByLabel('Full Name *').fill(NAME);
  await page.getByLabel('Telegram Username *').fill('@dilnoza');
  await page.getByLabel('School, university or workplace *').fill('Fergana School 7');
  await page.getByLabel('Date of Birth *').fill('2009-05-05');
  await page.getByLabel('Country and City *').fill('Uzbekistan, Fergana');
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByLabel('MUN Experience Level *').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByLabel('First Committee Preference *').selectOption('UNSC');
  await page.getByLabel('Second Committee Preference *').selectOption('WHO');
  assert.equal(await page.getByLabel(/Third Committee Preference/).count(), 0);
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.locator('textarea:visible').first().fill('Water security in the Fergana Valley.');
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByLabel(/Yes - I am aware/).check();
  await page.getByRole('checkbox', { name: /I confirm that all information/ }).click();
  await page.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }).click();
  assert.equal(await page.locator('[name=guardianConsent]').count(), 0, '17 years old: no parent question');
  await shot(page, 'mun-02-step5');
  await page.getByRole('button', { name: /Submit/ }).click();
  await toast(page, 'Application Submitted');
  const row = JSON.parse(sql(`SELECT row_to_json(a) FROM applications a WHERE full_name = '${NAME}'`));
  assert.equal(row.status, 'pending');
  assert.equal(row.season, 8);
  assert.equal(row.committee_preference3, '');
  assert.ok(row.payment_amount > 0, 'fee is set by the server');
  noProblems(ctx);
});

test('applying twice is refused with a clear message', async () => {
  const { ctx, page } = await open('delegate3@test.local', 'https://mun.turon.one/register/delegate');
  await page.getByText(/already (applied|submitted)/i).first().waitFor();
  noProblems(ctx);
});

test('academics accept and mark paid', async () => {
  const { ctx, page } = await open('mun.academics@test.local', 'https://admin.turon.one/delegates');
  await page.getByRole('tab', { name: /To review/ }).click();
  await page.getByLabel(`Status of ${NAME}`).selectOption('approved');
  await settle(page, 800);
  await page.getByRole('tab', { name: /^All/ }).click();
  await page.getByLabel(`Payment of ${NAME}`).selectOption('paid');
  await settle(page, 800);
  assert.equal(sql(`SELECT status || '/' || payment_status FROM applications WHERE full_name = '${NAME}'`), 'approved/paid');
  await shot(page, 'mun-03-accepted-paid');
  noProblems(ctx);
});

test('academics give a seat (UNSC, France)', async () => {
  const { ctx, page } = await open('mun.academics@test.local', 'https://admin.turon.one/allocation');
  await page.getByLabel('Assign a delegate to France').selectOption({ label: NAME });
  await settle(page, 1000);
  assert.equal(sql(`SELECT ca.country FROM country_assignments ca JOIN applications a ON a.id = ca.application_id WHERE a.full_name = '${NAME}'`), 'France');
  noProblems(ctx);
});

test('delegate dashboard shows the seat', async () => {
  const { ctx, page } = await open('delegate3@test.local', 'https://mun.turon.one/dashboard');
  await page.getByText('France').first().waitFor();
  await page.getByText('UNSC').first().waitFor();
  await shot(page, 'mun-04-dashboard-seated');
  noProblems(ctx);
});

test('chair sees the new delegate in their committee', async () => {
  const { ctx, page } = await open('chair@test.local', 'https://chair.turon.one/delegates');
  await page.getByText(NAME).first().waitFor();
  noProblems(ctx);
});

test('desk checks the delegate in', async () => {
  const { ctx, page } = await open('mun.desk@test.local', 'https://admin.turon.one/check-in');
  await page.getByLabel('Search people to check in').fill('Dilnoza');
  await settle(page, 500);
  const row = page.locator('li, tr, [role=listitem], div.rounded-lg').filter({ hasText: NAME }).last();
  await row.getByRole('button', { name: 'Check in' }).click();
  await page.getByRole('button', { name: 'Confirm & Check In' }).click();
  await settle(page, 1000);
  assert.notEqual(sql(`SELECT coalesce(checked_in_at::text, '') FROM applications WHERE full_name = '${NAME}'`), '');
  await shot(page, 'mun-05-checked-in');
  noProblems(ctx);
});

test('owner closes Season 8 and starts Season 9; it shows in the delegate\'s history', async () => {
  const { ctx, page } = await open('owner@test.local', 'https://admin.turon.one/seasons');
  await shot(page, 'mun-06-seasons');
  await page.getByLabel('Season number').fill('9');
  await page.getByLabel(/Type START SEASON 9 to confirm/).fill('START SEASON 9');
  await page.getByRole('button', { name: 'Start season 9' }).click();
  await toast(page, 'Season 9');
  await settle(page, 1000);
  assert.equal(sql(`SELECT number FROM seasons WHERE is_current`), '9');
  assert.ok(Number(sql(`SELECT count(*) FROM participations WHERE email = 'delegate3@test.local'`)) >= 1, 'Season 8 is kept in participations');
  const d = await open('delegate3@test.local', 'https://mun.turon.one/dashboard/history');
  await d.page.getByText(/Season 8/).first().waitFor();
  noProblems(ctx);
  noProblems(d.ctx);
});
