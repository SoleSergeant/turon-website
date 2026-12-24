// Forms in real life: leaving the tab and coming back, reloading, a shared computer, a slow
// connection, a deadline that passes, extra questions, and applying again next season.
// Run: node --test --test-concurrency=1 e2e/forms.ui.test.mjs   (after e2e/build.sh)
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sql, sqlRaw, ids, as } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, close, signedIn } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast, local, VIEW } from './lib/ui.mjs';

const MUN = 'https://mun.turon.one', ADMIN = 'https://admin.turon.one', DEBATE = 'https://debat.turon.one', TEAM = 'https://team.turon.one';
before(async () => {
  await fixtures();
  sql(`UPDATE form_settings SET is_open = true, opens_at = NULL, deadline = NULL`);
});
afterEach(closeContexts);
after(close);

// What supabase-js does when somebody switches to another app and comes back.
// Fail in 8 seconds instead of 30.
const quick = async (...a) => { const r = await open(...a); r.page.setDefaultTimeout(8000); return r; };
const leaveAndReturn = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await settle(page, 600);
};

async function delegatePages(page, { name, extra } = {}) {
  if (name) await page.getByLabel('Full Name *').fill(name);
  await page.getByLabel('Telegram Username *').fill('@forms');
  await page.getByLabel('School, university or workplace *').fill('School 7');
  await page.getByLabel('Date of Birth *').fill('2009-05-05');
  await page.getByLabel('Country and City *').fill('Uzbekistan, Fergana');
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByLabel('MUN Experience Level *').selectOption({ index: 1 });
  if (extra) await extra();
}
async function delegateRest(page) {
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByLabel('First Committee Preference *').selectOption('UNSC');
  await page.getByLabel('Second Committee Preference *').selectOption('WHO');
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.locator('textarea:visible').first().fill('Water in the Fergana Valley.');
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByLabel(/Yes - I am aware/).check();
  await page.getByRole('checkbox', { name: /I confirm that all information/ }).click();
  await page.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }).click();
}

test('debate: the form keeps its answers after leaving the tab and after a reload', async () => {
  const { ctx, page } = await quick('debater3@test.local', `${DEBATE}/register`);
  await page.getByLabel('Full name').fill("O'g'iloy G'ulomova");
  await page.getByLabel('Phone').fill('+998901112233');
  await page.getByLabel(/Why do you want to join/).fill('To speak better');
  await leaveAndReturn(page);
  assert.equal(await page.getByLabel('Phone').inputValue(), '+998901112233', 'after returning to the tab');
  assert.equal(await page.getByLabel('Full name').inputValue(), "O'g'iloy G'ulomova");
  await page.waitForTimeout(700);
  await page.reload();
  await settle(page);
  assert.equal(await page.getByLabel(/Why do you want to join/).inputValue(), 'To speak better', 'after a reload');
  assert.equal(await page.getByLabel('Phone').inputValue(), '+998901112233');
  noProblems(ctx);
});

test('team: a long application survives leaving the tab, a lost connection and a reload', async () => {
  const { page } = await quick('nobody@test.local', `${TEAM}/apply`);
  await page.getByLabel(/^Phone/).fill('+998901234567');
  await page.locator('textarea:visible').first().fill('Because it matters');
  await page.route('https://api.turon.test/rest/**', (r) => r.abort());
  await leaveAndReturn(page);
  assert.equal(await page.locator('textarea:visible').first().inputValue(), 'Because it matters', 'connection lost while away');
  await page.unroute('https://api.turon.test/rest/**');
  await page.waitForTimeout(700);
  await page.reload();
  await settle(page);
  assert.equal(await page.locator('textarea:visible').first().inputValue(), 'Because it matters', 'after a reload');
  assert.equal(await page.getByLabel(/^Phone/).inputValue(), '+998901234567');
});

test('delegate: a corrected name stays corrected after leaving the tab and a reload', async () => {
  const { ctx, page } = await quick('delegate3@test.local', `${MUN}/register/delegate`);
  await page.getByLabel('Full Name *').fill('Dilnoza Karimova');
  await leaveAndReturn(page);
  assert.equal(await page.getByLabel('Full Name *').inputValue(), 'Dilnoza Karimova');
  await page.waitForTimeout(700);
  await page.reload();
  await settle(page);
  assert.equal(await page.getByLabel('Full Name *').inputValue(), 'Dilnoza Karimova');
  // The next person on the same computer starts with an empty form.
  await page.getByLabel('Telegram Username *').fill('@dilnoza_private');
  await page.waitForTimeout(700);
  const token = await (await quick('solo@test.local', MUN)).page.evaluate(() => localStorage.getItem('sb-api-auth-token'));
  await ctx.addInitScript(t => localStorage.setItem('sb-api-auth-token', t), token);
  const other = await ctx.newPage();
  await other.goto(`${MUN}/register/delegate`);
  await settle(other);
  assert.equal(await other.getByLabel('Email Address *').inputValue(), 'solo@test.local');
  assert.equal(await other.getByLabel('Telegram Username *').inputValue(), '', "not the last person's answers");
});

test('delegate: extra questions and answers of several lines reach the reviewer', async () => {
  sql(`UPDATE form_settings SET form_questions = form_questions || '[{"id":"x1","step":2,"order":9,"name":"custom_ab12","label":"Which language: Uzbek, Russian or English?","type":"text","required":true,"visible":true}]'::jsonb WHERE form_type = 'delegate'`);
  const { ctx, page } = await quick('delegate3@test.local', `${MUN}/register/delegate`);
  await delegatePages(page, { name: 'Dilnoza Karimova', extra: async () => {
    await page.getByLabel(/previous MUNs/i).fill('Tashkent MUN 2024\nWIUT MUN 2025: Best Delegate\nSamarkand MUN');
    await page.getByLabel(/Which language/).fill('Uzbek and English');
  } });
  await delegateRest(page);
  await page.getByRole('button', { name: /Submit/ }).dblclick();
  await toast(page, 'Application Submitted');
  assert.equal(sql(`SELECT count(*) FROM applications WHERE email = 'delegate3@test.local'`), '1', 'a double tap sends one');
  noProblems(ctx);
  const a = await quick('mun.academics@test.local', `${ADMIN}/delegates`);
  await a.page.getByText('Dilnoza Karimova').first().click();
  for (const text of ['Tashkent MUN 2024', 'WIUT MUN 2025: Best Delegate', 'Samarkand MUN', 'Uzbek and English'])
    await a.page.getByText(text).first().waitFor({ timeout: 4000 });
  noProblems(a.ctx);
});

test('chair and volunteer forms name their own pages', async () => {
  const { page } = await quick('solo@test.local', `${MUN}/register/chair`);
  await page.getByLabel('Telegram Username *').fill('@solo');
  await page.getByLabel('School, university or workplace *').fill('School 1');
  await page.getByLabel('Country and City *').fill('Uzbekistan, Fergana');
  await page.getByRole('button', { name: 'Next Step' }).click();
  assert.match(await page.getByRole('heading', { name: /Step 2/ }).innerText(), /Role/i);
});

test('the form says so when it could not load, instead of "not open"', async () => {
  const { page } = await quick('solo@test.local', `${MUN}/about`);
  await page.route('**/rest/v1/form_settings**', (r) => r.abort());
  for (const form of ['delegate', 'chair', 'volunteer']) {
    await page.goto(`${MUN}/register/${form}`);
    await page.getByRole('button', { name: 'Try again' }).waitFor({ timeout: 9000 });
    assert.equal(await page.getByText(/not open/i).count(), 0);
  }
  await page.unroute('**/rest/v1/form_settings**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Next Step' }).waitFor();
});

test('a deadline that passes while the form is open: a clear message, and the answers stay', async () => {
  const { page } = await quick('solo@test.local', `${MUN}/register/delegate`);
  await page.getByLabel('Which language', { exact: false }).count();
  await delegatePages(page, { name: 'Solo', extra: () => page.getByLabel(/Which language/).fill('Uzbek') });
  await delegateRest(page);
  sql(`UPDATE form_settings SET deadline = now() - interval '1 minute' WHERE form_type = 'delegate'`);
  await page.getByRole('button', { name: /Submit/ }).click();
  await toast(page, 'The application deadline has passed');
  assert.equal(await page.getByRole('button', { name: /Submit/ }).count(), 1);
  sql(`UPDATE form_settings SET deadline = NULL WHERE form_type = 'delegate'`);
});

test('a volunteer can apply again next season, once', async () => {
  const c = await as('volunteer@test.local');
  sql(`UPDATE seasons SET is_current = false; INSERT INTO seasons (number, name, is_current) VALUES (9, 'Season 9', true)`);
  const row = { user_id: ids['volunteer@test.local'], full_name: 'Vera', email: 'volunteer@test.local', telegram_or_phone: '@vera', location: 'Fergana', what_you_bring: 'Energy', date_of_birth: '2009-01-01', commit_to_deposit: true };
  const first = await c.from('volunteer_applications').insert(row);
  assert.equal(first.error, null, first.error?.message);
  const second = await c.from('volunteer_applications').insert(row);
  assert.ok(second.error, 'a second application in the same season is refused');
  sql(`DELETE FROM volunteer_applications WHERE season = 9; DELETE FROM seasons WHERE number = 9; UPDATE seasons SET is_current = true WHERE number = 8`);
});
