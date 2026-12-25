// The admin redesign: Today (cross-project home), the menu every level sees,
// "View as" (owner preview, read-only) and counts that follow decisions.
// Run: node --test --test-concurrency=1 e2e/admin.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sql, sqlRaw, ids } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const ADMIN = 'https://admin.turon.one';
let F;
before(async () => { F = await fixtures(); });
after(async () => { await closeContexts(); await close(); });

/** Menu entries as a person reads them (counts and screen-reader words removed). */
async function menu(page) {
  const nav = page.getByRole('navigation', { name: 'Admin menu' });
  await nav.waitFor();
  const texts = await nav.locator('a, button').allInnerTexts();
  return texts.map((t) => t.replace(/\b\d+\+?\b|waiting/g, '').replace(/\s+/g, ' ').trim())
    .filter((t) => t && t !== 'View website' && t !== 'Log out' && t !== 'App and notifications');
}

/** Every menu link + the tabs of its group: each must open without being sent elsewhere. */
async function everyPageOpens(page) {
  const nav = page.getByRole('navigation', { name: 'Admin menu' });
  const hrefs = [...new Set(await nav.locator('a[href^="/"]:not([target])').evaluateAll((as) => as.map((a) => a.getAttribute('href'))))];
  const seen = new Set();
  for (const href of hrefs) {
    await page.goto(`${ADMIN}${href}`);
    await settle(page, 400);
    assert.equal(new URL(page.url()).pathname, href.split('?')[0], `menu link ${href} opens`);
    seen.add(href);
    const tabs = await page.locator('header nav a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    for (const t of tabs) {
      if (seen.has(t)) continue;
      seen.add(t);
      await page.goto(`${ADMIN}${t}`);
      await settle(page, 400);
      assert.equal(new URL(page.url()).pathname, t.split('?')[0], `tab ${t} opens`);
    }
  }
  return seen.size;
}

const LEVELS = [
  ['owner@test.local', '/today', ['Today', 'TuronMUN', 'Turon Debate', 'Vibe Turon', 'Turon Research', 'Telegram', 'Website text', 'People and access', 'Activity log']],
  ['mun.lead@test.local', '/dashboard', ['Overview', 'Applications', 'Committees and seats', 'Programme', 'Check-in', 'Awards and certificates', 'Messages', 'People and access']],
  ['mun.academics@test.local', '/dashboard', ['Overview', 'Applications', 'Committees and seats', 'Programme', 'Check-in', 'Awards and certificates', 'Messages']],
  ['mun.logistics@test.local', '/dashboard', ['Overview', 'Applications', 'Check-in']],
  ['mun.desk@test.local', '/check-in', ['Check-in']],
  ['debate.lead@test.local', '/debate-home', ['Overview', 'Registrations', 'Check-in', 'Event day', 'Judging', 'Certificates', 'People and access']],
  ['debate.reviewer@test.local', '/debate-home', ['Overview', 'Registrations', 'Judging']],
  ['debate.judge@test.local', '/judging', ['Judging']],
  ['debate.desk@test.local', '/debate-check-in', ['Check-in']],
  ['vibe.lead@test.local', '/vibe/applications', ['Applications', 'Round', 'Check-in', 'People and access']],
  ['vibe.reviewer@test.local', '/vibe/applications', ['Applications']],
  ['vibe.desk@test.local', '/vibe/check-in', ['Check-in']],
  ['research.lead@test.local', '/research/applications', ['Applications', 'School', 'Round', 'People and access']],
  ['research.reviewer@test.local', '/research/applications', ['Applications']],
];

test('each level lands on its home and sees only its menu; every entry opens', async () => {
  let pages = 0;
  for (const [email, home, expected] of LEVELS) {
    const { ctx, page } = await open(email, `${ADMIN}/today`);
    await page.waitForURL((u) => u.pathname === home, { timeout: 15000 });
    assert.deepEqual(await menu(page), expected, `${email} menu`);
    await shot(page, `admin-menu-${email.split('@')[0]}`);
    pages += await everyPageOpens(page);
    // The Telegram page asks the telegram-login Edge Function for its state; the local
    // stack runs without Edge Functions (setup.sh: -x edge-runtime), so that call alone fails here.
    const tg = ctx.problems.some((p) => /functions\/v1\/telegram-login/.test(p));
    if (tg) ctx.problems.splice(0, ctx.problems.length, ...ctx.problems.filter((p) => !/telegram-login|status of 503/.test(p)));
    noProblems(ctx);
  }
  assert.ok(pages >= 60, `opened ${pages} pages`);
});

test('owner Today: counts match the database, grouped by project, each line opens its page', async () => {
  const round = sql("SELECT id FROM program_rounds WHERE project = 'team' AND is_current");
  const join = sqlRaw(`INSERT INTO program_applications (round_id, project, captain_id, answers) VALUES ('${round}', 'team', '${ids['delegate3@test.local']}', '{}') RETURNING id`);
  sqlRaw(`INSERT INTO program_members (application_id, round_id, user_id, is_captain, full_name, email) VALUES ('${join}', '${round}', '${ids['delegate3@test.local']}', true, 'Tina Team', 'delegate3@test.local') RETURNING id`);
  const want = {
    team: 1,
    volunteers: +sql(`SELECT count(*) FROM volunteer_applications WHERE status = 'pending' AND season = 8`),
    messages: +sql(`SELECT count(*) FROM contact_messages WHERE responded_at IS NULL`),
    vibe: +sql(`SELECT count(*) FROM program_applications a JOIN program_rounds r ON r.id = a.round_id WHERE r.project = 'vibe' AND r.is_current AND a.status = 'pending'`),
    research: +sql(`SELECT count(*) FROM program_applications a JOIN program_rounds r ON r.id = a.round_id WHERE r.project = 'research' AND r.is_current AND a.status = 'pending'`),
  };
  const sum = Object.values(want).reduce((a, b) => a + b, 0);
  assert.ok(want.messages >= 1 && want.vibe >= 1 && want.research >= 1, JSON.stringify(want));
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/today`);
  await page.getByRole('heading', { level: 2, name: new RegExp(`^${sum} waiting`) }).waitFor({ timeout: 15000 });
  const row = (label) => page.locator('li').filter({ hasText: label }).first();
  assert.match(await row('Unanswered messages').innerText(), new RegExp(`^${want.messages}\\b`));
  assert.match(await row('Team applications to decide').innerText(), new RegExp(`^${want.vibe}\\b`));
  if (want.volunteers) assert.match(await row('Volunteer applications').innerText(), new RegExp(`^${want.volunteers}\\b`));
  assert.equal(await page.getByRole('heading', { level: 3, name: /Turon Debate/ }).count(), 0, 'no empty Debate card');
  // Projects strip and sidebar counts agree with the cards.
  await page.getByRole('heading', { name: 'Projects', level: 3 }).waitFor();
  const today = await page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link', { name: /^Today/ }).innerText();
  assert.match(today, new RegExp(`${sum}`));
  await shot(page, 'admin-today-owner');
  await row('Team applications to decide').getByRole('link').click();
  await page.waitForURL((u) => u.pathname === '/vibe/applications');
  // Applications to join the team open in the panel itself, and a decision lowers the count.
  await page.goto(`${ADMIN}/today`);
  await page.getByRole('heading', { level: 3, name: /Turon team/ }).waitFor();
  await row('Applications to join the team').getByRole('link', { name: /Review/ }).click();
  await page.waitForURL((u) => u.pathname === '/team/applications');
  await page.getByText('Tina Team').first().waitFor();
  assert.equal(await page.getByRole('banner').getByText('Vibe Turon').count(), 0, 'no project named on the team page');
  await shot(page, 'admin-team-applications');
  sql(`UPDATE program_applications SET status = 'accepted' WHERE id = '${join}'`);
  await page.goto(`${ADMIN}/today`);
  await page.getByRole('heading', { level: 2, name: new RegExp(`^${sum - 1} waiting`) }).waitFor();
  assert.equal(await page.getByText('Applications to join the team').count(), 0);
  sql(`DELETE FROM program_applications WHERE id = '${join}'`);
  noProblems(ctx);
  const lead = await open('mun.lead@test.local', `${ADMIN}/team/applications`);
  await lead.page.waitForURL((u) => u.pathname !== '/team/applications');
});

test('Today alerts: Telegram only when it stopped by itself; red first', async () => {
  const had = sql(`SELECT count(*) FROM telegram_sender WHERE id = 1`) === '1';
  if (!had) sql(`INSERT INTO telegram_sender (id) VALUES (1)`);
  sql(`UPDATE telegram_sender SET enabled = false, stop_reason = NULL WHERE id = 1`);
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/today`);
  await page.getByRole('heading', { level: 2 }).filter({ hasText: 'waiting' }).waitFor();
  assert.equal(await page.getByText('Telegram sender', { exact: false }).count(), 0, 'switched off on purpose: no alert');
  sql(`UPDATE telegram_sender SET stop_reason = 'The Telegram login expired' WHERE id = 1`);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await page.getByText('stopped by itself: The Telegram login expired').waitFor();
  await page.getByRole('heading', { level: 2, name: /1 needs attention/ }).waitFor();
  await shot(page, 'admin-today-alert');
  sql(`UPDATE telegram_sender SET stop_reason = NULL WHERE id = 1`);
  noProblems(ctx);
});

test('project dropdown switches project; Telegram and website text live once, in the Turon section', async () => {
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/delegates`);
  const select = page.getByLabel('Project', { exact: true });
  assert.equal(await select.inputValue(), 'mun');
  await select.selectOption('debate');
  await page.waitForURL((u) => u.pathname === '/debate-home');
  // The address changes a moment before the page does.
  await page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link', { name: 'Registrations' }).waitFor();
  assert.deepEqual(await menu(page), ['Today', 'Overview', 'Registrations', 'Check-in', 'Event day', 'Judging', 'Certificates',
    'Telegram', 'Website text', 'People and access', 'Activity log']);
  await page.getByRole('link', { name: 'Website text' }).click();
  await page.waitForURL((u) => u.pathname === '/content');
  await page.locator('header nav a').first().waitFor();
  const tabs = await page.locator('header nav a').allInnerTexts();
  assert.deepEqual(tabs, ['All sections', 'Turon Debate', 'Vibe Turon', 'Emails', 'Project launch']);
  noProblems(ctx);
});

test('View as: owner previews a Vibe reviewer; decisions are not saved; exit returns to Today', async () => {
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/today`);
  await page.getByRole('button', { name: 'View as another level' }).click();
  const dialog = page.getByRole('dialog', { name: 'View the admin as…' });
  await dialog.getByRole('radio', { name: 'Vibe Turon' }).check();
  await dialog.getByRole('radio', { name: /^Reviewer/ }).check();
  await shot(page, 'admin-viewas-picker');
  await dialog.getByRole('button', { name: 'Start preview' }).click();
  await page.waitForURL((u) => u.pathname === '/vibe/applications', { timeout: 15000 });
  await page.getByText('Viewing as Vibe Turon · Reviewer.').waitFor();
  assert.deepEqual(await menu(page), ['Applications']);
  assert.equal(await page.getByRole('button', { name: 'View as another level' }).count(), 0);
  // Same pages as a real reviewer: owner-only buttons are gone.
  assert.equal(await page.getByRole('button', { name: /Export|CSV/i }).count(), 0);
  await page.getByRole('button', { name: /Bus Busters/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Accept/ }).click();
  await toast(page, 'Preview: not saved');
  assert.equal(sql(`SELECT status FROM program_applications WHERE id = '${F.vibeApp}'`), 'pending', 'nothing reached the database');
  await shot(page, 'admin-viewas-blocked');
  // A page outside the previewed level is refused like for a real reviewer.
  await page.goto(`${ADMIN}/telegram`);
  await page.waitForURL((u) => u.pathname === '/vibe/applications');
  // Survives a reload in the same tab.
  await page.reload();
  await page.getByText('Viewing as Vibe Turon · Reviewer.').waitFor();
  await page.getByRole('button', { name: 'Exit preview' }).click();
  await page.waitForURL((u) => u.pathname === '/today', { timeout: 15000 });
  assert.equal(await page.getByText('Viewing as').count(), 0);
  // The blocked request is an expected 403 from the preview itself.
  ctx.problems.splice(0, ctx.problems.length, ...ctx.problems.filter((p) => !/403|Preview/.test(p)));
  noProblems(ctx);
});

test('a real decision updates Today and the menu counts without a reload', async () => {
  const before = +sql(`SELECT count(*) FROM program_applications a JOIN program_rounds r ON r.id = a.round_id WHERE r.project = 'vibe' AND r.is_current AND a.status = 'pending'`);
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/vibe/applications`);
  const vibeCount = () => page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link', { name: /^Applications/ }).innerText();
  await page.waitForFunction(() => document.querySelector('nav[aria-label="Admin menu"]')?.textContent?.includes('Applications'));
  await settle(page, 800);
  assert.match(await vibeCount(), new RegExp(`${before}`));
  await page.getByRole('button', { name: /Bus Busters/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Accept/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo' }).waitFor();
  assert.equal(sql(`SELECT status FROM program_applications WHERE id = '${F.vibeApp}'`), 'accepted');
  await page.waitForFunction((n) => {
    const a = [...document.querySelectorAll('nav[aria-label="Admin menu"] a')].find((x) => x.textContent?.startsWith('Applications'));
    return a && !a.textContent.includes(String(n));
  }, before, { timeout: 8000 });
  noProblems(ctx);
});

test('Today on a phone: no sideways scroll, menu opens, 44px tap targets', async () => {
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/today`, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Tashkent', locale: 'en-GB' });
  await page.getByRole('heading', { level: 2 }).filter({ hasText: /waiting|Nothing/ }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll');
  const open_ = page.getByRole('button', { name: 'More: open menu' });
  const box = await open_.boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44, `menu button ${box.width}x${box.height}`);
  for (const link of await page.locator('main a').all()) {
    const b = await link.boundingBox();
    if (b) assert.ok(b.height >= 40, `link "${await link.innerText()}" is ${b.height}px tall`);
  }
  await shot(page, 'admin-today-phone');
  await open_.click();
  await page.getByRole('navigation', { name: 'Admin menu' }).getByRole('link', { name: /^Today/ }).waitFor();
  await shot(page, 'admin-today-phone-menu');
  noProblems(ctx);
});

test('dark theme: Today and the preview banner stay readable', async () => {
  const { ctx, page } = await open('owner@test.local', `${ADMIN}/today`, { viewport: { width: 1280, height: 860 }, colorScheme: 'dark', timezoneId: 'Asia/Tashkent', locale: 'en-GB' });
  await page.getByRole('heading', { level: 2 }).filter({ hasText: /waiting|Nothing/ }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('dark')));
  await shot(page, 'admin-today-dark');
  noProblems(ctx);
});
