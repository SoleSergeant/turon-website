// Shared steps for the browser journeys (e2e/*.ui.test.mjs).
import assert from 'node:assert/strict';
import { PASSWORD } from './db.mjs';
import { context, signedIn, settle } from './browser.mjs';

export const TZ = 'Asia/Tashkent';
export const VIEW = { viewport: { width: 1280, height: 860 }, timezoneId: TZ, locale: 'en-GB' };
// A datetime-local value in Tashkent time, `h` hours from now.
export const local = (h) => new Date(Date.now() + h * 36e5).toLocaleString('sv-SE', { timeZone: TZ }).slice(0, 16).replace(' ', 'T');

export const contexts = [];
// A page signed in as `email` (or a visitor when email is null), opened at `url`.
export async function open(email, url, view = VIEW) {
  const ctx = await context(view);
  contexts.push(ctx);
  const page = email ? await signedIn(ctx, email) : await ctx.newPage();
  await page.goto(url);
  await settle(page);
  return { ctx, page };
}
export async function closeContexts() { for (const c of contexts.splice(0)) await c.close().catch(() => {}); }

export const noProblems = (ctx) => assert.deepEqual(ctx.problems, [], ctx.problems.join('\n'));
export const toast = (page, text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 8000 });

// The sign-up form on the Vibe / Research apply pages.
export async function signUpOnApply(page, name, email) {
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await page.getByText(`Signed in as ${email}`).waitFor({ timeout: 15000 });
}
