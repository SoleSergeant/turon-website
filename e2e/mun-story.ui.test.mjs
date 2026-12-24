// The parts of TuronMUN between seating and the next season: a chair grades a paper, writes an
// announcement and picks an award; the season closes; the next one starts clean for everybody.
// Run: node --test --test-concurrency=1 e2e/mun-story.ui.test.mjs   (after e2e/build.sh)
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const MUN = 'https://mun.turon.one', CHAIR = 'https://chair.turon.one';
const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Tashkent', locale: 'en-GB' };
const go = async (...a) => { const r = await open(...a); r.page.setDefaultTimeout(8000); return r; };
// Playwright calls an element with opacity 0 "visible"; people don't.
const seen = (locator) => locator.evaluate(async el => {
  await new Promise(r => setTimeout(r, 500));
  let o = 1;
  for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
  return o > 0.9;
});
before(async () => { await fixtures(); });
afterEach(closeContexts);
after(close);

test('position paper: a file that is too big is refused with the limit, a PDF is sent', async () => {
  const { ctx, page } = await go('delegate1@test.local', `${MUN}/dashboard/committee`, PHONE);
  await page.getByRole('tab', { name: 'Position paper' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(11e6) });
  await page.getByText(/bigger than 10 MB/).first().waitFor();
  noProblems(ctx);
  await page.locator('input[type=file]').setInputFiles({ name: "O'zbekiston — Франция.pdf", mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await toast(page, 'Position paper submitted');
});

test("a chair can see the review window, the announcement window and a delegate's paper", async () => {
  const { ctx, page } = await go('chair@test.local', `${CHAIR}/papers`, PHONE);
  await page.getByRole('button', { name: /Review/ }).first().click();
  assert.ok(await seen(page.getByText('Review the position paper')), 'the review window is not transparent');
  await page.locator('input[type=range]').fill('72');
  await page.getByLabel('Feedback').fill('Good work.\nAdd two sources.');
  await page.getByRole('button', { name: 'Submit Review' }).click();
  await toast(page, 'Review saved');
  await page.goto(`${CHAIR}/announcements`);
  await settle(page);
  await page.getByRole('button', { name: /New announcement/ }).first().click();
  assert.ok(await seen(page.getByRole('heading', { name: 'New announcement' })), 'the announcement window is not transparent');
  await page.goto(`${CHAIR}/delegates`);
  await settle(page);
  await page.getByRole('button', { name: 'Submitted, open' }).click();
  assert.ok(await seen(page.locator('.fixed h3').first()), "the paper's window is not transparent");
  noProblems(ctx);
});

test('next season starts clean for a returning delegate and for the new chair', async () => {
  sql(`UPDATE applications SET checked_in_at = now(), payment_status = 'paid' WHERE email = 'delegate1@test.local'`);
  const o = await go('owner@test.local', 'https://admin.turon.one/seasons');
  await o.page.getByLabel('Season number').fill('9');
  await o.page.getByLabel(/Type START SEASON 9/).fill('START SEASON 9');
  await o.page.getByRole('button', { name: 'Start season 9' }).click();
  await toast(o.page, 'Season 9');
  const { ctx, page } = await go('delegate1@test.local', `${MUN}/dashboard`, PHONE);
  await page.getByText("You haven't applied yet").waitFor();
  assert.equal(await page.getByText('Checked in').count(), 0);
  await page.goto(`${MUN}/dashboard/history`);
  await page.getByText('Season 8').first().waitFor();
  noProblems(ctx);
  sql(`UPDATE admin_users SET is_active = true WHERE email = 'chair@test.local'`); // chairs again in season 9
  const c = await go('chair@test.local', `${CHAIR}/delegates`, PHONE);
  await c.page.getByText('Nobody is seated in your committee yet.').waitFor();
  await c.page.goto(`${CHAIR}/papers`);
  await c.page.getByText('No position papers yet').waitFor();
});
