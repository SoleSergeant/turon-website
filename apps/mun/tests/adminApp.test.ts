import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appTabs, topicsFor, TOPICS, isIos } from '../src/lib/adminApp.ts';
import { isOurWorker } from '../src/lib/adminWorker.ts';
import { accessFor, type Level, type Membership, type Scope } from '../src/lib/adminNav.ts';

const m = (...p: [Scope, Level][]): Membership[] => p.map(([project, role]) => ({ project, role }));
const tabs = (x: Membership[]) => appTabs(x).map(t => `${t.label}: ${t.pages.map(p => p.path).join(' ')}`);

test('owner: Today, every application list, every check-in', () => {
  assert.deepEqual(tabs(m(['all', 'owner'])), [
    'Today: /today',
    'Applications: /delegates /chairs /volunteers /debate /vibe/applications /research/applications /team/applications',
    'Check-in: /check-in /debate-check-in /vibe/check-in',
  ]);
});

test('each level gets only what it may open', () => {
  assert.deepEqual(tabs(m(['mun', 'lead'])), ['Overview: /dashboard', 'Applications: /delegates /chairs /volunteers', 'Check-in: /check-in']);
  assert.deepEqual(tabs(m(['mun', 'logistics'])), ['Overview: /dashboard', 'Applications: /volunteers', 'Check-in: /check-in']);
  assert.deepEqual(tabs(m(['mun', 'desk'])), ['Check-in: /check-in']);
  assert.deepEqual(tabs(m(['debate', 'reviewer'])), ['Overview: /debate-home', 'Applications: /debate', 'Judging: /judging']);
  assert.deepEqual(tabs(m(['debate', 'judge'])), ['Judging: /judging']);
  assert.deepEqual(tabs(m(['debate', 'desk'], ['vibe', 'desk'])), ['Today: /today', 'Check-in: /debate-check-in /vibe/check-in']);
  assert.deepEqual(tabs(m(['research', 'reviewer'])), ['Applications: /research/applications']);
  assert.deepEqual(tabs([]), []);
});

test('at most four tabs, so More always fits', () => {
  const all: Membership[][] = [m(['all', 'owner']), m(['debate', 'lead']), m(['mun', 'lead'], ['debate', 'judge'])];
  for (const x of all) assert.ok(appTabs(x).length <= 4, tabs(x).join());
});

test('notification topics follow the level', () => {
  const t = (x: Membership[]) => topicsFor(x).map(y => y.id);
  assert.deepEqual(t(m(['all', 'owner'])), TOPICS.map(x => x.id));
  assert.deepEqual(t(m(['mun', 'academics'])), ['mun_delegates', 'mun_chairs', 'mun_messages']);
  assert.deepEqual(t(m(['mun', 'logistics'])), ['mun_volunteers']);
  assert.deepEqual(t(m(['mun', 'desk'])), []);
  assert.deepEqual(t(m(['debate', 'judge'])), []);
  assert.deepEqual(t(m(['vibe', 'reviewer'])), ['vibe']);
});

test('a topic is for exactly the levels that may open its page', () => {
  for (const t of TOPICS) {
    if (!t.path) continue;
    assert.deepEqual({ project: t.project, roles: t.roles }, accessFor(t.path), t.id);
  }
});

test('only the admin host keeps its worker', () => {
  assert.equal(isOurWorker('https://admin.turon.one/admin-sw.js'), true);
  assert.equal(isOurWorker('https://admin.turon.one/sw.js'), false);
  assert.equal(isOurWorker('https://mun.turon.one/admin-sw.js'), false);
  assert.equal(isOurWorker(''), false);
  assert.equal(isOurWorker('https://team.turon.one/tasks-sw.js'), true);
  assert.equal(isOurWorker('https://admin.turon.one/tasks-sw.js'), false);
});

test('iPhones and iPads (which say they are a Mac) are recognised', () => {
  assert.equal(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5), true);
  assert.equal(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(isIos('Mozilla/5.0 (Linux; Android 15)', 5), false);
});
