// The Android app's own screens (apps/admin-app), run in a browser against the LOCAL database.
// The camera, notifications and Google sign-in need a phone and are not covered here.
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_KEY=<local anon key> npm --prefix apps/admin-app run web
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { sql, sqlRaw, ids, PASSWORD, admin, anon, API, ANON } from './lib/db.mjs';
import { fakeGoogle } from './lib/fake-google.mjs';
import { serve } from '../apps/mun/supabase/functions/media-drive/core.ts';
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

test('a decision another admin made meanwhile is shown, not overwritten', async () => {
  const page = await inApp('vibe.lead');
  await page.getByRole('tab', { name: /^Waitlisted/ }).or(page.getByRole('button', { name: /^Waitlisted/ })).first().click();
  await page.getByRole('button', { name: /Bus Busters/ }).click();
  sql("UPDATE program_applications SET status = 'accepted' WHERE team_name = 'Bus Busters'");
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByText('Someone else has just changed this', { exact: false }).waitFor();
  assert.equal(sql("SELECT status FROM program_applications WHERE team_name = 'Bus Busters'"), 'accepted');
  sql("UPDATE program_applications SET status = 'waitlisted' WHERE team_name = 'Bus Busters'");
});

test('contact messages open in the app and are answered there', async () => {
  const id = sqlRaw(`INSERT INTO contact_messages (full_name, email, subject, message) VALUES ('Mira Message', 'mira@test.local', 'Fees question', 'How much is it?') RETURNING id`);
  sql("INSERT INTO email_texts (id, subject, body) VALUES ('mun_reply', 'About: {subject}', 'Salom {name}, {message}') ON CONFLICT (id) DO UPDATE SET subject = excluded.subject, body = excluded.body");
  const page = await inApp('mun.lead');
  const bodies = [];
  let fail = true;
  await page.context().route(/functions\/v1\/send-email/, (r) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (fail) return r.fulfill({ status: 500, headers: cors, json: { error: 'Mail is down' } });
    bodies.push(r.request().postDataJSON());
    return r.fulfill({ headers: cors, json: { delivered: ['mira@test.local'], skipped: [] } });
  });
  await page.getByRole('button', { name: /Unanswered messages/ }).click();
  await page.getByRole('button', { name: /Fees question/ }).click();
  await page.getByText('How much is it?').last().waitFor();
  await shot(page, 'native-message');
  await page.getByLabel('Your reply').fill('It is free.');
  await page.getByRole('button', { name: 'Send reply by email' }).click();
  await page.getByText('Mail is down').waitFor();
  assert.equal(await page.getByLabel('Your reply').inputValue(), 'It is free.', 'a reply that failed is kept');
  assert.equal(sql(`SELECT is_read || '|' || (responded_at IS NULL) FROM contact_messages WHERE id = '${id}'`), 'true|true');
  fail = false;
  await page.getByRole('button', { name: 'Send reply by email' }).click();
  await page.getByText('Reply sent to Mira Message').waitFor();
  assert.equal(bodies.length, 1);
  assert.deepEqual([bodies[0].kind, bodies[0].messages[0].to], ['message_reply', 'mira@test.local']);
  assert.equal(bodies[0].messages[0].subject, 'About: Fees question', 'the wording from Admin → Emails');
  assert.match(bodies[0].messages[0].html, /Salom Mira, It is free\./);
  assert.doesNotMatch(bodies[0].messages[0].html, /TuronMUN|mun\.turon/);
  sql('DELETE FROM email_texts');
  assert.equal(sql(`SELECT response_message || '|' || (responded_by IS NOT NULL) FROM contact_messages WHERE id = '${id}'`), 'It is free.|true');
  await page.getByRole('button', { name: 'Back' }).last().click();
  await page.getByRole('button', { name: 'Replied 1' }).click();
  await page.getByRole('button', { name: /Fees question/ }).waitFor();
  await fits(page, 'Messages');
  // From More too, and only for the levels that may read them.
  await tab(page, 'More').click();
  await page.getByRole('button', { name: 'Contact messages' }).waitFor();
  const reviewer = await inApp('debate.reviewer');
  await tab(reviewer, 'More').click();
  await reviewer.getByRole('button', { name: 'Log out' }).waitFor();
  assert.equal(await reviewer.getByRole('button', { name: 'Contact messages' }).count(), 0);
});

test('owners decide on applications to join the team', async () => {
  const round = sql("SELECT id FROM program_rounds WHERE project = 'team' AND is_current");
  const a = sqlRaw(`INSERT INTO program_applications (round_id, project, captain_id, answers) VALUES ('${round}', 'team', '${ids[T('delegate3')]}', '{}') RETURNING id`);
  sqlRaw(`INSERT INTO program_members (application_id, round_id, user_id, is_captain, full_name, email) VALUES ('${a}', '${round}', '${ids[T('delegate3')]}', true, 'Tina Team', '${T('delegate3')}')`);
  // A team Director gets the same list and no other.
  const director = await inApp('team.director');
  await director.getByRole('button', { name: /Tina Team/ }).waitFor();
  assert.equal(await tab(director, 'Today').count(), 0);
  assert.equal(await director.getByRole('button', { name: 'Volunteers' }).count(), 0);
  const page = await inApp('owner');
  // Straight from Today.
  await shot(page, 'native-today-team');
  await page.getByRole('button', { name: /^1 ?Applications to join the team/ }).click();
  await page.getByRole('button', { name: /Tina Team/ }).click();
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await page.getByText('Tina Team: accepted').waitFor();
  assert.equal(sql(`SELECT status FROM program_applications WHERE id = '${a}'`), 'accepted');
  const lead = await inApp('mun.lead');
  await tab(lead, /Applications/).click();
  await lead.getByRole('button', { name: 'Volunteers' }).waitFor();
  assert.equal(await lead.getByRole('button', { name: 'Team', exact: true }).count(), 0);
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

// ── Media tasks: the real media-drive code answers, with a fake Google behind it ──
const { createClient } = createRequire(new URL('../apps/mun/package.json', import.meta.url))('@supabase/supabase-js');
async function media({ connected = true } = {}) {
  const g = fakeGoogle();
  const drive = (req) => serve(req, { http: g.http, clientId: 'id', clientSecret: 'secret', db: admin, callerFor: (t) => createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${t}` } } }) });
  sql(`TRUNCATE media_people, media_tasks, media_versions, media_files, media_notices, media_devices, media_drive CASCADE; SELECT media_drive_auth_set(null);`);
  if (connected) {
    const token = (await anon().auth.signInWithPassword({ email: T('owner'), password: PASSWORD })).data.session.access_token;
    assert.equal((await drive(new Request('https://x.test/', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'connected', code: 'good' }) }))).status, 200);
  }
  const open = async (who, opts) => {
    const page = await start(opts);
    await page.context().route('**/functions/v1/media-drive**', async (route) => {
      const r = route.request();
      const res = await drive(new Request(r.url(), { method: r.method(), headers: await r.allHeaders(), body: r.method() === 'POST' ? r.postData() : undefined }));
      await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
    });
    await signIn(page, who);
    await page.getByRole('tablist').waitFor();
    return page;
  };
  return { g, open };
}
const person = (name, email) => sqlRaw(`INSERT INTO media_people (email, name, level) VALUES ('${T(email)}', '${name}', 'member') RETURNING id`);
/** A task with one submitted version for every entry of `comments` ('' = waiting for a review). */
function submitted(g, who, title, comments) {
  const task = sqlRaw(`INSERT INTO media_tasks (title, brief, project, assignee, deadline, status, given_by) VALUES ('${title}', 'End with the winners.', 'debate', '${who}', '2099-01-01', 'submitted', 'Olim') RETURNING id`);
  comments.forEach((c, i) => {
    const v = sqlRaw(`INSERT INTO media_versions (task_id, n, note, made_by, review, comment, reviewed_by) VALUES ('${task}', ${i + 1}, 'Note ${i + 1}', 'Aziza', ${c ? `'changes', '${c}', 'Olim'` : "null, '', null"}) RETURNING id`);
    const file = `${title.replace(/ /g, '_')}-v${i + 1}`;
    g.files.set(file, { id: file, name: file, mimeType: 'video/quicktime', size: 5e8 });
    sql(`INSERT INTO media_files (task_id, version_id, uploaded_by, n, part, name, mime, size, drive_id, done_at) VALUES ('${task}', '${v}', '${who}', ${i + 1}, 1, 'IMG.MOV', 'video/quicktime', 500000000, '${file}', now())`);
  });
  return task;
}
const openMedia = async (page) => { await tab(page, 'More').click(); await page.getByRole('button', { name: 'Media tasks' }).click(); await page.getByRole('button', { name: 'New task' }).waitFor(); };

test('media tasks: an owner gives one, edits it and cancels it', async () => {
  const { open } = await media();
  const page = await open('owner', { viewport: { width: 360, height: 740 } });
  await openMedia(page);
  await page.getByText('No open tasks').waitFor();
  // Nobody on the team yet: the form says what to do.
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByText('Add the media team on the website first', { exact: false }).waitFor();
  const aziza = person('Aziza', 'mate1'), timur = person('Timur', 'mate2');
  await page.getByRole('button', { name: 'Check again' }).click();
  await page.getByRole('button', { name: 'Give task' }).click();
  await page.getByText('Write what it is.').waitFor();
  await page.getByLabel('What is it?').fill('Opening day reel');
  await page.getByLabel('What to make').fill('30 seconds, vertical.');
  await page.getByRole('button', { name: /^Who does it/ }).click();
  await page.getByRole('radio', { name: 'Aziza' }).click();
  await page.getByRole('button', { name: /^Project/ }).click();
  await page.getByRole('radio', { name: 'TuronMUN' }).click();
  await page.getByRole('button', { name: /^Deadline/ }).click();
  assert.ok(await page.getByRole('button', { name: 'Month before' }).isDisabled(), 'no days in the past');
  await page.getByRole('button', { name: 'Next month' }).click();
  await fits(page, 'the calendar');
  await shot(page, 'native-media-day');
  await page.getByRole('button', { name: /^\w{3} 15 / }).click();
  await shot(page, 'native-media-form');
  // Back with something written asks first.
  let asked = 0;
  page.once('dialog', (d) => { asked++; d.dismiss(); });
  await page.getByRole('button', { name: 'Back' }).last().click();
  assert.equal(asked, 1);
  await page.getByRole('button', { name: 'Give task' }).click();
  await page.getByRole('button', { name: /Opening day reel/ }).waitFor();
  const row = JSON.parse(sql(`SELECT row_to_json(t) FROM media_tasks t`));
  assert.deepEqual([row.title, row.brief, row.project, row.assignee, row.deadline.slice(8), row.status], ['Opening day reel', '30 seconds, vertical.', 'mun', aziza, '15', 'todo']);
  assert.equal(sql(`SELECT string_agg(email || kind, ',') FROM media_notices`), `${T('mate1')}new`);

  await page.getByRole('button', { name: /Opening day reel/ }).click();
  await page.getByText('30 seconds, vertical.').waitFor();
  await page.getByRole('button', { name: 'Edit task' }).click();
  await page.getByRole('button', { name: /^Who does it: Aziza/ }).click();
  await page.getByRole('radio', { name: 'Timur' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText(/Timur · TuronMUN/).waitFor();
  assert.equal(sql('SELECT assignee FROM media_tasks'), timur);
  await page.getByRole('button', { name: /Opening day reel/ }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Cancel task' }).click();
  await page.getByText('No open tasks').waitFor();
  assert.equal(sql('SELECT status FROM media_tasks'), 'cancelled');
});

test('media tasks: work is reviewed from Today; approving keeps the caption and drops the older version', async () => {
  const { g, open } = await media();
  const aziza = person('Aziza', 'mate1');
  const reel = submitted(g, aziza, 'Recap reel', ['Louder music', '']), post = submitted(g, aziza, 'Winner post', ['']);
  const page = await open('owner');
  await page.getByRole('button', { name: /2\s*Media work to review/ }).click();
  await page.getByText('Needs your review').waitFor();
  await shot(page, 'native-media-list');
  await page.getByRole('button', { name: /Recap reel/ }).click();
  await page.getByText('Watch in Google Drive').waitFor();
  await page.getByText('Note 2').waitFor();
  await page.getByText('Louder music').waitFor();
  await page.getByText('Approving this version deletes the older ones.').waitFor();
  await page.getByLabel('Caption (optional)').fill('Five rounds. One winner.');
  await fits(page, 'the review');
  await page.waitForTimeout(500);
  await shot(page, 'native-media-review');
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByText('Watch in Google Drive').waitFor({ state: 'detached' });
  assert.equal(sql(`SELECT status || '|' || caption FROM media_tasks WHERE id = '${reel}'`), 'approved|Five rounds. One winner.');
  assert.equal(sql(`SELECT string_agg(n::text, ',') FROM media_versions WHERE task_id = '${reel}'`), '2');
  assert.ok(g.files.get('Recap_reel-v1').trashed && !g.files.get('Recap_reel-v2').trashed, 'only the older file goes');
  assert.equal(g.files.get('Recap_reel-v2').description, 'Five rounds. One winner.');

  await page.getByRole('button', { name: /Winner post/ }).click();
  await page.getByRole('button', { name: 'Ask for changes' }).click();
  await page.getByRole('button', { name: 'Send changes' }).click();
  await page.getByText('Write what should change.').waitFor();
  await page.getByLabel('What should change?').fill('Use the group photo');
  await page.waitForTimeout(500);
  await shot(page, 'native-media-changes');
  // No connection: said so, and nothing is lost.
  await page.context().route(/rpc\/media_review/, (r) => r.abort());
  await page.getByRole('button', { name: 'Send changes' }).click();
  await page.getByText('No connection', { exact: false }).waitFor();
  assert.equal(await page.getByLabel('What should change?').inputValue(), 'Use the group photo');
  assert.equal(sql(`SELECT status FROM media_tasks WHERE id = '${post}'`), 'submitted');
  await page.context().unroute(/rpc\/media_review/);
  await page.getByRole('button', { name: 'Send changes' }).click();
  await page.getByLabel('What should change?').waitFor({ state: 'detached' });
  assert.equal(sql(`SELECT t.status || '|' || v.comment FROM media_tasks t JOIN media_versions v ON v.task_id = t.id WHERE t.id = '${post}'`), 'changes|Use the group photo');
  await tab(page, 'Today').click();
  await page.getByText('Turon team').or(page.getByText(/waiting/)).first().waitFor();
  await page.getByText('Media work to review').waitFor({ state: 'detached' });
});

test('media tasks: a second reviewer, Drive off, and admins without a media level', async () => {
  const { g, open } = await media({ connected: false });
  const reel = submitted(g, person('Aziza', 'mate1'), 'Recap reel', ['']);
  const page = await open('owner', { colorScheme: 'dark' });
  await openMedia(page);
  await page.getByText('Google Drive isn’t connected, so nobody can submit work.').waitFor();
  await page.getByRole('button', { name: /Recap reel/ }).click();
  sql(`UPDATE media_tasks SET status = 'changes' WHERE id = '${reel}'; UPDATE media_versions SET review = 'changes', comment = 'Shorter', reviewed_by = 'Hilola'`);
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByText('There is nothing to review here now', { exact: false }).waitFor();
  await page.getByText('Changes needed').first().waitFor();
  await page.waitForTimeout(500);
  await shot(page, 'native-media-dark');
  assert.equal(sql(`SELECT status FROM media_tasks`), 'changes');

  const lead = await open('mun.lead');
  await tab(lead, 'More').click();
  await lead.getByRole('button', { name: 'Log out' }).waitFor();
  assert.equal(await lead.getByRole('button', { name: 'Media tasks' }).count(), 0);
});

test('a newer version is offered, and dark mode and big text fit', async () => {
  sql("DELETE FROM app_releases; INSERT INTO app_releases (version_code, version_name, path) VALUES (999, '1.1.0', 'TuronAdmin-1.1.0-999-1.apk')");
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
