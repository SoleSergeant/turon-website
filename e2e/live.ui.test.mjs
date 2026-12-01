// Live committee session in two browsers: the chair's Command Center and a delegate's Live
// Session page, kept up to date over Realtime (useMunCommand). Needs the local stack started
// WITH Realtime (e2e/setup.sh starts it; see README). The chair's changes are made through the
// API as the chair account, so the test checks what each screen hears, not the chair's buttons.
// Run: node --test --test-concurrency=1 e2e/live.ui.test.mjs   (after e2e/build.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems } from './lib/ui.mjs';

let F;
let chairApi;
let chair;
let delegate;
before(async () => {
  F = await fixtures();
  chairApi = await as('chair@test.local');
});
after(async () => { await closeContexts(); await close(); });

test('both screens open with no session yet', async () => {
  delegate = await open('delegate1@test.local', 'https://mun.turon.one/dashboard/live');
  await delegate.page.getByText(/The session hasn't started/).waitFor({ timeout: 15000 });
  chair = await open('chair@test.local', 'https://chair.turon.one/command');
  await chair.page.getByRole('button', { name: /Start session/i }).first().waitFor({ timeout: 15000 });
  await delegate.page.waitForTimeout(2000); // let both Realtime channels join
});

test('chair starts a session: the delegate screen follows without a reload', async () => {
  const r = await chairApi.from('committee_sessions').insert({ committee_id: F.committee, status: 'active', current_mode: 'gsl' }).select('id').single();
  assert.ifError(r.error);
  F.session = r.data.id;
  await delegate.page.getByText(/The session hasn't started/).waitFor({ state: 'detached', timeout: 8000 });
});

test('current speaker: chair sees it at once, the delegate within a few seconds', async () => {
  const s = await chairApi.from('speakers_list').insert({ session_id: F.session, application_id: F.app1, delegate_name: 'Delia One',
    delegate_country: 'France', position: 0, status: 'speaking' }).select('id').single();
  assert.ifError(s.error);
  F.speaker = s.data.id;
  const t = Date.now();
  await chair.page.getByText('France').first().waitFor({ timeout: 5000 });
  assert.ifError((await chairApi.from('committee_sessions').update({ current_speaker_id: F.speaker }).eq('id', F.session)).error);
  await delegate.page.getByText('Delia One').first().waitFor({ timeout: 6000 });
  console.log(`  delegate saw the speaker after ${Date.now() - t}ms`);
  await shot(delegate.page, 'live-01-delegate-speaker');
  await shot(chair.page, 'live-02-chair-speaker');
});

test('speakers list: chair screen gets additions and removals live', async () => {
  const s = await chairApi.from('speakers_list').insert({ session_id: F.session, application_id: F.app1, delegate_name: 'Delia One',
    delegate_country: 'Japan', position: 1, status: 'waiting' }).select('id').single();
  assert.ifError(s.error);
  await chair.page.getByText('Japan').first().waitFor({ timeout: 5000 });
  // Removals arrive as unfiltered DELETE events.
  assert.ifError((await chairApi.from('speakers_list').delete().eq('id', s.data.id)).error);
  await chair.page.getByText('Japan').first().waitFor({ state: 'detached', timeout: 5000 });
});

test('a motion reaches the delegate screen (session change or 10-second refresh)', async () => {
  // The Command Center shows motions in voting mode.
  assert.ifError((await chairApi.from('committee_sessions').update({ current_mode: 'voting' }).eq('id', F.session)).error);
  await chair.page.waitForTimeout(1500);
  const m = await chairApi.from('motions').insert({ session_id: F.session, motion_type: 'moderated_caucus', proposer_name: 'Chair',
    description: 'Moderated caucus on water', status: 'voting' }).select('id').single();
  assert.ifError(m.error);
  await chair.page.getByText('Moderated caucus on water').first().waitFor({ timeout: 5000 });
  await delegate.page.getByText('Moderated caucus on water').first().waitFor({ timeout: 13000 });
});

test('the delegate sees their own place on the speakers list', async () => {
  assert.ifError((await chairApi.from('speakers_list').update({ status: 'done' }).eq('id', F.speaker)).error);
  assert.ifError((await chairApi.from('committee_sessions').update({ current_mode: 'gsl' }).eq('id', F.session)).error);
  const s = await chairApi.from('speakers_list').insert({ session_id: F.session, application_id: F.app1, delegate_name: 'Delia One',
    delegate_country: 'Kenya', position: 5, status: 'waiting' }).select('id').single();
  assert.ifError(s.error);
  await delegate.page.getByText(/You speak next|You are \d+(st|nd|rd|th) on the speakers list/).first().waitFor({ timeout: 13000 });
});

// The clock: every screen works it out from the saved start time and time left.
const shown = async (page) => {
  const t = await page.getByRole('timer').first().getAttribute('aria-label');
  const m = t.match(/(\d+):(\d+)/);
  return Number(m[1]) * 60 + Number(m[2]);
};
test('clock: a running timer shows the same time on both screens, and resuming after a pause loses no time', async () => {
  const started = new Date(Date.now() - 10_000).toISOString();
  assert.ifError((await chairApi.from('committee_sessions').update({ timer_duration: 60, timer_remaining: 60, timer_running: true, timer_started_at: started }).eq('id', F.session)).error);
  await delegate.page.waitForTimeout(2500);
  const d1 = await shown(delegate.page), c1 = await shown(chair.page);
  assert.ok(d1 <= 49 && d1 >= 44, `delegate shows ${d1}s, expected ~47`);
  assert.ok(Math.abs(d1 - c1) <= 1, `chair ${c1}s vs delegate ${d1}s`);
  // Pause with 40 s left, wait, then resume the way the chair's screen does (fresh start time).
  assert.ifError((await chairApi.from('committee_sessions').update({ timer_running: false, timer_remaining: 40 }).eq('id', F.session)).error);
  await delegate.page.waitForTimeout(4000);
  assert.equal(await shown(delegate.page), 40);
  assert.ifError((await chairApi.from('committee_sessions').update({ timer_running: true, timer_remaining: 40, timer_started_at: new Date().toISOString() }).eq('id', F.session)).error);
  await delegate.page.waitForTimeout(2000);
  const d2 = await shown(delegate.page);
  assert.ok(d2 >= 36 && d2 <= 40, `after resume the delegate shows ${d2}s, expected ~38 (the pause must not count)`);
});

test('chair: Space pauses the clock from the keyboard', async () => {
  await chair.page.getByRole('heading', { level: 1 }).click();
  await chair.page.keyboard.press('Space');
  await chair.page.getByRole('button', { name: /Resume/ }).first().waitFor({ timeout: 5000 });
  await chair.page.waitForTimeout(1000);
  const r = sql(`SELECT timer_running FROM committee_sessions WHERE id = '${F.session}'`);
  assert.equal(r, 'f');
});

test('another committee\'s session doesn\'t reach this delegate', async () => {
  const other = sql(`INSERT INTO committee_sessions (committee_id, status, current_mode, current_topic) VALUES ('${F.committee2}', 'active', 'gsl', 'Other committee topic') RETURNING id`);
  assert.ok(other);
  await delegate.page.waitForTimeout(2500);
  assert.equal(await delegate.page.getByText('Other committee topic').count(), 0);
  noProblems(delegate.ctx);
  noProblems(chair.ctx);
});

test('an ended session: the delegate is told, and the chair gets the start screen after a reload', async () => {
  assert.ifError((await chairApi.from('committee_sessions').update({ status: 'ended' }).eq('id', F.session)).error);
  await delegate.page.getByText(/The session hasn't started/).waitFor({ timeout: 8000 });
  await chair.page.reload();
  await chair.page.getByRole('button', { name: /Start session/i }).first().waitFor({ timeout: 15000 });
  await chair.page.getByRole('button', { name: /See its record/ }).click();
  await chair.page.getByText('Session record').waitFor({ timeout: 8000 });
  await shot(chair.page, 'live-03-chair-record');
});
