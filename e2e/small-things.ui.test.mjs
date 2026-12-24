// Small things found by walking the admin panel as each person: buttons off the screen on a phone,
// a score typed too high, a server that doesn't answer.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fixtures } from './lib/fixtures.mjs';
import { sql } from './lib/db.mjs';
import { open, closeContexts, noProblems } from './lib/ui.mjs';
import { close } from './lib/browser.mjs';

const ADMIN = 'https://admin.turon.one';
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Tashkent', locale: 'en-GB' };
before(async () => { await fixtures(); });
afterEach(closeContexts);
after(close);

const onScreen = async (locator) => {
  const b = await locator.boundingBox();
  return !!b && b.x >= 0 && b.x + b.width <= 390 && b.height >= 32;
};

test('committees on a phone: Edit and Deactivate are on the screen', async () => {
  const { ctx, page } = await open('mun.lead@test.local', `${ADMIN}/committees`, PHONE);
  const name = sql(`SELECT name FROM committees WHERE is_active ORDER BY name LIMIT 1`);
  const edit = page.getByRole('button', { name: `Edit ${name}` });
  await edit.waitFor();
  assert.ok(await onScreen(edit), 'Edit');
  assert.ok(await onScreen(page.getByRole('button', { name: `Deactivate ${name}` })), 'Deactivate');
  await edit.click();
  await page.locator('input, textarea').first().waitFor();
  noProblems(ctx);
});

test('contact messages on a phone stay inside the page', async () => {
  const { ctx, page } = await open('mun.lead@test.local', `${ADMIN}/messages`, PHONE);
  const del = page.getByRole('button', { name: 'Delete' }).first();
  await del.waitFor();
  const card = await del.locator('xpath=ancestor::*[contains(@class,"border-l-4") or contains(@class,"bg-gray-50")][1]').boundingBox();
  assert.ok(card.x + card.width <= 390 - 8, `card ends at ${card.x + card.width}`);
  noProblems(ctx);
});

test('a score above the maximum is not quietly changed: the judge is told', async () => {
  const { ctx, page } = await open('debate.judge@test.local', `${ADMIN}/judging`, PHONE);
  const boxes = page.getByLabel(/for team A, out of/);
  await boxes.first().waitFor();
  for (const b of await boxes.all()) await b.fill('1');
  await boxes.first().fill('99');
  await page.getByText(/^Between 0 and \d+$/).waitFor();
  const save = page.getByRole('button', { name: /^(Save|Update)$/ }).first();
  assert.ok(await save.isDisabled());
  await boxes.first().fill('5');
  await save.click();
  await page.getByText(/^Team A scored/).first().waitFor();
  assert.ok(await page.getByLabel('Notes for team A').count());
  noProblems(ctx);
});

test('Telegram page when the server does not answer: says so and offers Try again', async () => {
  // Edge Functions don't run in the test copy, so this is what it looks like.
  const { page } = await open('owner@test.local', `${ADMIN}/telegram`, PHONE);
  await page.getByText('Could not check the Telegram login').last().waitFor();
  await page.getByRole('button', { name: 'Try again' }).waitFor();
});
