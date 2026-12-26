// Turon Research in the browser: the public pages, the four-step application (sign-in last), "My paper",
// a parent's permission, offers to help, and what the lead and reviewer see.
// Run: node --test --test-concurrency=1 e2e/research.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { seed, sql, PASSWORD } from './lib/db.mjs';
import { shot, close, settle } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast, local } from './lib/ui.mjs';

const SITE = 'https://research.turon.one';
const WONDER = 'In my village the canal is full of plastic every spring, and I wonder where it comes from and which week is the worst of all.';
const WHY = 'I want to know how to check things properly, because people here argue about this a lot and nobody has ever counted anything at all.';
const PHONE = { viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tashkent', locale: 'en-GB' };

before(async () => { await seed(); });
after(async () => { await closeContexts(); await close(); });

test('public pages load under the strict CSP and every link between them works', async () => {
  const { ctx, page } = await open(null, `${SITE}/`);
  await page.getByRole('heading', { name: 'What if you’re the one who finds out?' }).waitFor();
  await page.getByRole('heading', { name: 'The first Research School opens soon' }).waitFor();
  await shot(page, 'research-01-landing');
  for (const [door, heading] of [['I want to do research', 'How Turon Research works'], ['My child wants to join', 'For parents'], ['I’m just curious', 'Things people say. Are they true?'], ['I want to help', 'Help a student find something out']]) {
    await page.goto(`${SITE}/`);
    await page.getByRole('link', { name: new RegExp(door) }).click();
    await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
    await shot(page, `research-01-${heading.slice(0, 11).trim().replace(/\W+/g, '-').toLowerCase()}`);
  }
  await page.getByRole('link', { name: 'Papers' }).click();
  await page.getByRole('heading', { name: 'Papers by our students' }).waitFor();
  noProblems(ctx);
});

test('About: choosing a paper shows it, with the keyboard too, and no venue is named', async () => {
  const { ctx, page } = await open(null, `${SITE}/about`);
  const school = page.getByRole('heading', { name: 'Research School', exact: true });
  await school.waitFor();
  await page.locator('label[for=ph3]').click();
  await page.getByRole('heading', { name: 'Mentored Program' }).waitFor();
  assert.equal(await school.isVisible(), false);
  await page.locator('#ph3').focus();
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('heading', { name: 'Research Competition' }).waitFor();
  await page.getByText('What are the rules?').click();
  await page.getByText('No risky experiments.').waitFor();
  assert.doesNotMatch(await page.locator('main').innerHTML(), /Fergana|\d+ (weeks|hours)/);
  await page.getByRole('link', { name: 'See the full timeline' }).click();
  await page.getByRole('heading', { name: 'The timeline, week by week' }).waitFor();
  assert.equal(page.url(), `${SITE}/timeline`);
  await page.getByText('Finding and reading sources').waitFor();
  await page.getByText('Research Competition, 4 weeks').click();
  await page.getByText('Reviewers read, then the live final').waitFor();
  await page.getByText('Mentored Program, 10 weeks').click();
  await page.getByText('Meet your mentor').waitFor();
  assert.doesNotMatch(await page.locator('main').innerHTML(), /Fergana/);
  noProblems(ctx);
});

test('a missing page still leads home and to the other pages', async () => {
  const { page } = await open(null, `${SITE}/nothing/here`);
  await page.getByRole('heading', { name: 'This page doesn’t exist' }).waitFor();
  await page.getByRole('link', { name: 'About' }).click();
  await page.getByRole('heading', { name: 'How Turon Research works' }).waitFor();
  assert.equal(page.url(), `${SITE}/about`);
});

test('the front page follows the round’s dates', async () => {
  const at = (h) => new Date(Date.now() + h * 36e5).toISOString();
  for (const [opens, closes, title] of [[1, 9, /^Applications open on /], [-1, 9, 'Applications for the Research School are open'], [-9, -1, 'Applications for the School are closed']]) {
    const { ctx, page } = await open(null, 'about:blank');
    await page.route('**/research/round.json', r => r.fulfill({ headers: { 'x-e2e-local': '1' }, json: { opens_at: at(opens), closes_at: at(closes) } }));
    await page.goto(`${SITE}/`);
    await page.locator('#now h2', { hasText: title }).waitFor();
    noProblems(ctx);
  }
  const { page } = await open(null, `${SITE}/`);
  const round = await page.evaluate(() => fetch('/research/round.json').then(r => r.json()));
  assert.deepEqual(round, { opens_at: null, closes_at: null }, 'the real address answers with the current round');
});

test('apply page before dates are set', async () => {
  const { ctx, page } = await open(null, `${SITE}/apply`);
  await page.getByRole('heading', { name: 'Applications aren’t open yet' }).waitFor();
  noProblems(ctx);
});

test('the lead opens applications and sets the group link', async () => {
  const { ctx, page } = await open('research.lead@test.local', 'https://admin.turon.one/research/round');
  await page.getByLabel('Applications open').fill(local(-1));
  await page.getByLabel('Applications close').fill(local(48));
  assert.equal(await page.getByLabel('Largest team').count(), 0, 'Research is individual');
  await page.getByRole('button', { name: 'Save round' }).click();
  await toast(page, 'Round saved');
  await page.getByLabel('Telegram group link').fill('https://t.me/+school');
  await page.getByLabel('Confirm the place by').fill(local(72));
  await page.getByRole('button', { name: 'Save for accepted students' }).click();
  await toast(page, 'Saved for accepted students');
  await shot(page, 'research-02-round');
  noProblems(ctx);
});

test('a student fills in four steps, then signs up on the last one and sends', async () => {
  const { ctx, page } = await open(null, `${SITE}/apply`, PHONE);
  await page.getByText('Step 1 of 4: About you').waitFor();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Write your name.').waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'name');
  await page.getByLabel('Your full name').fill('Sabina Student');
  await page.getByLabel('Grade').selectOption('Finished school');
  await page.getByRole('heading', { name: 'The School is for grades 8–11' }).waitFor();
  await page.getByLabel('Grade').selectOption('9');
  await page.getByLabel('School', { exact: true }).fill('Fergana School 5');
  await page.getByLabel('Region').selectOption('Fergana');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel(/you have wondered about/).fill('Too short.');
  await page.getByLabel(/Why do you want to learn research/).fill(WHY);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Tell us a little more, at least 20 words.').waitFor();
  await page.getByLabel(/you have wondered about/).fill(WONDER);
  await shot(page, 'research-03-apply-2');
  await page.reload();
  await page.getByText('We kept your answers on this device.').waitFor();
  assert.equal(await page.getByLabel(/you have wondered about/).inputValue(), WONDER, 'a reload loses nothing');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('group', { name: /weekend session/ }).getByLabel('Yes').check();
  await page.getByRole('group', { name: /regular internet/ }).getByLabel('Yes').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Step 4 of 4: Check and send').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Send application' }).count(), 0, 'sign in first');
  await shot(page, 'research-03-apply-4');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Sabina Student');
  await page.getByLabel('Email').fill('sabina@test.local');
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('Signed in as sabina@test.local').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Send application' }).click();
  await page.getByText(/confirm the age and parent/).waitFor();
  await page.getByLabel(/I’m 16 or older/).check();
  await page.getByRole('button', { name: 'Send application' }).click();
  await page.getByRole('heading', { name: 'We have your application' }).waitFor({ timeout: 15000 });
  assert.equal(new URL(page.url()).pathname, '/me');
  await shot(page, 'research-04-sent');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('turon:draft'))), [], 'the draft is gone from the device');
  const a = JSON.parse(sql(`SELECT json_build_object('answers', a.answers, 'grade', m.grade, 'city', m.city) FROM program_applications a JOIN program_members m ON m.application_id = a.id WHERE a.project = 'research'`));
  assert.deepEqual(a, { answers: { wonder: WONDER, why: WHY, time: 'Yes', net: 'Yes' }, grade: '9', city: 'Fergana' });
  noProblems(ctx);
});

test('the student changes an answer while applications are open', async () => {
  const { ctx, page } = await open('sabina@test.local', `${SITE}/apply`);
  await page.getByRole('heading', { name: 'We have your application' }).waitFor();
  await page.getByRole('link', { name: 'Change my answers' }).click();
  await page.getByRole('heading', { name: 'Change your application' }).waitFor();
  await page.getByRole('button', { name: 'Change: School' }).click();
  await page.getByLabel('School', { exact: true }).fill('Fergana School 7');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('heading', { name: 'We have your application' }).waitFor();
  await page.getByText('What you sent').click();
  await page.getByText('Fergana School 7').waitFor();
  noProblems(ctx);
});

test('Vibe staff cannot open it; the Research reviewer accepts', async () => {
  const v = await open('vibe.reviewer@test.local', 'https://admin.turon.one/research/applications');
  assert.notEqual(new URL(v.page.url()).pathname, '/research/applications');
  const { ctx, page } = await open('research.reviewer@test.local', 'https://admin.turon.one/research/applications');
  await page.getByRole('button', { name: /Sabina Student/ }).click();
  await page.getByText('the canal is full of plastic').waitFor();
  await page.getByRole('dialog').getByLabel(/Internal note/).fill('Counts things. Good.');
  await page.getByRole('dialog').getByRole('button', { name: /^Accept/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo' }).waitFor();
  assert.equal(sql(`SELECT status FROM program_applications WHERE project = 'research'`), 'accepted');
  noProblems(ctx);
});

test('accepted: three things to do; the parent gives permission without an account', async () => {
  const { ctx, page } = await open('sabina@test.local', `${SITE}/me`, PHONE);
  await page.getByRole('heading', { name: 'You have a place' }).waitFor();
  await page.getByRole('heading', { name: '3 things to do before week 1' }).waitFor();
  assert.equal(await page.getByText('Counts things. Good.').count(), 0, 'internal notes stay internal');
  await shot(page, 'research-05-accepted');
  await page.getByRole('button', { name: 'I commit' }).click();
  await page.getByRole('heading', { name: '2 things to do before week 1' }).waitFor();
  const link = await page.getByLabel('Link for your parent').inputValue();
  assert.match(link, /^https:\/\/research\.turon\.one\/parent\/[0-9a-f]{20}$/);

  const p = await open(null, link, PHONE);
  await p.page.getByRole('heading', { name: 'Sabina Student Turon Research maktabida o‘qishni xohlaydi' }).waitFor();
  await shot(p.page, 'research-06-parent');
  await p.page.getByRole('button', { name: 'Ruxsat beraman' }).click();
  await p.page.getByText('Ism va familiyangizni yozing.').waitFor();
  await p.page.getByRole('button', { name: 'English' }).click();
  await p.page.getByLabel('Your full name').fill('Gulnora Student');
  await p.page.getByRole('button', { name: 'I give permission' }).click();
  await p.page.getByText('We have your permission').waitFor();
  noProblems(p.ctx);

  await page.reload();
  await page.getByRole('heading', { name: '1 thing to do before week 1' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Join on Telegram' }).getAttribute('href'), 'https://t.me/+school');
  await page.evaluate(() => { document.querySelector('a[href="https://t.me/+school"]').addEventListener('click', e => e.preventDefault()); });
  await page.getByRole('link', { name: 'Join on Telegram' }).click();
  await page.getByRole('heading', { name: 'You’re ready' }).waitFor();
  noProblems(ctx);

  await p.page.reload();
  await p.page.getByRole('button', { name: 'Ruxsatni qaytarib olish' }).click();
  await p.page.getByText('Ruxsat qaytarib olindi').waitFor();
  await page.reload();
  await page.getByText('Your parent took their permission back').waitFor();
});

test('a bad link says so, and the example saves nothing', async () => {
  const { ctx, page } = await open(null, `${SITE}/parent/${'0'.repeat(20)}`);
  await page.getByRole('heading', { name: 'Bu havola ishlamaydi' }).waitFor();
  await page.goto(`${SITE}/parents`);
  await page.getByRole('link', { name: 'See the permission page' }).click();
  await page.getByText('Bu namuna.').waitFor();
  await page.getByLabel('Ism va familiyangiz').fill('Namuna Ota');
  await page.getByRole('button', { name: 'Ruxsat beraman' }).click();
  await page.getByText('Rahmat! Ruxsatingizni oldik.').waitFor();
  assert.equal(sql(`SELECT count(*) FROM research_students WHERE parent_name = 'Namuna Ota'`), '0');
  noProblems(ctx);
});

test('the reviewer sees how far the student is', async () => {
  const { ctx, page } = await open('research.reviewer@test.local', 'https://admin.turon.one/research/applications');
  await page.getByRole('button', { name: /Sabina Student/ }).click();
  await page.getByRole('heading', { name: 'Before week 1' }).waitFor();
  await page.getByText(/Taken back on/).waitFor();
  await shot(page, 'research-07-admin');
  noProblems(ctx);
});

test('someone offers to mentor; the lead sees and ticks them off', async () => {
  const { ctx, page } = await open(null, `${SITE}/help`);
  await page.getByRole('button', { name: 'I can review' }).click();
  assert.equal(await page.getByLabel('I’d like to').inputValue(), 'review');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText('Write your name.').waitFor();
  await page.getByLabel('Your name').fill('Nodira Mentor');
  await page.getByLabel('Email or Telegram').fill('@nodira');
  await page.getByLabel(/I’m 16 or older/).check();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText('We’ll write to you').waitFor();
  noProblems(ctx);
  const l = await open('research.lead@test.local', 'https://admin.turon.one/research/helpers');
  await l.page.getByText('Nodira Mentor').waitFor();
  await l.page.getByLabel('Contacted').click();
  await settle(l.page);
  assert.equal(sql('SELECT contacted_at IS NOT NULL FROM research_helpers'), 't');
  await shot(l.page, 'research-08-helpers');
  noProblems(l.ctx);
});

test('waiting list and "no" have their own pages', async () => {
  for (const [status, heading] of [['waitlisted', 'You’re on the waiting list'], ['rejected', 'We couldn’t offer you a place this time']]) {
    sql(`UPDATE program_applications SET status = '${status}' WHERE project = 'research'`);
    const { ctx, page } = await open('sabina@test.local', `${SITE}/me`);
    await page.getByRole('heading', { name: heading }).waitFor();
    noProblems(ctx);
  }
});

test('withdrawing deletes the application', async () => {
  sql(`UPDATE program_applications SET status = 'pending' WHERE project = 'research'`);
  const { ctx, page } = await open('sabina@test.local', `${SITE}/me`);
  await page.getByRole('button', { name: 'Withdraw my application' }).click();
  await page.getByRole('button', { name: 'Yes, withdraw it' }).click();
  await page.getByRole('heading', { name: 'You haven’t applied yet' }).waitFor();
  assert.equal(sql(`SELECT count(*) FROM program_applications WHERE project = 'research'`), '0');
  noProblems(ctx);
});
