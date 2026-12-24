// Two admins at work on the same people: the second must not silently undo the first.
// Run: node --test --test-concurrency=1 e2e/together.ui.test.mjs   (after e2e/build.sh)
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { close, settle } from './lib/browser.mjs';
import { open, closeContexts, noProblems } from './lib/ui.mjs';

const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true };
const ADMIN = 'https://admin.turon.one';
const CHANGED = /Someone else has just changed this/;
let F;
before(async () => { F = await fixtures(); });
afterEach(closeContexts);
after(close);

// path, table, id, the state the first admin saves
for (const [name, who, path, table, id, person, first] of [
  ['a Vibe team', 'vibe.reviewer@test.local', '/vibe/applications', 'program_applications', () => F.vibeApp, null, 'accepted'],
  ['a debater', 'debate.reviewer@test.local', '/debate', 'debate_registrations', () => F.reg1, 'Dana Debater', 'waitlisted'],
  ['a delegate', 'mun.academics@test.local', '/delegates', 'applications', () => F.app1, null, 'waitlisted'],
]) test(`${name}: a decision made meanwhile is shown, not overwritten`, async () => {
  const { ctx, page } = await open(who, ADMIN + path, PHONE);
  page.setDefaultTimeout(8000);
  const before = sql(`SELECT status FROM ${table} WHERE id = '${id()}'`);
  const title = person ?? sql(table === 'applications' ? `SELECT full_name FROM applications WHERE id = '${id()}'` : `SELECT team_name FROM program_applications WHERE id = '${id()}'`);
  await page.getByText(title, { exact: true }).first().click();
  await page.getByRole('button', { name: 'Reject', exact: true }).last().waitFor();
  // Another admin decides while this one is still reading. (Triggers off: SQL is not a member of staff.)
  sql(`SET session_replication_role = replica; UPDATE ${table} SET status = '${first}' WHERE id = '${id()}'`);
  await page.getByRole('button', { name: 'Reject', exact: true }).last().click();
  await page.getByText(CHANGED).first().waitFor();
  assert.equal(sql(`SELECT status FROM ${table} WHERE id = '${id()}'`), first, `was ${before}`);
  // Now that they know, the same tap is a real decision.
  await settle(page);
  await page.getByRole('button', { name: 'Reject', exact: true }).last().click();
  await assert.doesNotReject(async () => {
    for (let i = 0; i < 20; i++) { if (sql(`SELECT status FROM ${table} WHERE id = '${id()}'`) === 'rejected') return; await page.waitForTimeout(200); }
    throw new Error('the second, informed decision was not saved');
  });
  noProblems(ctx);
});
