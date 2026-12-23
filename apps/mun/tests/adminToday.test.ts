// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ageLabel, badgeCounts, canOpen, debateHistoryAlert, failedSources, projectCounts, telegramAlert, total, visibleAlerts, waitingItems,
  type Source,
} from '../src/lib/adminToday.ts';
import type { Membership } from '../src/lib/adminNav.ts';

const OWNER: Membership[] = [{ project: 'all', role: 'owner' }];
const rows = (...d: string[]) => d.map(created_at => ({ created_at }));
const src = (key: string, project: Source['project'], path: string, badge: Source['badge'], r: Source['rows']): Source =>
  ({ key, project, label: key, path, action: 'Review', badge, rows: r });

const SOURCES: Source[] = [
  src('mun-delegates', 'mun', '/delegates', 'applications', rows('2026-11-28T10:00:00Z', '2026-11-27T10:00:00Z')),
  src('mun-volunteers', 'mun', '/volunteers', 'applications', rows('2026-11-29T10:00:00Z')),
  src('mun-messages', 'mun', '/messages', 'messages', []),
  src('debate-registrations', 'debate', '/debate', 'debaters', rows('2026-11-26T10:00:00Z')),
  src('vibe-applications', 'vibe', '/vibe/applications', 'vibe', null),
];

test('owner sees every non-empty source with count and oldest', () => {
  const items = waitingItems(SOURCES, OWNER);
  assert.deepEqual(items.map(i => [i.key, i.count]), [['mun-delegates', 2], ['mun-volunteers', 1], ['debate-registrations', 1]]);
  assert.equal(items[0].oldest, '2026-11-27T10:00:00Z');
  assert.equal(total(items), 4);
  assert.deepEqual(badgeCounts(items), { applications: 3, debaters: 1 });
  assert.deepEqual(projectCounts(items), { mun: 3, debate: 1 });
});

test('items follow page access: academics never see volunteers, judges see nothing', () => {
  const academics = waitingItems(SOURCES, [{ project: 'mun', role: 'academics' }]);
  assert.deepEqual(academics.map(i => i.key), ['mun-delegates']);
  const logistics = waitingItems(SOURCES, [{ project: 'mun', role: 'logistics' }]);
  assert.deepEqual(logistics.map(i => i.key), ['mun-volunteers']);
  assert.deepEqual(waitingItems(SOURCES, [{ project: 'debate', role: 'judge' }]), []);
  assert.ok(!canOpen([{ project: 'mun', role: 'desk' }], '/delegates'));
  assert.ok(canOpen([{ project: 'mun', role: 'desk' }], '/check-in'));
});

test('applications to join the team: Owners and Directors', () => {
  const team = [src('team-applications', 'team', '/team/applications', 'team', rows('2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z'))];
  assert.deepEqual(waitingItems(team, OWNER).map(i => [i.project, i.count]), [['team', 2]]);
  assert.equal(waitingItems(team, [{ project: 'team', role: 'director' }]).length, 1);
  for (const project of ['mun', 'debate', 'vibe', 'research'] as const) assert.deepEqual(waitingItems(team, [{ project, role: 'lead' }]), []);
});

test('a source that failed to load is reported, never counted as 0', () => {
  assert.deepEqual(failedSources(SOURCES, OWNER).map(s => s.key), ['vibe-applications']);
  assert.deepEqual(failedSources(SOURCES, [{ project: 'mun', role: 'academics' }]), []);
});

test('Telegram: alert only when it stopped by itself or messages wait while off', () => {
  assert.equal(telegramAlert({ enabled: true, stop_reason: null }, 5), null);
  assert.equal(telegramAlert({ enabled: false, stop_reason: null }, 0), null);
  assert.equal(telegramAlert(null, 3), null);
  const stopped = telegramAlert({ enabled: false, stop_reason: 'PEER_FLOOD' }, 2)!;
  assert.equal(stopped.tone, 'red');
  assert.match(stopped.text, /PEER_FLOOD.*2 messages are waiting/);
  assert.match(telegramAlert({ enabled: false, stop_reason: null }, 1)!.text, /off and 1 message is queued/);
});

test('Debate: save-results alert only when judges scored after the last save', () => {
  assert.equal(debateHistoryAlert(null, null, 10), null);
  assert.equal(debateHistoryAlert('2026-11-20T10:00:00Z', '2026-11-21T10:00:00Z', 10), null);
  assert.equal(debateHistoryAlert('2026-11-20T10:00:00Z', null, 0), null);
  assert.equal(debateHistoryAlert('2026-11-22T10:00:00Z', '2026-11-21T10:00:00Z', 10)!.tone, 'amber');
});

test('alerts: only for those who may act, red first', () => {
  const a = [debateHistoryAlert('2026-11-22T10:00:00Z', null, 3), telegramAlert({ enabled: false, stop_reason: 'x' }, 0)];
  assert.deepEqual(visibleAlerts(a, OWNER).map(x => x.key), ['telegram', 'debate-history']);
  assert.deepEqual(visibleAlerts(a, [{ project: 'debate', role: 'lead' }]).map(x => x.key), ['debate-history']);
  assert.deepEqual(visibleAlerts(a, [{ project: 'debate', role: 'reviewer' }]), []);
});

test('ageLabel', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  assert.equal(ageLabel(null, now), '');
  assert.equal(ageLabel('2026-11-30T11:59:30Z', now), 'just now');
  assert.equal(ageLabel('2026-11-30T11:15:00Z', now), '45 minutes');
  assert.equal(ageLabel('2026-11-30T11:00:00Z', now), '1 hour');
  assert.equal(ageLabel('2026-11-29T12:00:00Z', now), '1 day');
  assert.equal(ageLabel('2026-11-26T12:00:00Z', now), '4 days');
  assert.equal(ageLabel('2026-12-01T12:00:00Z', now), 'just now');
});
