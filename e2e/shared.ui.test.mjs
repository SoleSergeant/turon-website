// Shared pieces: signing in, admin sign-in routing, password reset by email (local Mailpit),
// and a project lead managing their own staff on the Accounts page.
// Run: node --test --test-concurrency=1 e2e/shared.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql, PASSWORD, anon } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const MAILPIT = 'http://127.0.0.1:54324';
before(async () => { await fixtures(); await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' }); });
after(async () => { await closeContexts(); await close(); });

test('delegate signs in on mun.turon.one; a wrong password shows an error', async () => {
  const { ctx, page } = await open(null, 'https://mun.turon.one/login');
  await page.getByLabel('Email Address').fill('delegate1@test.local');
  await page.locator('input[type=password]').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.getByText(/invalid|incorrect|wrong/i).first().waitFor();
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  // The failed attempt above is an expected 400 from the auth server.
  ctx.problems.splice(0, ctx.problems.length, ...ctx.problems.filter((p) => !/auth\/v1\/token|status of 400/.test(p)));
  noProblems(ctx);
});

test('admin sign-in sends each level to its first page; non-admins are refused', async () => {
  for (const [email, path] of [['vibe.desk@test.local', '/vibe/check-in'], ['debate.judge@test.local', '/judging'], ['research.reviewer@test.local', '/research/applications']]) {
    const { page } = await open(null, 'https://admin.turon.one/');
    await page.getByLabel('Email').fill(email);
    await page.locator('input[type=password]').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL((u) => u.pathname === path, { timeout: 15000 });
  }
  const { page } = await open(null, 'https://admin.turon.one/');
  await page.getByLabel('Email').fill('nobody@test.local');
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.getByText(/not an admin|no admin|access|not allowed|permission/i).first().waitFor();
  assert.equal(new URL(page.url()).pathname, '/');
});

test('password reset: email arrives, the link opens on mun.turon.one, the new password works', async () => {
  const { ctx, page } = await open(null, 'https://mun.turon.one/reset-password');
  await page.getByLabel('Email Address').fill('nobody@test.local');
  await page.getByRole('button', { name: 'Send Reset Link' }).click();
  let link;
  for (let i = 0; i < 20 && !link; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const list = await (await fetch(`${MAILPIT}/api/v1/messages`)).json();
    const msg = list.messages?.find((m) => m.To?.some((t) => t.Address === 'nobody@test.local'));
    if (msg) {
      const body = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
      link = (body.HTML || body.Text).match(/https?:\/\/[^"'\s<>]+verify[^"'\s<>]+/)?.[0]?.replace(/&amp;/g, '&');
    }
  }
  assert.ok(link, 'reset email with a link');
  assert.match(decodeURIComponent(link), /redirect_to=https:\/\/mun\.turon\.one\/reset-password-change/);
  // The local auth server is reached through the same proxy host the app uses.
  await page.goto(link.replace(/^http:\/\/127\.0\.0\.1:54321/, 'https://api.turon.test'));
  await page.waitForURL(/mun\.turon\.one\/reset-password-change/, { timeout: 15000 });
  await settle(page, 800);
  const boxes = page.locator('input[type=password]');
  for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).fill('New-pass-2026!');
  await page.getByRole('button', { name: 'Update Password' }).click();
  await page.getByText('Password updated').waitFor();
  const { error } = await anon().auth.signInWithPassword({ email: 'nobody@test.local', password: 'New-pass-2026!' });
  assert.ifError(error);
  await shot(page, 'shared-01-password-changed');
  noProblems(ctx);
});

test('Vibe lead adds a desk member; the Level list offers only Reviewer and Desk', async () => {
  const { ctx, page } = await open('vibe.lead@test.local', 'https://admin.turon.one/accounts');
  await page.getByRole('button', { name: 'Add access' }).click();
  await page.getByLabel('Full name').fill('Dina Desk');
  await page.getByLabel('Email').fill('dina.desk@test.local');
  const levels = await page.locator('label').filter({ hasText: /^Level/ }).locator('select').locator('option').allInnerTexts();
  assert.deepEqual(levels.map((l) => l.trim()).sort(), ['Desk', 'Reviewer']);
  await page.locator('label').filter({ hasText: /^Level/ }).locator('select').selectOption({ label: 'Desk' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await toast(page, 'Access added');
  assert.equal(sql(`SELECT project || ':' || role FROM admin_memberships WHERE email = 'dina.desk@test.local'`), 'vibe:desk');
  await page.getByRole('button', { name: 'Remove Vibe Turon · Desk from Dina Desk' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await toast(page, 'Access removed');
  assert.equal(sql(`SELECT count(*) FROM admin_memberships WHERE email = 'dina.desk@test.local'`), '0');
  noProblems(ctx);
});
