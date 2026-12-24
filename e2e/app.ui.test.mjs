// Turon Admin as a phone app: installing, the bottom bar per level, cards with decisions,
// check-in by camera, notification settings, and the worker that shows notifications.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { sql, sqlRaw, ids } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { settle, shot, close, fullChromium, signedIn } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';

const QRCode = createRequire(new URL('../apps/mun/package.json', import.meta.url))('qrcode');
const ADMIN = 'https://admin.turon.one';
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Tashkent', locale: 'en-GB' };
const T = (n) => `${n}@test.local`;
let F, pending;
before(async () => {
  F = await fixtures();
  pending = sqlRaw(`INSERT INTO applications (user_id, full_name, email, phone, institution, status, committee_preference1, season)
    VALUES ('${ids[T('delegate3')]}', 'Pari Pending', '${T('delegate3')}', '+998900000003', 'School 9', 'pending', 'UNSC', 8) RETURNING id`);
  sqlRaw(`INSERT INTO applications (full_name, email, institution, status, application_type, committee_preference1, notes, season)
    VALUES ('Chinor Chair', 'chinor@test.local', 'School 8', 'pending', 'chair', 'UNSC', 'Role Preference: Chair', 8)`);
  sqlRaw(`UPDATE debate_registrations SET status = 'pending' WHERE id = '${F.reg2}'`);
});
after(async () => { await closeContexts(); await close(); });

const bar = (page) => page.getByRole('navigation', { name: 'Main' });
const tabs = async (page) => (await bar(page).locator('a, button').allInnerTexts()).map((t) => t.replace(/\d+\+?|waiting/g, '').trim());
const fits = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main').scrollWidth <= innerWidth), `${what} scrolls sideways`);

test('the admin page installs as Turon Admin; the public site keeps its own', async () => {
  const { page } = await open(null, `${ADMIN}/`, PHONE);
  const m = await page.evaluate(async () => {
    const links = [...document.querySelectorAll('link[rel=manifest]')].map((l) => l.getAttribute('href'));
    const r = await fetch(links[0]);
    const json = await r.json();
    return { links, json, icons: await Promise.all(json.icons.map(async (i) => (await fetch(i.src)).status)), touch: document.querySelector('link[rel=apple-touch-icon]').getAttribute('href'),
      viewport: document.querySelectorAll('meta[name=viewport]').length, title: document.querySelector('meta[name=apple-mobile-web-app-title]').content };
  });
  assert.deepEqual(m.links, ['/admin.webmanifest']);
  assert.equal(m.json.name, 'Turon Admin');
  assert.equal(m.json.display, 'standalone');
  assert.deepEqual(m.icons, [200, 200, 200]);
  assert.equal(m.title, 'Turon Admin');
  assert.equal(m.viewport, 1);
  assert.equal(m.touch, '/icons/admin/icon-180.png');
  await page.goto('https://mun.turon.one/');
  assert.equal(await page.locator('link[rel=manifest]').first().getAttribute('href'), '/manifest.json');
});

test('each level gets its own bottom bar, and every tab opens', async () => {
  const want = {
    owner: ['Today', 'Applications', 'Check-in', 'More'],
    'mun.lead': ['Overview', 'Applications', 'Check-in', 'More'],
    'mun.desk': ['Check-in', 'More'],
    'debate.reviewer': ['Overview', 'Applications', 'Judging', 'More'],
    'debate.judge': ['Judging', 'More'],
    'vibe.lead': ['Applications', 'Check-in', 'More'],
    'research.reviewer': ['Applications', 'More'],
  };
  for (const [who, labels] of Object.entries(want)) {
    const { ctx, page } = await open(T(who), `${ADMIN}/today`, PHONE);
    await bar(page).waitFor();
    assert.deepEqual(await tabs(page), labels, who);
    for (const a of await bar(page).locator('a, button').all()) {
      const b = await a.boundingBox();
      assert.ok(b.height >= 44 && b.y + b.height <= 844, `${who}: tab ${JSON.stringify(b)}`);
    }
    for (const href of await bar(page).locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
      await page.goto(ADMIN + href);
      await settle(page, 300);
      assert.equal(new URL(page.url()).pathname, href.split('?')[0], `${who} opens ${href}`);
    }
    // Everyone can reach the app page, whatever their level.
    await page.goto(`${ADMIN}/app`);
    await page.getByRole('heading', { name: 'App and notifications' }).first().waitFor();
    noProblems(ctx);
    await ctx.close();
  }
});

test('a tab with several lists opens a sheet with counts; Esc closes it', async () => {
  const { ctx, page } = await open(T('owner'), `${ADMIN}/today`, PHONE);
  await bar(page).getByRole('button', { name: /Applications/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Applications' });
  await sheet.waitFor();
  await page.waitForTimeout(300);
  await shot(page, 'app-sheet');
  assert.match(await sheet.getByRole('link', { name: /Delegates/ }).innerText(), /1/);
  assert.equal(await sheet.getByRole('link').count(), 7);
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });
  await bar(page).getByRole('button', { name: /Applications/ }).click();
  await sheet.getByRole('link', { name: /Vibe Turon/ }).click();
  await page.waitForURL((u) => u.pathname === '/vibe/applications');
  assert.equal(await page.getByRole('dialog').count(), 0);
  // No bar on a laptop.
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await bar(page).isVisible(), false);
  noProblems(ctx);
});

test('delegates: cards, open one, accept it at the bottom', async () => {
  const { ctx, page } = await open(T('mun.lead'), `${ADMIN}/delegates?stage=all`, PHONE);
  const card = page.getByRole('button', { name: /Pari Pending/ });
  await card.waitFor();
  assert.equal(await page.locator('main table').count(), 0);
  await fits(page, 'delegates');
  await shot(page, 'app-delegates');
  await card.click();
  const decide = page.getByRole('group', { name: 'Decision' });
  await decide.waitFor();
  await settle(page);
  await shot(page, 'app-delegate-open');
  const b = await decide.boundingBox();
  assert.ok(b.y > 650 && b.y + b.height <= 844 && b.height >= 44, JSON.stringify(b));
  await decide.getByRole('button', { name: 'Accept' }).click();
  await page.waitForTimeout(600);
  const confirm = page.getByRole('alertdialog');
  if (await confirm.count()) await confirm.getByRole('button').last().click();
  await page.waitForTimeout(800);
  assert.equal(sql(`SELECT status FROM applications WHERE id = '${pending}'`), 'approved');
  noProblems(ctx);
});

test('chairs, volunteers and debaters: cards, details and decisions', async () => {
  const { ctx, page } = await open(T('owner'), `${ADMIN}/chairs`, PHONE);
  await page.getByRole('button', { name: /Chinor Chair/ }).click();
  await page.getByRole('button', { name: /Accept & Assign/ }).waitFor();
  assert.equal(await page.getByRole('group', { name: 'Decision' }).count(), 0, 'a chair is accepted by assigning a committee');
  await shot(page, 'app-chair-open');
  await page.getByRole('button', { name: /Accept & Assign/ }).click();
  await page.getByText('Assign', { exact: false }).last().waitFor();
  await shot(page, 'app-chair-assign');

  await page.goto(`${ADMIN}/volunteers`);
  await page.getByRole('button', { name: /Vera Volunteer/ }).click();
  await page.getByRole('group', { name: 'Decision' }).getByRole('button', { name: 'Waitlist' }).click();
  await page.waitForTimeout(800);
  assert.equal(sql(`SELECT status FROM volunteer_applications WHERE full_name = 'Vera Volunteer'`), 'waitlisted');
  await shot(page, 'app-volunteer-open');

  await page.goto(`${ADMIN}/debate`);
  await page.getByRole('button', { name: /Dima Debater/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Dima Debater' });
  await sheet.getByRole('textbox').fill('Called on Monday');
  await sheet.getByRole('button', { name: 'Accept' }).click();
  await page.waitForTimeout(800);
  await shot(page, 'app-debater-open');
  await sheet.getByRole('button', { name: 'Back' }).click();
  await page.waitForTimeout(500);
  assert.equal(sql(`SELECT status || '|' || admin_notes FROM debate_registrations WHERE id = '${F.reg2}'`), 'approved|Called on Monday');
  await fits(page, 'debate');
  noProblems(ctx);
});

test('check-in: opens on the camera, scans a badge, confirms, and scans again', async () => {
  const { size, data } = QRCode.create(`turonmun:delegate:${F.app1}`).modules;
  const { ctx, page } = await open(T('mun.desk'), `${ADMIN}/check-in`, PHONE);
  // A camera that sees one QR code.
  await ctx.addInitScript(([n, cells]) => {
    const c = document.createElement('canvas');
    c.width = c.height = 480;
    const paint = () => {
      const g = c.getContext('2d'), s = 240 / n;
      g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 480); g.fillStyle = '#000';
      cells.forEach((v, i) => { if (v) g.fillRect(120 + (i % n) * s, 120 + Math.floor(i / n) * s, s + 0.5, s + 0.5); });
    };
    setInterval(paint, 50);
    navigator.mediaDevices.getUserMedia = async () => { window.cameraStarts = (window.cameraStarts || 0) + 1; return c.captureStream(20); };
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'x', label: 'back' }];
  }, [size, [...data]]);
  await page.reload();
  await settle(page);
  assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), 'INPUT', 'the keyboard stays down');
  await bar(page).getByRole('link', { name: 'Check-in' }).click();
  await page.getByRole('dialog', { name: /Scan/ }).waitFor();
  const confirm = page.getByRole('button', { name: /badge handed|check in|confirm/i }).last();
  await page.getByText('Delia One').last().waitFor({ timeout: 15000 });
  await page.getByRole('dialog', { name: /Scan/ }).waitFor({ state: 'detached' });
  await shot(page, 'app-checkin-confirm');
  await confirm.click();
  // Straight back to the camera for the next person; the same badge now says it's done.
  await page.waitForFunction(() => window.cameraStarts >= 2, null, { timeout: 15000 });
  assert.equal(sql(`SELECT checked_in_at IS NOT NULL FROM applications WHERE id = '${F.app1}'`), 't');
  await page.getByRole('button', { name: 'Scan the next person' }).waitFor({ timeout: 15000 });
  await shot(page, 'app-checkin-again');
  noProblems(ctx);
});

test('no camera: search by name still works', async () => {
  const { page } = await open(T('mun.desk'), `${ADMIN}/check-in?scan=1`, PHONE);
  await page.getByRole('dialog', { name: /Scan/ }).waitFor();
  await shot(page, 'app-checkin-nocamera');
  await page.getByRole('button', { name: 'Search by name instead' }).click();
  await page.locator('main input').first().fill('Delia');
  await page.getByText('Delia One').first().waitFor();
});

test('notifications: turn on, choose, turn off; logging out ends them', async () => {
  sql(`DELETE FROM push_subscriptions; DELETE FROM vault.secrets WHERE name = 'push_vapid'`);
  const { ctx, page } = await open(null, `${ADMIN}/`, { ...PHONE, serviceWorkers: 'allow', permissions: ['notifications'] });
  // The push service itself (Google's, Apple's) isn't here: hand out a made-up address.
  await ctx.addInitScript(() => {
    let sub = null;
    const make = (key) => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test', options: { applicationServerKey: key.buffer },
      toJSON: () => ({ keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }), unsubscribe: async () => { sub = null; window.unsubscribed = true; return true; } });
    PushManager.prototype.subscribe = async (o) => (sub = make(new Uint8Array(o.applicationServerKey)));
    PushManager.prototype.getSubscription = async () => sub;
    Notification.requestPermission = async () => 'granted';
  });
  await page.close();
  const p = await signedIn(ctx, T('mun.logistics'), `${ADMIN}/app`);
  const on = p.getByRole('button', { name: 'Turn on notifications' });
  await on.click();
  await toast(p, "Notifications aren't set up on the server yet");
  sql(`SELECT push_vapid_init('{"publicKey":"BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"}')`);
  await on.click();
  const box = p.getByRole('checkbox');
  await box.first().waitFor();
  await p.waitForTimeout(600); // the switches show at once, the save follows
  assert.deepEqual(await p.locator('main label').allInnerTexts(), ['Volunteer applications']);
  await shot(p, 'app-settings');
  assert.equal(sql('SELECT topics FROM push_subscriptions'), '{mun_volunteers}');
  await box.first().uncheck();
  await p.waitForTimeout(600);
  assert.equal(sql('SELECT topics FROM push_subscriptions'), '{}');
  await box.first().check();
  await p.waitForTimeout(600);
  await bar(p).getByRole('button', { name: /More/ }).click();
  await p.waitForTimeout(400);
  await shot(p, 'app-menu');
  await p.getByRole('button', { name: 'Log out' }).click();
  await p.waitForURL((u) => u.pathname === '/');
  await p.waitForTimeout(500);
  assert.equal(sql('SELECT count(*) FROM push_subscriptions'), '0');
  sql(`DELETE FROM vault.secrets WHERE name = 'push_vapid'`);
  noProblems(ctx);
});

test('a tapped "media work" notification leads to the tasks on the team site', async () => {
  const { ctx, page } = await open(T('owner'), `${ADMIN}/media-tasks`, PHONE);
  await page.waitForURL('https://team.turon.one/tasks');
  await ctx.close();
});

test('a push shows a notification; the worker survives reloads and never handles pages', async () => {
  // Playwright's small headless build refuses notifications; the full one shows them.
  const ctx = await fullChromium({ ...PHONE, permissions: ['notifications'] });
  const page = await signedIn(ctx, T('owner'), `${ADMIN}/app`);
  const cdp = await ctx.newCDPSession(page);
  let id;
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { id = e.registrations.find((r) => !r.isDeleted)?.registrationId ?? id; });
  await cdp.send('ServiceWorker.enable');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/admin-sw.js', { scope: '/' }); await navigator.serviceWorker.ready; });
  await page.reload();
  await settle(page);
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 1, 'main.tsx spares it');
  const shown = async (data) => {
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: ADMIN, registrationId: id, data });
    await page.waitForTimeout(500);
    return page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.tag, n.data.url]));
  };
  assert.deepEqual(await shown(JSON.stringify({ title: 'TuronMUN', body: '3 new delegate applications', url: '/delegates', tag: 'mun_delegates' })),
    [['TuronMUN', '3 new delegate applications', 'mun_delegates', '/delegates']]);
  assert.equal((await shown('not json')).length, 2, 'an unreadable push still shows something');
  // Tapping one while the app is open: the worker asks the app to move.
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', path: '/delegates' } })));
  await page.waitForURL((u) => u.pathname === '/delegates');
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', path: '//evil.example' } })));
  await page.waitForTimeout(300);
  assert.equal(new URL(page.url()).pathname, '/delegates');
});

test('on a computer: the menu button in a narrow window, no bottom bar, Log out in view, nothing under the X', async () => {
  for (const width of [1366, 900, 600]) {
    const { ctx, page } = await open(T('owner'), `${ADMIN}/chairs`, { viewport: { width, height: 768 }, timezoneId: 'Asia/Tashkent', locale: 'en-GB' });
    assert.equal(await bar(page).isVisible(), false, `${width}: no bottom bar`);
    const menu = page.getByRole('button', { name: 'Open menu', exact: true });
    assert.equal(await menu.isVisible(), width < 1024, `${width}: menu button`);
    if (width >= 768) {
      const row = await page.getByRole('row').filter({ hasText: 'Chinor Chair' }).boundingBox();
      assert.ok(row.height <= 80, `chair row ${row.height}px`);
    }
    await shot(page, `desk-chairs-${width}`);
    if (width < 1024) { await menu.click(); await page.waitForTimeout(400); }
    const out = await page.getByRole('button', { name: 'Log out' }).boundingBox();
    assert.ok(out.x >= 0 && out.y + out.height <= 768, `${width}: Log out ${JSON.stringify(out)}`);
    await shot(page, `desk-menu-${width}`);
    for (const [path, name] of [['delegates?stage=all', /Delia One/], ['volunteers', /Vera Volunteer/]]) {
      await page.goto(`${ADMIN}/${path}`);
      if (width < 768) await page.getByRole('button', { name }).click();
      else if (path === 'volunteers') await page.getByRole('button', { name: 'Open', exact: true }).first().click();
      else await page.getByText(name).first().click();
      const x = await page.getByRole('button', { name: 'Close', exact: true }).boundingBox();
      const pill = await page.locator('.bg-panel-900').getByText(/^(Pending|Accepted|Waitlisted|Rejected)$/).first().locator('..').boundingBox();
      const apart = pill.x + pill.width <= x.x || pill.y >= x.y + x.height;
      assert.ok(apart, `${width} ${path}: X ${JSON.stringify(x)} over label ${JSON.stringify(pill)}`);
      await settle(page);
      await shot(page, `desk-open-${width}-${path.split('?')[0]}`);
    }
    noProblems(ctx);
    await ctx.close();
  }
});

test('dark theme on a phone', async () => {
  const { page } = await open(T('owner'), `${ADMIN}/delegates?stage=all`, { ...PHONE, colorScheme: 'dark' });
  await page.getByRole('button', { name: /Delia One/ }).waitFor();
  await shot(page, 'app-delegates-dark');
  await page.getByRole('button', { name: /Delia One/ }).click();
  await settle(page);
  await shot(page, 'app-delegate-open-dark');
});

test('the Android app: an owner adds a version, a desk downloads it, a wrong file is refused', async () => {
  sql('DELETE FROM app_releases');
  const desk = await open(T('mun.desk'), `${ADMIN}/app`);
  await desk.page.getByRole('heading', { name: 'App and notifications' }).waitFor();
  assert.equal(await desk.page.getByText('Turon Admin for Android').count(), 0, 'nothing to download yet');

  const { ctx, page } = await open(T('owner'), `${ADMIN}/app`);
  const pick = (name) => page.getByLabel('Add a new version').setInputFiles({ name, mimeType: 'application/vnd.android.package-archive', buffer: Buffer.from('test installer') });
  await pick('something.apk');
  await page.getByRole('button', { name: 'Give it to admins' }).click();
  await toast(page, 'This file name has no version');
  await pick('TuronAdmin-1.0.0-1 (1).apk');
  await page.getByRole('button', { name: 'Give it to admins' }).click();
  await toast(page, 'Version 1.0.0 is ready for admins');
  noProblems(ctx);
  await shot(page, 'app-android');

  await desk.page.reload();
  const [file] = await Promise.all([desk.page.waitForEvent('download'), desk.page.getByRole('button', { name: 'Download for Android' }).click()]);
  assert.equal(file.suggestedFilename(), 'TuronAdmin-1.0.0.apk');
  assert.equal(await desk.page.getByText('Add a new version').count(), 0);
  sql('DELETE FROM app_releases');
});
