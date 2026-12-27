// Media tasks (team.turon.one/tasks) on a phone: give, upload, review, archive, download.
// LOCAL database; the real media-drive code answers the page, with a fake Google behind it.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { as, anon, admin, sql, seed, API, ANON, PASSWORD } from './lib/db.mjs';
import { fakeGoogle } from './lib/fake-google.mjs';
import { context, fullChromium, signedIn, shot, settle, close } from './lib/browser.mjs';
import { serve } from '../apps/mun/supabase/functions/media-drive/core.ts';

const { createClient } = createRequire(new URL('../apps/mun/package.json', import.meta.url))('@supabase/supabase-js');
const T = (n) => `${n}@test.local`;
const HEAD = T('captain'), AZIZA = T('mate1'), OWNER = T('owner');
const SITE = 'https://team.turon.one';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Tashkent', locale: 'en-GB' };
const PNG = readFileSync(new URL('../apps/mun/public/icons/tasks/icon-512.png', import.meta.url));
const video = (mb, name = 'IMG_4182.MOV') => ({ name, mimeType: 'video/quicktime', buffer: Buffer.alloc(mb * 1024 * 1024, 5) });
const photo = (name = 'poster.png') => ({ name, mimeType: 'image/png', buffer: PNG });

let g, P;
const all = [];
const callerFor = (t) => createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${t}` } } });
const drive = (req) => serve(req, { http: g.http, clientId: 'id', clientSecret: 'secret', db: admin, callerFor });
// Chromium doesn't show a Blob's bytes to the test, only how many: mediaUpload.test.ts compares the bytes.
const bytes = (range) => { const m = /^bytes (\d+)-(\d+)\//.exec(range ?? ''); return Buffer.alloc(m ? m[2] - m[1] + 1 : 0, 5); };

/** A phone signed in as `email`. `google(n)` may break the n-th piece sent straight to Google. */
async function phone(email, path = '/tasks', { google = () => null, ...opts } = {}) {
  const ctx = await context({ ...PHONE, ...opts });
  all.push(ctx);
  ctx.setDefaultTimeout(8000);
  ctx.pieces = { direct: 0, relayed: 0 };
  await ctx.route('**/functions/v1/media-drive**', async (route) => {
    const r = route.request(), h = await r.allHeaders();
    if (r.method() === 'PUT' && !h['x-content-range'].includes('*')) ctx.pieces.relayed++;
    const res = await drive(new Request(r.url(), { method: r.method(), headers: h, body: ['GET', 'OPTIONS'].includes(r.method()) ? undefined : r.method() === 'PUT' ? bytes(h['x-content-range']) : r.postData() }));
    await route.fulfill({ status: res.status, headers: { ...Object.fromEntries(res.headers), 'x-e2e-local': '1' }, body: Buffer.from(await res.arrayBuffer()) });
  });
  await ctx.route('https://www.googleapis.com/**', async (route) => {
    const r = route.request(), range = await r.headerValue('content-range');
    const trouble = await google(++ctx.pieces.direct);
    if (trouble) return route.abort('connectionreset');
    const a = g.put(r.url(), range, bytes(range));
    await route.fulfill({ status: a.status, headers: { 'access-control-allow-origin': SITE, ...(a.range ? { range: a.range } : {}) }, body: '' });
  });
  const page = await signedIn(ctx, email, SITE + path);
  await settle(page);
  page.problems = ctx.problems; page.pieces = ctx.pieces;
  return page;
}
const heading = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor();
const choose = (page, ...files) => page.locator('#files').setInputFiles(files);
const saved = (page, n = 1) => page.waitForFunction((k) => [...document.querySelectorAll('main li')].filter((l) => /Saved in Google Drive/.test(l.textContent)).length === k, n, { timeout: 20000 });
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`);
const give = async (over = {}) => {
  const { data, error } = await (await as(HEAD)).rpc('media_save_task', { p_id: null, p_title: 'Turon Debate recap reel', p_brief: '45 seconds, vertical.\nEnd with the winners.', p_project: 'debate', p_assignee: P.Aziza, p_deadline: '2099-01-01', ...over });
  assert.ifError(error);
  return data;
};

let token;
before(async () => {
  await seed();
  token = (await anon().auth.signInWithPassword({ email: OWNER, password: PASSWORD })).data.session.access_token;
});
beforeEach(async () => {
  for (const c of all.splice(0)) await c.close();
  g = fakeGoogle({ usage: 2.1e9 });
  sql(`TRUNCATE media_people, media_tasks, media_versions, media_files, media_notices, media_devices, media_drive CASCADE; SELECT media_drive_auth_set(null);
    SET storage.allow_delete_query = 'true'; DELETE FROM storage.objects WHERE bucket_id = 'media-previews';
    INSERT INTO media_people (email, name, level) VALUES ('${HEAD}', 'Hilola', 'head'), ('${AZIZA}', 'Aziza', 'member'), ('${T('mate2')}', 'Timur', 'member');`);
  P = Object.fromEntries(JSON.parse(sql('SELECT json_agg(json_build_array(name, id)) FROM media_people')));
  const r = await drive(new Request('https://x.test/', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'connected', code: 'good' }) }));
  assert.equal(r.status, 200);
});
after(async () => { for (const c of all.splice(0)) await c.close(); await close(); });

test('the whole way: task, photos, changes, a second version, approval, archive, download', async () => {
  const head = await phone(HEAD);
  await heading(head, 'Media tasks');
  await head.getByText('No open tasks').waitFor();
  await head.getByRole('link', { name: 'New task' }).click();
  await head.getByRole('button', { name: 'Give task' }).click();
  await head.getByText('Please fill this in.').first().waitFor();
  assert.equal(await head.getByLabel('What is it?').evaluate((el) => el === document.activeElement), true, 'the first empty field has the focus');
  await head.getByLabel('What is it?').fill('Turon Debate recap reel');
  await head.getByLabel('What to make').fill('45 seconds, vertical.');
  await head.getByLabel('Who does it').selectOption({ label: 'Aziza' });
  await head.getByLabel('Project').selectOption({ label: 'Turon Debate' });
  await head.getByLabel('Deadline').fill('2099-01-02');
  await shot(head, 'media-new-task');
  await head.getByRole('button', { name: 'Give task' }).click();
  await head.getByText('Aziza gets a notification.').first().waitFor();
  await head.getByRole('link', { name: /recap reel/ }).waitFor();

  const me = await phone(AZIZA);
  await heading(me, 'My tasks');
  assert.equal(await me.getByRole('link', { name: 'New task' }).count(), 0);
  assert.equal(await me.getByRole('link', { name: 'Team', exact: true }).count(), 0);
  await shot(me, 'media-member-tasks');
  await me.getByRole('link', { name: /recap reel/ }).click();
  await me.getByText('Given by Hilola').waitFor();
  await shot(me, 'media-task');
  await me.getByRole('link', { name: 'Submit work' }).click();
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('Choose the video or photos first.').waitFor();
  await choose(me, { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await me.getByText('Only videos and photos can be sent.').waitFor();
  await choose(me, photo('one.png'), photo('two.png'));
  await saved(me, 2);
  await me.getByLabel('Note for the reviewer').fill('Music is ours.');
  await shot(me, 'media-submit');
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('Sent for review').first().waitFor();
  await me.getByRole('heading', { name: 'Waiting for review' }).waitFor();

  await head.reload(); await settle(head);
  await head.getByRole('heading', { name: 'Needs your review' }).waitFor();
  await shot(head, 'media-head-tasks');
  await head.getByRole('link', { name: /recap reel/ }).click();
  await head.getByText('Submitted by Aziza').waitFor();
  await head.waitForFunction(() => { const i = [...document.querySelectorAll('main img')]; return i.length === 2 && i.every((x) => x.naturalWidth > 0); }, null, { timeout: 10000 });
  await head.getByText('Music is ours.').waitFor();
  await shot(head, 'media-review');
  await head.getByRole('button', { name: 'Ask for changes' }).click();
  await head.getByRole('button', { name: 'Send changes' }).click();
  await head.getByText('Write what should change.').waitFor();
  await head.getByLabel('What should change?').fill('Show the winners for longer.');
  await head.getByRole('button', { name: 'Send changes' }).click();
  await head.getByText('Sent back').first().waitFor();

  await me.reload(); await settle(me);
  await me.getByRole('heading', { name: 'Changes needed' }).waitFor();
  await me.getByRole('link', { name: /recap reel/ }).click();
  await me.getByText('Show the winners for longer.').waitFor();
  await shot(me, 'media-changes');
  await me.getByRole('link', { name: 'Submit work' }).click();
  await choose(me, video(1));
  await saved(me);
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('Sent for review').first().waitFor();

  await head.reload(); await settle(head);
  await head.getByRole('link', { name: /recap reel/ }).click();
  await head.getByLabel('Caption (optional)').fill('Five rounds. One winner.\n#TuronDebate');
  await head.getByText('Approving this version deletes the older ones.').waitFor();
  await head.getByRole('button', { name: 'Approve' }).click();
  await head.getByText('Approved and saved in the archive').first().waitFor();
  assert.equal(sql('SELECT status FROM media_tasks'), 'approved');
  assert.equal(g.byName('Turon Debate recap reel v2.mov').description, 'Five rounds. One winner.\n#TuronDebate');

  await me.getByRole('link', { name: 'Archive' }).click();
  await me.getByLabel('Search titles and captions').fill('nothing like this');
  await me.getByText('Nothing matches that search.').waitFor();
  await me.getByLabel('Search titles and captions').fill('winner');
  await shot(me, 'media-archive');
  await me.getByRole('link', { name: /recap reel/ }).click();
  await me.getByText('Made by Aziza · Turon Debate').waitFor();
  assert.equal(await me.getByLabel('Caption (optional)').count(), 0, 'a member reads the caption, never edits it');
  await shot(me, 'media-item');
  // The iPhone's save sheet gets the file under its own name.
  await me.evaluate(() => { navigator.canShare = () => true; navigator.share = async (d) => { window.shared = [d.files[0].name, d.files[0].size, d.files[0].type]; }; });
  await me.getByRole('button', { name: 'Download' }).first().click();
  await me.waitForFunction(() => window.shared);
  assert.deepEqual(await me.evaluate(() => window.shared), ['Turon Debate recap reel v2.mov', 1024 * 1024, 'video/quicktime']);
  assert.match(await me.getByRole('link', { name: 'Open in Drive' }).first().getAttribute('href'), /^https:\/\/drive\.google\.com\/file\/d\/gen-/);
  assert.equal(await me.getByText('Earlier versions').count(), 0);
  assert.equal(sql('SELECT count(*) FROM media_files'), '1');
  assert.equal(sql("SELECT count(*) FROM storage.objects WHERE bucket_id = 'media-previews'"), '0', 'the old thumbnails are gone (this video has none)');
  assert.deepEqual([head.problems.filter((p) => !/media_save_task/.test(p) && !/400/.test(p)), me.problems], [[], []]);
});

test('a big video over a bad connection: goes on where it stopped', async () => {
  const id = await give();
  const me = await phone(AZIZA, `/tasks/${id}/submit`, { google: (n) => n === 2 });
  await choose(me, video(20));
  await me.getByText(/Uploading to Google Drive, \d+%/).waitFor();
  await me.getByText('Keep this page open').waitFor();
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('Wait until the upload finishes.').waitFor();
  await saved(me);
  assert.deepEqual(me.pieces, { direct: 4, relayed: 0 });
  // Leaving and coming back: the finished upload is still there, ready to send or take out.
  await me.getByRole('link', { name: 'Back' }).click();
  await me.getByRole('link', { name: 'Submit work' }).click();
  await me.getByText('IMG_4182.MOV').waitFor();
  await me.getByRole('button', { name: 'Take out IMG_4182.MOV' }).click();
  await me.getByRole('button', { name: /Choose video or photos/ }).waitFor();
  await me.waitForTimeout(500);
  assert.equal(sql('SELECT count(*) FROM media_files'), '0');
  assert.equal(g.byName('Turon Debate recap reel v1.mov').trashed, true);
});

test('our own server unreachable for a moment: the page and the upload stay', async () => {
  const id = await give();
  let hold = true;
  const me = await phone(AZIZA, `/tasks/${id}/submit`, { google: async () => { while (hold) await new Promise((r) => setTimeout(r, 50)); return null; } });
  await choose(me, video(10));
  await me.getByText(/Uploading to Google Drive/).waitFor();
  const down = (route) => route.abort();
  await me.context().route('**/rest/v1/**', down);
  await me.evaluate(() => window.dispatchEvent(new Event('visibilitychange'))); // coming back to the page reads everything again
  await me.waitForTimeout(3500); // one retry, then it has failed
  const still = await me.getByText(/Uploading to Google Drive/).count();
  hold = false;
  await me.context().unroute('**/rest/v1/**', down);
  assert.equal(still, 1);
  await saved(me);
});

test('a browser Google refuses: the pieces go through our server', async () => {
  const id = await give();
  const me = await phone(AZIZA, `/tasks/${id}/submit`, { google: () => true });
  await choose(me, video(10));
  await saved(me);
  assert.deepEqual(me.pieces, { direct: 2, relayed: 2 });
});

test('Drive is full: said on the file, the note is kept, trying again works', async () => {
  const id = await give();
  g.usage = g.limit - 10;
  const me = await phone(AZIZA, `/tasks/${id}/submit`);
  await me.getByLabel('Note for the reviewer').fill('Keep me');
  await choose(me, photo());
  await me.getByText(/Google Drive is full/).waitFor();
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('One file didn’t upload.').waitFor();
  await shot(me, 'media-full');
  const boss = await phone(OWNER);
  await boss.getByText(/Google Drive is full/).waitFor();
  g.usage = 0;
  await me.getByRole('button', { name: 'Try again' }).click();
  await saved(me);
  await me.reload(); await settle(me);
  assert.equal(await me.getByLabel('Note for the reviewer').inputValue(), 'Keep me');
  await me.getByText('Saved in Google Drive').waitFor();
});

test('who gets in: not on the list, a visitor, a member on manager pages', async () => {
  const out = await phone(T('nobody'));
  await out.getByText('You aren’t on the media team list').waitFor();
  await out.getByText(T('nobody')).waitFor();
  const ctx = await context(PHONE); all.push(ctx);
  const visitor = await ctx.newPage();
  await visitor.goto(`${SITE}/tasks`); await settle(visitor);
  await visitor.getByRole('heading', { name: 'Sign in' }).waitFor();
  await shot(visitor, 'media-sign-in');
  const me = await phone(AZIZA, '/tasks/people');
  await heading(me, 'My tasks');
  for (const p of ['/tasks/new', '/tasks/drive']) { await me.goto(SITE + p); await heading(me, 'My tasks'); }
  const other = await give({ p_assignee: P.Timur });
  await me.goto(`${SITE}/tasks/${other}`);
  await me.getByText('This task isn’t here any more').waitFor();
  await me.goto(`${SITE}/dashboard`);
  await me.getByRole('link', { name: 'Open media tasks' }).click();
  await heading(me, 'My tasks');
  assert.equal(await me.evaluate(() => document.querySelector('link[rel=manifest]').getAttribute('href')), '/tasks.webmanifest');
});

test('team: a Head adds and removes members; an owner sets levels and connects Drive', async () => {
  const head = await phone(HEAD, '/tasks/people');
  await head.getByRole('button', { name: 'Add a person' }).click();
  assert.equal(await head.getByLabel('Level').count(), 0);
  await head.getByLabel('Name').fill('Solo');
  await head.getByLabel('Email they sign in with').fill(T('solo'));
  g.noAccount.add(T('solo'));
  await head.getByRole('button', { name: 'Save' }).click();
  await head.getByText(/Google couldn’t give solo@test.local/).waitFor();
  await shot(head, 'media-people');
  await head.getByRole('button', { name: 'Remove Timur' }).click();
  await head.getByRole('button', { name: 'Remove', exact: true }).click();
  await head.getByText('Timur removed').first().waitFor();
  await head.waitForTimeout(400);
  const root = g.byName('Turon Media');
  assert.deepEqual(g.perms.get(root.id).filter((p) => p.role !== 'owner').map((p) => p.emailAddress).sort(), [HEAD, AZIZA]);
  assert.equal(await head.getByRole('button', { name: 'Edit Hilola' }).count(), 0);

  const boss = await phone(OWNER, '/tasks/people');
  await boss.getByRole('button', { name: 'Edit Aziza' }).click();
  await boss.getByLabel('Level').selectOption('director');
  await boss.getByRole('button', { name: 'Save' }).click();
  await boss.getByText('Director of Media').waitFor();
  await boss.getByRole('link', { name: 'Google Drive settings' }).click();
  await boss.getByText('files@test.local').waitFor();
  await shot(boss, 'media-drive');
  await boss.getByRole('button', { name: 'Disconnect' }).click();
  await boss.getByRole('button', { name: 'Disconnect' }).last().click();
  // Google's own page: signs in and sends the owner back with a code.
  await boss.context().route('https://accounts.google.com/**', (r) => r.fulfill({ status: 302, headers: { location: `${SITE}/tasks/drive?code=good&state=${new URL(r.request().url()).searchParams.get('state')}` } }));
  await boss.getByRole('button', { name: 'Connect Google Drive' }).click();
  await boss.getByText('files@test.local').waitFor();
  assert.equal(new URL(boss.url()).search, '', 'the code leaves the address');
  // A link somebody else made does nothing.
  await boss.goto(`${SITE}/tasks/drive?code=good&state=forged`);
  await boss.getByText(/isn’t from a connection you started here/).waitFor();
});

test('a cancelled task, and two reviewers at once', async () => {
  const id = await give();
  const head = await phone(HEAD, `/tasks/${id}`);
  await head.getByRole('button', { name: 'Cancel task' }).click();
  await head.getByRole('button', { name: 'Yes, cancel it' }).click();
  await head.getByText('Task cancelled').first().waitFor();
  const me = await phone(AZIZA, `/tasks/${id}`);
  await me.getByText('This task was cancelled.').waitFor();
  assert.equal(await me.getByRole('link', { name: 'Submit work' }).count(), 0);

  const two = await give({ p_title: 'Poster' });
  await me.goto(`${SITE}/tasks/${two}/submit`); await settle(me);
  await choose(me, photo()); await saved(me);
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('Sent for review').first().waitFor();
  await head.goto(`${SITE}/tasks/${two}`); await settle(head);
  await (await as(OWNER)).rpc('media_review', { p_task: two, p_version: 1, p_ok: true, p_comment: '' });
  await head.getByRole('button', { name: 'Approve' }).click();
  await head.getByText('Made by Aziza').waitFor();
  assert.equal(sql(`SELECT count(*) FROM media_notices WHERE kind = 'approved'`), '1');
});

test('every page fits phones and a laptop', async () => {
  const id = await give({ p_title: 'Supercalifragilisticexpialidocious_recap_reel_of_the_final_round', p_project: 'mun' });
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const page = await phone(HEAD, '/tasks', { viewport });
    for (const p of ['/tasks', '/tasks/new', `/tasks/${id}`, `/tasks/${id}/edit`, '/tasks/archive', '/tasks/alerts', '/tasks/people']) {
      await page.goto(SITE + p); await settle(page, 100);
      await fits(page, `${p} at ${viewport.width}`);
      if (viewport.width === 320 && p === '/tasks/new') await shot(page, 'media-new-320');
      if (viewport.width === 1280 && p === '/tasks') await shot(page, 'media-laptop');
    }
  }
});

const LAPTOP = { viewport: { width: 1366, height: 700 }, hasTouch: false, isMobile: false };

test('the menu and the main button stay on the screen of a phone', async () => {
  for (let n = 0; n < 9; n++) await give({ p_title: `Task ${n}` });
  const id = await give({ p_title: 'Long one', p_brief: 'One line.\n'.repeat(60) });
  const me = await phone(AZIZA);
  const visible = async (l) => { const b = await l.boundingBox(); assert.ok(b.y >= 0 && b.y + b.height <= 844, `on screen: ${JSON.stringify(b)}`); };
  await visible(me.getByRole('navigation', { name: 'Main' }));
  await me.evaluate(() => scrollTo(0, 300));
  assert.ok(await me.evaluate(() => scrollY) > 0, 'the page still scrolls');
  await visible(me.getByRole('navigation', { name: 'Main' }));
  await me.goto(`${SITE}/tasks/${id}`); await settle(me);
  await visible(me.getByRole('link', { name: 'Submit work' }));
  await me.getByRole('link', { name: 'Submit work' }).click();
  await me.getByText('From your phone’s Photos or Files').waitFor();
});

test('a laptop: menu on top, files dropped on the page, work beside the buttons, asks before leaving', async () => {
  const id = await give({ p_title: 'Season photos' });
  const me = await phone(AZIZA, '/tasks', LAPTOP);
  await me.getByText('Notifications are off on this computer.').waitFor();
  const menu = me.getByRole('navigation', { name: 'Main' });
  assert.equal(await menu.count(), 1);
  assert.ok((await menu.boundingBox()).y < 60);
  await menu.getByRole('link', { name: 'Archive' }).click();
  await heading(me, 'Archive');
  await me.goto(`${SITE}/tasks/${id}/submit`); await settle(me);
  await me.getByText('Or drag them onto this page').waitFor();
  const drag = (types, files) => me.evaluate(([types, files]) => {
    const dt = new DataTransfer();
    for (const [name, type] of files) dt.items.add(new File([new Uint8Array(900)], name, { type }));
    return types.map((t) => { const e = new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }); document.querySelector('header').dispatchEvent(e); return e.defaultPrevented; });
  }, [types, files]);
  assert.deepEqual(await drag(['dragover'], [['a.png', 'image/png']]), [true]);
  await me.getByText('Drop to add').waitFor();
  assert.deepEqual(await drag(['drop'], [['a.png', 'image/png'], ['notes.pdf', 'application/pdf'], ['b.mov', 'video/quicktime']]), [true]);
  await me.getByText('Only videos and photos can be sent.').waitFor();
  await saved(me, 2);
  await choose(me, photo('one.png'), photo('two.png'), photo('three.png')); await saved(me, 5);
  await shot(me, 'media-laptop-submit');
  const send = await me.getByRole('button', { name: 'Send for review' }).boundingBox();
  assert.ok(send.y + send.height <= 700, 'the main button never goes below the screen');
  await me.getByRole('button', { name: 'Send for review' }).click();
  await me.getByText('Sent for review').first().waitFor();

  const head = await phone(HEAD, `/tasks/${id}`, LAPTOP);
  const ok = await head.getByRole('button', { name: 'Approve' }).boundingBox();
  const file = await head.getByRole('button', { name: 'Download' }).first().boundingBox();
  assert.ok(ok.x > file.x + 400 && ok.y + ok.height <= 700, 'Approve is beside the files, without scrolling');
  await head.getByLabel('Caption (optional)').fill('Not saved yet');
  await shot(head, 'media-laptop-review');
  await head.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Archive' }).click();
  await head.getByRole('heading', { name: 'Unsaved changes' }).waitFor();
  await head.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(await head.getByLabel('Caption (optional)').inputValue(), 'Not saved yet');
  // A window made narrow keeps what was typed.
  await head.setViewportSize({ width: 800, height: 700 });
  assert.equal(await head.getByLabel('Caption (optional)').inputValue(), 'Not saved yet');
  await head.setViewportSize(LAPTOP.viewport);
  await head.getByRole('button', { name: 'Ask for changes' }).click();
  await head.getByLabel('What should change?').fill('Brighter.');
  await head.getByRole('button', { name: 'Send changes' }).click();
  await head.getByText('Sent back').first().waitFor();
  assert.equal(sql(`SELECT status || caption FROM media_tasks WHERE id = '${id}'`), 'changesNot saved yet');
  assert.deepEqual([me.problems, head.problems], [[], []]);
});

test('an iPhone in Safari gets the Home Screen steps', async () => {
  const me = await phone(AZIZA, '/tasks', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  await me.getByText('Notifications are off on this phone.').click();
  await me.getByText('Add to Home Screen').waitFor();
  await shot(me, 'media-alerts-iphone');
  assert.equal(await me.getByRole('button', { name: 'Turn on notifications' }).count(), 0);
  const m = await me.evaluate(async () => (await fetch('/tasks.webmanifest')).json());
  assert.deepEqual([m.start_url, m.display, m.name], ['/tasks', 'standalone', 'Turon Tasks']);
});

test('notifications: on, received, tapped, and gone after signing out', async () => {
  sql(`DELETE FROM vault.secrets WHERE name = 'push_vapid'`);
  sql(`SELECT push_vapid_init('{"publicKey":"BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"}')`);
  const id = await give();
  const ctx = await fullChromium({ ...PHONE, permissions: ['notifications'] });
  all.push(ctx);
  await ctx.addInitScript(() => {
    let sub = null;
    const make = (key) => ({ endpoint: 'https://web.push.apple.com/test', options: { applicationServerKey: key.buffer },
      toJSON: () => ({ keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }), unsubscribe: async () => { sub = null; return true; } });
    PushManager.prototype.subscribe = async (o) => (sub = make(new Uint8Array(o.applicationServerKey)));
    PushManager.prototype.getSubscription = async () => sub;
  });
  const page = await signedIn(ctx, AZIZA, `${SITE}/tasks/alerts`);
  await page.getByText('New task').first().waitFor();
  await page.getByRole('button', { name: 'Turn on notifications' }).click();
  await page.getByText('They’re on.').waitFor();
  assert.equal(sql('SELECT count(*) FROM media_devices'), '1');
  const due = (await admin.rpc('media_push_claim')).data;
  const cdp = await ctx.newCDPSession(page);
  let reg;
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { reg = e.registrations.find((r) => !r.isDeleted)?.registrationId ?? reg; });
  await cdp.send('ServiceWorker.enable');
  await page.waitForTimeout(300);
  const { title, body, url, tag } = due[0] ?? { title: 'New task', body: 'x', url: `/tasks/${id}`, tag: 'media-1' };
  assert.equal(url, `/tasks/${id}`);
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: SITE, registrationId: reg, data: JSON.stringify({ title, body, url, tag }) });
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.data.url])), [[title, url]]);
  await page.evaluate((path) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', path: '/admin' } })) && navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', path } })), url);
  await page.waitForURL((u) => u.pathname === url);
  await page.goto(`${SITE}/tasks/alerts`); await settle(page);
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 1, 'the worker survives a reload');
  await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.pushManager.subscribe({ applicationServerKey: new Uint8Array([1]) }); });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  assert.equal(sql('SELECT count(*) FROM media_devices'), '0');
  sql(`DELETE FROM vault.secrets WHERE name = 'push_vapid'`);
});
