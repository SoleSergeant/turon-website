// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatLength, formatMonth, memberSince, monthsBetween, monthToDate, dateToMonth, period, rolePhrase, serviceLength, serviceLines, serviceSpan, sortEntries } from '../src/lib/teamRecord.ts';

test('months format and round-trip through the month input', () => {
  assert.equal(formatMonth('2025-03-01'), 'March 2025');
  assert.equal(formatMonth(null), '');
  assert.equal(monthToDate('2025-03'), '2025-03-01');
  assert.equal(monthToDate(''), null);
  assert.equal(dateToMonth('2025-03-01'), '2025-03');
});

test('a current member with no earlier roles: one line from the join date to now', () => {
  const lines = serviceLines({ role: 'Head of Media', team: 'TuronMUN', is_past: false, joined_on: '2025-03-01', left_on: null, history: [] });
  assert.equal(lines.length, 1);
  assert.equal(period(lines[0]), 'March 2025 – now');
  assert.equal(rolePhrase(lines[0]), 'Head of Media, TuronMUN');
});

test('earlier roles come first; the current role starts when the last one ended', () => {
  const lines = serviceLines({
    role: 'Director', team: 'Leadership', is_past: false, joined_on: '2024-06-01', left_on: null,
    history: [
      { role: 'Media manager', team: 'TuronMUN', started_on: '2025-01-01', ended_on: '2025-09-01' },
      { role: 'Volunteer', team: 'Volunteers', started_on: '2024-06-01', ended_on: '2024-12-01' },
    ],
  });
  assert.deepEqual(lines.map(l => l.role), ['Volunteer', 'Media manager', 'Director']);
  assert.equal(period(lines[2]), 'September 2025 – now');
  assert.equal(rolePhrase(lines[0]), 'Volunteer');
  assert.equal(rolePhrase(lines[2]), 'Director');
});

test('a former member ends at the leave date; missing dates give no period text', () => {
  const [l] = serviceLines({ role: null, team: 'Volunteers', is_past: true, joined_on: null, left_on: '2026-06-01', history: [] });
  assert.equal(l.role, 'Volunteer');
  assert.equal(l.current, false);
  assert.equal(period(l), 'Until June 2026');
  assert.equal(period({ started_on: null, ended_on: null, current: true }), '');
});

test('member since is the earliest month on the record', () => {
  const base = { is_past: false, left_on: null };
  assert.equal(memberSince({ ...base, joined_on: null, history: [{ role: 'x', team: 'y', started_on: '2025-02-01', ended_on: null }, { role: 'x', team: 'y', started_on: '2024-11-01', ended_on: null }] }), '2024-11-01');
  assert.equal(memberSince({ ...base, joined_on: '2024-06-01', history: [] }), '2024-06-01');
  assert.equal(memberSince({ ...base, joined_on: null, history: [] }), null);
  // An earlier role that began before the join date set for them wins.
  assert.equal(memberSince({ ...base, joined_on: '2025-09-01', history: [{ role: 'Volunteer', team: 'Volunteers', started_on: '2024-06-01', ended_on: '2025-08-01' }] }), '2024-06-01');
  // A role with only an end month counts by that month.
  assert.equal(memberSince({ ...base, joined_on: '2025-09-01', history: [{ role: 'Volunteer', team: 'Volunteers', started_on: null, ended_on: '2025-01-01' }] }), '2025-01-01');
});

test('earlier roles sort by start, then end; undated roles go last', () => {
  const e = (role: string, started_on: string | null, ended_on: string | null) => ({ role, team: 'TuronMUN', started_on, ended_on });
  const sorted = sortEntries([e('undated', null, null), e('b', '2025-01-01', '2025-06-01'), e('end only', null, '2024-09-01'), e('a', '2025-01-01', '2025-03-01'), e('first', '2024-06-01', null)]);
  assert.deepEqual(sorted.map(x => x.role), ['first', 'end only', 'a', 'b', 'undated']);
  const lines = serviceLines({ role: 'Director', team: 'Leadership', is_past: false, joined_on: null, left_on: null, history: [e('undated', null, null), e('first', '2024-06-01', '2024-12-01')] });
  assert.deepEqual(lines.map(l => l.role), ['first', 'undated', 'Director']);
});

test('service span and length run from the earliest month to now or the latest end', () => {
  const today = new Date(2026, 11, 1);
  const current = { is_past: false, joined_on: '2025-09-01', left_on: null, history: [{ role: 'Volunteer', team: 'Volunteers', started_on: '2024-06-01', ended_on: '2025-08-01' }] };
  assert.deepEqual(serviceSpan(current), { from: '2024-06-01', to: null, current: true });
  assert.equal(serviceLength(current, today), '2 years 6 months');
  const former = { is_past: true, joined_on: '2024-06-01', left_on: null, history: [{ role: 'Media', team: 'TuronMUN', started_on: '2024-06-01', ended_on: '2025-06-01' }] };
  assert.deepEqual(serviceSpan(former), { from: '2024-06-01', to: '2025-06-01', current: false });
  assert.equal(serviceLength(former, today), '1 year');
  assert.equal(serviceLength({ is_past: true, joined_on: '2024-06-01', left_on: null, history: [] }, today), '');
  assert.equal(serviceLength({ is_past: false, joined_on: null, left_on: null, history: [] }, today), '');
});

test('length of service', () => {
  assert.equal(monthsBetween('2025-03-01', '2026-06-01'), 15);
  assert.equal(formatLength(15), '1 year 3 months');
  assert.equal(formatLength(12), '1 year');
  assert.equal(formatLength(2), '2 months');
  assert.equal(formatLength(0), 'less than a month');
  assert.equal(monthsBetween('2025-03-01', null, new Date(2026, 11, 1)), 21);
  assert.equal(monthsBetween(null, null), null);
  assert.equal(monthsBetween('2026-06-01', '2025-01-01'), null);
});
