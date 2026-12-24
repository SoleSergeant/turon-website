// Public pages and forms: what they say while applications are closed, the contact form,
// the volunteer form with a parent's consent, and phone widths.
// Run: node --test --test-concurrency=1 e2e/public.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql, sqlRaw } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, shot, close, context } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
before(async () => { await fixtures(); });
after(async () => { await closeContexts(); await close(); });

test('while applications are closed no page sends people to the form', async () => {
  sqlRaw(`UPDATE form_settings SET is_open = false`);
  sqlRaw(`INSERT INTO site_content (key, value) VALUES ('debate', '{"registration_open": false}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  for (const path of ['committees', 'about', 'seasons/7']) {
    const { ctx, page } = await open(null, `https://mun.turon.one/${path}`);
    const main = page.getByRole('main');
    await main.getByRole('link', { name: 'Get notified on Telegram' }).first().waitFor();
    assert.equal(await main.locator('a[href="/register"]').count(), 0, path);
    noProblems(ctx);
  }
  const { ctx, page } = await open(null, 'https://debat.turon.one/');
  await page.getByRole('banner').getByRole('link', { name: 'Get notified' }).waitFor();
  await page.getByRole('main').getByRole('link', { name: 'Get notified on Telegram' }).first().waitFor();
  assert.equal(await page.getByRole('link', { name: /^Register/ }).count(), 0);
  noProblems(ctx);
});

test('when they open, the same buttons lead to the form', async () => {
  sqlRaw(`UPDATE form_settings SET is_open = true, opens_at = NULL, deadline = NULL`);
  const { page } = await open(null, 'https://mun.turon.one/committees');
  assert.equal(await page.getByRole('main').getByRole('link', { name: 'Apply as a delegate' }).getAttribute('href'), '/register');
});

test('updates page: out of the menu and honest while empty; dated and sorted once there is news', async () => {
  const empty = await open(null, 'https://mun.turon.one/event-updates');
  await empty.page.getByText('dates are not announced yet').waitFor();
  assert.equal(await empty.page.locator('a[href="/event-updates"]').count(), 0);
  sqlRaw(`INSERT INTO site_content (key, value) VALUES ('pages', '{"updates_items":[{"date":"2027-01-02","title":"Older","text":"x","url":""},{"date":"2027-02-01","title":"Newer","text":"y","url":""}]}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  const { page } = await open(null, 'https://mun.turon.one/event-updates');
  await page.getByText('1 February 2027').waitFor();
  assert.deepEqual(await page.getByRole('main').getByRole('heading', { level: 2 }).allInnerTexts(), ['Newer', 'Older']);
  sqlRaw(`DELETE FROM site_content WHERE key = 'pages'`);
});

test('contact form names what is missing, sends, and ignores bots', async () => {
  const { ctx, page } = await open(null, 'https://mun.turon.one/contact');
  await page.getByRole('button', { name: 'Send message' }).click();
  assert.equal(await page.getByLabel('Your name').getAttribute('aria-invalid'), 'true');
  assert.ok(await page.getByLabel('Your name').evaluate((el) => el === document.activeElement), 'focus on the first problem');
  const fill = async () => {
    await page.getByLabel('Your name').fill('Vera Visitor');
    await page.getByLabel('Email').fill('vera@test.local');
    await page.getByLabel('Subject').fill('Hello');
    await page.getByRole('textbox', { name: 'Message' }).fill('When is Season 8?');
  };
  await fill();
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('We have your message').waitFor();
  assert.equal(sql(`SELECT count(*) FROM contact_messages WHERE email = 'vera@test.local'`), '1');
  await page.getByRole('button', { name: 'Write another message' }).click();
  await fill();
  await page.locator('input[name=website]').evaluate((el) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'http://spam.test');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('We have your message').waitFor();
  assert.equal(sql(`SELECT count(*) FROM contact_messages WHERE email = 'vera@test.local'`), '1', 'the bot message is not saved');
  noProblems(ctx);
});

test('volunteer form: missing answers are named, under 16 needs a parent, then it is saved', async () => {
  sqlRaw(`UPDATE form_settings SET is_open = true, opens_at = NULL, deadline = NULL`);
  const { ctx, page } = await open('nobody@test.local', 'https://mun.turon.one/register/volunteer', PHONE);
  const next = page.getByRole('button', { name: /Next Step/ });
  await next.click();
  assert.ok(await page.locator('[aria-invalid=true]').count() >= 3);
  await shot(page, 'public-volunteer-missing');
  const year = new Date().getFullYear() - 14;
  await page.getByLabel(/^Full Name/).fill('Vali Volunteer');
  await page.getByLabel(/^Birthday/).fill(`${year}-01-01`);
  await page.getByLabel(/^Where do you live/).fill('Fergana');
  await page.getByLabel(/^Telegram username or phone/).fill('@vali');
  await next.click();
  await page.getByLabel(/^What will you bring/).fill('I can help at the door and take photos all day.');
  await next.click();
  await page.getByRole('heading', { name: 'Commitment & Review' }).waitFor();
  await shot(page, 'public-volunteer-last');
  assert.equal(await next.count(), 0, 'one set of buttons');
  const send = page.getByRole('button', { name: /Submit|Send/ });
  for (const box of await page.locator('input[type=checkbox]:not([name=guardianConsent])').all()) await box.check();
  for (const name of new Set(await page.locator('input[type=radio]').evaluateAll((els) => els.map((e) => e.name)))) await page.locator(`input[type=radio][name="${name}"]`).first().check();
  await send.click();
  await page.getByText(/confirm the age and parent/).first().waitFor();
  assert.equal(sql(`SELECT count(*) FROM volunteer_applications WHERE full_name = 'Vali Volunteer'`), '0');
  await page.locator('[name=guardianConsent]').check();
  await send.click();
  await toast(page, 'Application sent');
  assert.equal(sql(`SELECT count(*) FROM volunteer_applications WHERE full_name = 'Vali Volunteer'`), '1');
  noProblems(ctx);
});

test('admin lists fit a phone', async () => {
  const { page } = await open('owner@test.local', 'https://admin.turon.one/delegates', PHONE);
  for (const path of ['delegates', 'volunteers']) {
    await page.goto(`https://admin.turon.one/${path}`);
    await settle(page, 600);
    const [doc, main] = await page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('main').scrollWidth]);
    assert.ok(doc <= 390 && main <= 390, `${path}: page ${doc}px, content ${main}px`);
  }
});

test('the team page does not jump when the people arrive', async () => {
  sqlRaw(`DELETE FROM team_members`);
  sqlRaw(`INSERT INTO team_members (name, role, team, sort_order) SELECT 'Person ' || i, 'Media', CASE WHEN i < 5 THEN 'Leadership' ELSE 'TuronMUN' END, i FROM generate_series(1, 21) i`);
  const ctx = await context(PHONE);
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
  await page.route('**/rest/v1/team_members*', async (r) => { await new Promise((ok) => setTimeout(ok, 800)); await r.continue(); });
  await page.goto('https://team.turon.one/');
  await page.getByText('Person 21').first().waitFor();
  await settle(page, 600);
  const cls = await page.evaluate(() => window.cls);
  assert.ok(cls < 0.1, `layout shift ${cls}`);
  await ctx.close();
});

test('website text always reaches every part of the page, many first visits at once', async () => {
  // About 1 first visit in 27: the text came after a part of the page was drawn and before it was
  // listening, and that part kept the built-in text for good ("Register" while registration is closed).
  sqlRaw(`INSERT INTO site_content (key, value) VALUES ('debate', '{"intro": "The new intro", "registration_open": false}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  await (await open(null, 'https://debat.turon.one/register')).ctx.close(); // starts the browser and the server
  let visits = 0, stale = 0;
  const end = Date.now() + 30_000;
  // A new browser profile every time: with files already in the cache it doesn't happen.
  await Promise.all([1, 2, 3, 4].map(async () => {
    while (Date.now() < end) {
      const { ctx, page } = await open(null, 'https://debat.turon.one/');
      await page.waitForTimeout(200);
      visits++;
      if (!(await page.getByText('The new intro').count()) || await page.getByRole('link', { name: /^Register/ }).count()) stale++;
      await ctx.close();
    }
  }));
  console.log(`${visits} first visits, ${stale} with old text`);
    assert.equal(stale, 0);
});
