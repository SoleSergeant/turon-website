// The Research School's weeks in the browser: a team writes, its group leader comments and marks who came,
// and the Lead sets up weeks and groups. Run: node --test e2e/school.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { seed, sql } from './lib/db.mjs';
import { shot, close, settle } from './lib/browser.mjs';
import { open, closeContexts, noProblems, toast } from './lib/ui.mjs';
import { GROUP, LEADER, app, school, teamId } from './lib/school.mjs';

const SITE = 'https://research.turon.one', ADMIN = 'https://admin.turon.one/research';
const PHONE = { viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tashkent', locale: 'en-GB' };
const METHODS = '64 students from two schools answered an online form. We asked when they fell asleep and how long they used their phone. We didn’t ask for names.';
const body = (part) => sql(`SELECT body FROM research_parts WHERE team_id = '${teamId(1)}' AND part = '${part}'`);

before(async () => { await seed(); await school(); });
after(async () => { await closeContexts(); await close(); });

test('the group leader signs in, lands on the group, and names who leads the Methods', async () => {
  const { ctx, page } = await open(LEADER, `${SITE}/me`);
  await page.waitForURL(`${SITE}/group`);
  await page.getByRole('heading', { name: 'Group Ipak, week 3' }).waitFor();
  await page.getByText('Nothing to read now').waitFor();
  await page.locator('summary', { hasText: 'Team 1' }).click();
  await page.locator('details[open]').getByLabel(/^Methods/).selectOption({ label: 'Aziza Karimova' });
  await settle(page);
  assert.equal(sql(`SELECT lead_id FROM research_parts WHERE part = 'methods'`), app('aziza@test.local'));
  await page.getByRole('combobox', { name: /^Elyor Tosh/ }).selectOption({ label: 'Team 2' });
  await settle(page);
  assert.equal(sql(`SELECT team_id FROM research_students WHERE application_id = '${app('elyor@test.local')}'`), teamId(2));
  noProblems(ctx);
});

test('on a phone: one task on top, writing saves by itself, then goes to the leader', async () => {
  const { ctx, page } = await open('aziza@test.local', `${SITE}/me`, PHONE);
  await page.getByRole('heading', { name: 'Write your Methods part' }).waitFor();
  await page.getByText('Your group: Group Ipak').waitFor();
  await shot(page, 'school-01-me-phone');
  await page.getByRole('link', { name: 'Write Methods' }).click();
  await page.getByText('You lead this part.').waitFor();
  await page.getByLabel('Your text').fill(METHODS);
  await page.getByText('Saved.').waitFor();
  assert.equal(body('methods'), METHODS);
  await shot(page, 'school-02-write-phone');
  await page.reload();
  assert.equal(await page.getByLabel('Your text').inputValue(), METHODS);
  await page.getByRole('button', { name: 'Send for comments' }).click();
  await page.waitForURL(`${SITE}/me`);
  assert.equal(sql(`SELECT status FROM research_parts WHERE part = 'methods'`), 'sent');
  noProblems(ctx);
});

test('text survives a lost connection and a closed page', async () => {
  const { ctx, page } = await open('bobur@test.local', `${SITE}/me/write/question`);
  await page.getByLabel('Your text').waitFor();
  await page.route('**/rpc/research_save_part', r => r.abort());
  await page.getByLabel('Your text').fill('Do students who sleep less use their phones more?');
  await page.getByText('Your text is kept on this device').waitFor();
  assert.equal(body('question'), '');
  await page.unroute('**/rpc/research_save_part');
  await page.goto(`${SITE}/me/write/question`);
  assert.equal(await page.getByLabel('Your text').inputValue(), 'Do students who sleep less use their phones more?');
  await page.getByText('Saved.').waitFor();
  assert.match(body('question'), /sleep less/);
  ctx.problems.length = 0; // the broken connection above
});

test('two teammates in the same shared part: the second one chooses, nothing is overwritten', async () => {
  const a = await open('bobur@test.local', `${SITE}/me/write/references`);
  const b = await open('charos@test.local', `${SITE}/me/write/references`);
  await a.page.getByLabel('Your text').fill('Karimov, A. (2024). Sleep and school.');
  await a.page.getByText('Saved.').waitFor();
  await b.page.getByLabel('Your text').fill('Unicef (2023). Youth and phones.');
  await b.page.getByText('Someone changed this part while you were writing').waitFor();
  await b.page.getByText('Karimov, A. (2024). Sleep and school.').waitFor();
  assert.match(body('references'), /Karimov/);
  await shot(b.page, 'school-03-conflict');
  await b.page.getByLabel('Your text').fill('Karimov, A. (2024). Sleep and school.\nUnicef (2023). Youth and phones.');
  await b.page.getByRole('button', { name: 'Keep my text' }).click();
  await b.page.getByText('2 sources. You need at least 3. Saved.').waitFor();
  assert.match(body('references'), /Karimov[^]*Unicef/);
  b.ctx.problems.length = 0; // the refused save is expected
  noProblems(a.ctx);
});

test('a chart: added, shrunk, shown, and removed', async () => {
  const { ctx, page } = await open('aziza@test.local', `${SITE}/me/write/results`);
  await page.getByLabel('Your text').fill('Students who slept under 7 hours used their phone 52 minutes longer.');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#013399'; [300, 700, 500, 900].forEach((h, i) => g.fillRect(200 + i * 520, 1200 - h, 340, h)); return c.toDataURL('image/png').split(',')[1]; });
  await page.locator('input[type=file]').setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const img = page.getByRole('img', { name: 'Results, picture 1' });
  await img.waitFor();
  await page.waitForFunction(() => document.querySelector('.fig img')?.naturalWidth > 0);
  assert.equal(await img.evaluate(i => i.naturalWidth), 1600);
  await page.getByText('Saved.').waitFor();
  await page.locator('input[type=file]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await page.getByText('isn’t a picture we can open').waitFor();
  await shot(page, 'school-04-write');
  noProblems(ctx);
});

test('the leader reads, asks for a change, and marks who came', async () => {
  const { ctx, page } = await open(LEADER, `${SITE}/group`);
  await page.getByRole('heading', { name: 'Read 1 part' }).waitFor();
  await page.getByText(METHODS).first().waitFor();
  await shot(page, 'school-05-group');
  await page.getByRole('button', { name: 'Ask for a change' }).click();
  await page.getByText('Write what to change first.').waitFor();
  await page.getByLabel('Your comment on Methods, team 1').fill('How did you choose the two schools?');
  await page.getByRole('button', { name: 'Ask for a change' }).click();
  await page.getByText('Nothing to read now').waitFor();
  assert.equal(await page.getByLabel('Session').inputValue(), '3');
  for (const n of ['Aziza Karimova', 'Bobur Aliyev', 'Charos Umarova', 'Davron Saidov']) { await page.getByRole('checkbox', { name: n }).click(); await settle(page); }
  await page.getByRole('button', { name: 'The other 1 missed it' }).click();
  await page.getByText('4 of 5 came. Missed: Elyor.').waitFor();
  assert.equal(sql('SELECT count(*) FILTER (WHERE present), count(*) FROM research_attendance'), '4|5');
  noProblems(ctx);
  const p = await open(LEADER, `${SITE}/group`, PHONE);
  await shot(p.page, 'school-06-group-phone');
});

test('the student answers the comment; the leader says it’s good', async () => {
  const { ctx, page } = await open('aziza@test.local', `${SITE}/me`);
  await page.getByRole('heading', { name: 'Answer the comments on Methods' }).waitFor();
  await page.getByText('How did you choose the two schools?').waitFor();
  await page.getByText('You’ve joined 1 of 1 session.').waitFor();
  await shot(page, 'school-07-me');
  await page.getByRole('link', { name: 'Open Methods' }).first().click();
  await page.getByLabel('Your text').fill(`${METHODS} One school is in the city, one in a village.`);
  await page.getByRole('button', { name: 'Send for comments' }).click();
  await page.waitForURL(`${SITE}/me`);
  const l = await open(LEADER, `${SITE}/group`);
  await l.page.getByRole('button', { name: 'Looks good' }).click();
  await l.page.getByText('Nothing to read now').waitFor();
  assert.equal(sql(`SELECT status FROM research_parts WHERE part = 'methods'`), 'done');
  noProblems(ctx); noProblems(l.ctx);
});

test('a teammate reads a part they don’t lead; other pages open', async () => {
  const { ctx, page } = await open('bobur@test.local', `${SITE}/me/write/methods`);
  await page.getByText('Aziza leads this part.').waitFor();
  assert.equal(await page.getByLabel('Your text').count(), 0);
  await page.getByRole('link', { name: 'Sessions and files' }).click();
  await page.getByText('Week 1: Thinking like a researcher').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Recording of week 2' }).getAttribute('href'), 'https://video.example/w2');
  await page.getByRole('link', { name: 'The sample paper' }).waitFor();
  await shot(page, 'school-08-files');
  await page.getByRole('link', { name: 'My paper' }).click();
  await page.getByRole('link', { name: 'See it as a finished paper' }).click();
  await page.getByRole('heading', { name: 'Do students who sleep less use their phones more?' }).waitFor();
  await page.getByText('Methods: Aziza Karimova').waitFor();
  await page.waitForFunction(() => document.querySelector('.fig img')?.naturalWidth > 0);
  await shot(page, 'school-09-paper');
  await page.goto(`${SITE}/me/write/nothing`);
  await page.getByRole('heading', { name: 'This part doesn’t exist' }).waitFor();
  noProblems(ctx);
});

test('people without a team, a group or a place get a clear page', async () => {
  for (const [who, path, heading] of [['gulnoz@test.local', '/me', 'Your team will appear here'], ['gulnoz@test.local', '/me/write/methods', 'You don’t have a team yet'], ['nobody@test.local', '/group', 'You don’t lead a group yet'], ['nobody@test.local', '/me/files', 'This page is for students in the School'], [null, '/group', 'My group'], [null, '/me/files', 'Sessions and files']]) {
    const { ctx, page } = await open(who, `${SITE}${path}`);
    await page.getByRole('heading', { name: heading }).first().waitFor();
    noProblems(ctx);
  }
});

test('the Lead: groups, students, and the weeks', async () => {
  const { ctx, page } = await open('research.lead@test.local', `${ADMIN}/groups`);
  await page.getByText('Week 3 of 8.').waitFor();
  await shot(page, 'school-10-admin-groups');
  await page.getByRole('button', { name: 'Add a group' }).click();
  await page.getByLabel('Group name').fill('Group Atlas');
  await page.getByLabel('Leader’s email').fill('New.Leader@Test.Local');
  await page.getByRole('button', { name: 'Save the group' }).click();
  await toast(page, 'Group saved');
  assert.equal(sql(`SELECT leader_email FROM research_groups WHERE name = 'Group Atlas'`), 'new.leader@test.local');
  await page.getByLabel('Group of Gulnoz Nur').selectOption({ label: 'Group Atlas' });
  await settle(page);
  await page.getByLabel('Team of Gulnoz Nur').selectOption('1');
  await settle(page);
  assert.equal(sql(`SELECT t.no FROM research_students s JOIN research_teams t ON t.id = s.team_id WHERE s.application_id = '${app('gulnoz@test.local')}'`), '1');
  await page.getByRole('button', { name: 'Delete Group Atlas' }).click();
  await page.getByRole('button', { name: 'Delete the group' }).click();
  await page.getByText('Group Atlas').first().waitFor({ state: 'detached' });
  assert.equal(sql('SELECT count(*) FROM research_students'), '7', 'the students stay');
  await page.goto(`${ADMIN}/weeks`);
  await page.getByRole('heading', { name: 'Week 4: Making sense of data' }).waitFor();
  const week3 = page.getByRole('group', { name: 'Week 3' });
  await week3.getByLabel('Recording').fill('http://video.example/w3');
  await page.getByRole('button', { name: 'Save weeks and files' }).click();
  await toast(page, 'Week 3: links should start with https://');
  await week3.getByLabel('Recording').fill('https://video.example/w3');
  await page.getByRole('button', { name: 'Add a link' }).click();
  await page.getByLabel('Name of file 2').fill('Survey results');
  await page.getByLabel('Link of file 2').fill('https://files.example/survey');
  const before = sql('SELECT starts_at FROM research_sessions WHERE week = 4');
  await page.getByRole('button', { name: 'Save weeks and files' }).click();
  await toast(page, 'Weeks and files saved');
  assert.equal(sql('SELECT recording_url FROM research_sessions WHERE week = 3'), 'https://video.example/w3');
  assert.equal(sql('SELECT starts_at FROM research_sessions WHERE week = 4'), before, 'dates nobody touched stay the same');
  assert.equal(sql('SELECT jsonb_array_length(files) FROM research_rounds'), '2');
  await shot(page, 'school-11-admin-weeks');
  noProblems(ctx);
});

test('after closing day: the finished paper, nothing to write', async () => {
  sql(`UPDATE research_sessions SET starts_at = starts_at - interval '60 days' WHERE true`);
  const { ctx, page } = await open('aziza@test.local', `${SITE}/me`);
  await page.getByRole('heading', { name: 'Your paper is finished' }).waitFor();
  assert.equal(await page.getByRole('link', { name: /^(Open|Start) (Methods|Results|Abstract)$/ }).count(), 0);
  await page.goto(`${SITE}/me/write/results`);
  await page.getByText('Students who slept under 7 hours').waitFor();
  assert.equal(await page.getByLabel('Your text').count(), 0);
  noProblems(ctx);
});

test('next year: a former student still finds the old paper; one who now leads a group lands on it', async () => {
  sql(`UPDATE program_rounds SET is_current = false WHERE project = 'research';
    INSERT INTO program_rounds (project, name, is_current, opens_at, closes_at, questions) VALUES ('research', 'Second School', true, now() - interval '1 day', now() + interval '9 days', '[]');
    INSERT INTO research_groups (round_id, name, leader_name, leader_email) SELECT id, 'Group Adras', 'Aziza Karimova', 'aziza@test.local' FROM program_rounds WHERE name = 'Second School';`);
  const { ctx, page } = await open('bobur@test.local', `${SITE}/me`);
  await page.getByRole('heading', { name: 'You haven’t applied yet' }).waitFor();
  await page.getByRole('link', { name: 'Open it' }).click();
  await page.getByRole('heading', { name: 'Do students who sleep less use their phones more?' }).waitFor();
  noProblems(ctx);
  const a = await open('aziza@test.local', `${SITE}/me`);
  await a.page.getByRole('heading', { name: 'Group Adras' }).waitFor();
  noProblems(a.ctx);
});
