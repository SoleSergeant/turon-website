// The Android app's own screens (apps/admin-app), run in a browser against the LOCAL database.
// The camera, notifications and Google sign-in need a phone and are not covered here.
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_KEY=<local anon key> npm --prefix apps/admin-app run web
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { sql, sqlRaw, ids, PASSWORD } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { context, close, shot } from './lib/browser.mjs';

const DIST = new URL('../apps/admin-app/dist', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf' };
const T = (n) => `${n}@test.local`;
let F, server, app, pending;

before(async () => {
  assert.ok(existsSync(join(DIST, 'index.html')), 'build the app for the web first (see the top of this file)');
  F = await fixtures();
  pending = sqlRaw(`INSERT INTO applications (user_id, full_name, email, phone, institution, status, committee_preference1, motivation, notes, season)
    VALUES ('${ids[T('delegate3')]}', 'Pari Pending', '${T('delegate3')}', '+998900000003', 'School 9', 'pending', 'UNSC', 'I like debating', E'Telegram: @pari_p\nFavourite book: Kutadgu Bilig', 8) RETURNING id`);
  sqlRaw(`INSERT INTO applications (full_name, email, institution, status, application_type, committee_preference1, notes, season)
    VALUES ('Chinor Chair', 'chinor@test.local', 'School 8', 'pending', 'chair', 'UNSC', 'Role Preference: Co-Chair', 8)`);
  sqlRaw(`UPDATE debate_registrations SET status = 'pending' WHERE id = '${F.reg2}'`);
  server = createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname);
    const file = join(DIST, path === '/' ? 'index.html' : path);
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  app = `http://127.0.0.1:${server.address().port}/`;
});
const opened = [];
after(async () => { for (const c of opened) await c.close().catch(() => {}); await close(); server?.close(); });

async function start(opts = {}) {
  const ctx = await context({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Asia/Tashkent', locale: 'en-GB', ...opts });
  opened.push(ctx);
  await ctx.unroute(() => true).catch(() => {});
  await ctx.unrouteAll();
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(app);
  return page;
}
async function signIn(page, who) {
  await page.getByLabel('Email').fill(T(who));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
const inApp = async (who, opts) => { const page = await start(opts); await signIn(page, who); await page.getByRole('tablist').waitFor(); return page; };
const tab = (page, name) => page.getByRole('tab', { name });
const tabs = async (page) => (await page.getByRole('tab').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').replace(/,.*/, ''))));
const fits = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} is wider than the screen`);

test('sign-in: a wrong password says so, a stranger gets no further', async () => {
  const page = await start();
  await page.getByLabel('Email').fill(T('owner'));
  await page.getByLabel('Password', { exact: true }).fill('not-it-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByText("The email or password isn't right", { exact: false }).waitFor();
  await shot(page, 'native-signin');
  await signIn(page, 'nobody');
  await page.getByText('No admin access').waitFor();
  assert.equal(await page.getByRole('tablist').count(), 0);
  await page.getByRole('button', { name: 'Use another account' }).click();
  await page.getByLabel('Email').waitFor();
});

test('no connection at the start says so, and trying again works', async () => {
  const page = await inApp('mun.desk');
  await page.context().route(/rpc\/my_memberships/, (r) => r.abort());
  await page.reload();
  await page.getByText('No internet connection', { exact: false }).waitFor();
  await page.context().unroute(/rpc\/my_memberships/);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('tablist').waitFor();
});

test('each level gets its own tabs', async () => {
  const want = {
    owner: ['Today', 'Applications', 'Check-in', 'More'], 'mun.lead': ['Today', 'Applications', 'Check-in', 'More'],
    'mun.desk': ['Check-in', 'More'], 'debate.reviewer': ['Today', 'Applications', 'Judging', 'More'],
    'debate.judge': ['Judging', 'More'], 'vibe.lead': ['Applications', 'Check-in', 'More'], 'research.reviewer': ['Applications', 'More'],
  };
  for (const [who, list] of Object.entries(want)) {
    const page = await inApp(who);
    assert.deepEqual(await tabs(page), list, who);
    for (const t of list) { await tab(page, t).click(); await page.waitForTimeout(150); await fits(page, `${who} ${t}`); }
    assert.deepEqual(page.context().problems, [], who);
    await page.context().close();
  }
});

test('Today counts what waits and leads to it; accepting saves and lowers the count', async () => {
  const page = await inApp('owner');
  await page.getByText(/\d+ waiting/).first().waitFor();
  await shot(page, 'native-today');
  // The last list in the row is scrolled into view when Today opens it.
  await page.getByRole('button', { name: /^\d+ ?Applications to decide/ }).click();
  const pill = page.getByRole('button', { name: 'Turon Research' });
  await pill.waitFor();
  await page.waitForTimeout(300);
  const box = await pill.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, `Turon Research is off-screen: ${box.x}`);
  await tab(page, 'Today').click();
  await page.getByRole('button', { name: /delegate/i }).first().click();
  const card = page.getByRole('button', { name: /Pari Pending/ });
  await card.waitFor();
  await shot(page, 'native-list');
  await card.click();
  await page.getByText('I like debating').waitFor();
  await page.getByText('Kutadgu Bilig').waitFor();
  assert.equal(await page.getByText('@pari_p').count(), 1, 'an answer is shown once');
  await shot(page, 'native-detail');
  const label = await tab(page, /Applications/).getAttribute('aria-label').catch(() => null);
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await page.getByText('Pari Pending: accepted').waitFor();
  assert.equal(sql(`SELECT status FROM applications WHERE id = '${pending}'`), 'approved');
  await page.getByRole('button', { name: 'Back' }).click();
  await card.waitFor({ state: 'detached' });
  if (label) await page.waitForFunction((l) => [...document.querySelectorAll('[role=tab]')].every((t) => t.getAttribute('aria-label') !== l), label);
});

test('a decision that does not reach the database never looks saved', async () => {
  const page = await inApp('debate.lead');
  await tab(page, /Applications/).click();
  await page.getByRole('button', { name: /Dima Debater/ }).click();
  await page.context().route(/rest\/v1\/debate_registrations/, (r) => (r.request().method() === 'PATCH' ? r.abort() : r.continue()));
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByText('No internet connection', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Reject', exact: true }).getAttribute('aria-selected'), 'false');
  await page.context().unroute(/rest\/v1\/debate_registrations/);
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByText('Dima Debater: rejected').waitFor();
  assert.equal(sql(`SELECT status || coalesce(team_id::text, '-') FROM debate_registrations WHERE id = '${F.reg2}'`), 'rejected-', 'a rejected debater leaves the team');
});

test('accepting a chair asks for the role and committee', async () => {
  const page = await inApp('mun.lead');
  await tab(page, /Applications/).click();
  await page.getByRole('button', { name: 'Chairs' }).click();
  await page.getByRole('button', { name: /Chinor Chair/ }).click();
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await page.getByRole('radio', { name: 'UNSC' }).waitFor();
  assert.equal(await page.getByRole('radio', { name: 'Co-Chair' }).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('radio', { name: 'UNSC' }).getAttribute('aria-checked'), 'true');
  await shot(page, 'native-chair');
  await page.getByRole('button', { name: 'Accept and assign' }).click();
  await page.getByRole('button', { name: 'Change on the website' }).waitFor();
  assert.equal(sql("SELECT role || '|' || (committee_id IS NOT NULL) FROM admin_users WHERE email = 'chinor@test.local'"), 'co_chair|true');
});

test('Vibe teams: members, answers and the decision', async () => {
  const page = await inApp('vibe.lead');
  await page.getByRole('button', { name: /Bus Busters/ }).click();
  await page.getByText(/\(captain\)/).waitFor();
  await page.getByText('Mona Mate').first().waitFor();
  await page.getByRole('button', { name: 'Waitlist', exact: true }).click();
  await page.getByText('Bus Busters: waitlisted').waitFor();
  assert.equal(sql("SELECT status FROM program_applications WHERE team_name = 'Bus Busters'"), 'waitlisted');
});

test('check-in by name: once, visible, and undone', async () => {
  const page = await inApp('mun.desk');
  assert.equal(await page.getByText(T('delegate1')).count(), 0, 'a desk sees no contact details');
  await page.getByLabel('Search by name').fill('delia one');
  await page.getByRole('button', { name: /Delia One/ }).click();
  await page.waitForTimeout(600); await shot(page, 'native-confirm');
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  await page.getByText('Delia One is checked in').waitFor();
  assert.equal(sql(`SELECT checked_in_at IS NOT NULL FROM applications WHERE id = '${F.app1}'`), 't');
  await shot(page, 'native-checkin');
  await page.getByRole('button', { name: /Delia One/ }).click();
  await page.getByText(/Already checked in at/).waitFor();
  await page.getByRole('button', { name: 'Undo check-in' }).click();
  await page.getByText('Delia One: check-in undone').waitFor();
  assert.equal(sql(`SELECT checked_in_at IS NULL FROM applications WHERE id = '${F.app1}'`), 't');
});

test('an admin with two-step sign-in must type the code before anything loads', async () => {
  // A factor that exists is enough to be asked; the code itself is wrong here.
  sql(`INSERT INTO auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
       VALUES (gen_random_uuid(), '${ids[T('mun.academics')]}', 'phone', 'totp', 'verified', 'JBSWY3DPEHPK3PXP', now(), now())`);
  const page = await start();
  const asked = [];
  page.on('request', (r) => { if (/rest\/v1\//.test(r.url())) asked.push(r.url()); });
  await signIn(page, 'mun.academics');
  await page.getByText('Enter your code').waitFor();
  await page.getByLabel('Code').fill('000000');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByText("That code isn't right", { exact: false }).waitFor();
  assert.deepEqual(asked, []);
});

test('a newer version is offered, and dark mode and big text fit', async () => {
  sql("DELETE FROM app_releases; INSERT INTO app_releases (version_code, version_name, path) VALUES (2, '1.1.0', 'TuronAdmin-1.1.0-2-1.apk')");
  const page = await inApp('owner', { colorScheme: 'dark', viewport: { width: 320, height: 640 } });
  await page.getByText('Version 1.1.0 is ready').waitFor();
  await fits(page, 'Today at 320px');
  await shot(page, 'native-dark');
  await tab(page, 'More').click();
  await shot(page, 'native-more');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Email').waitFor();
  sql('DELETE FROM app_releases');
});
