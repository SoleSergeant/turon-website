import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remainingAt, createClockOffset, formatClock, formatDuration, timerTone, reorderPositions } from '../src/lib/munTimer.ts';

const T0 = Date.parse('2026-12-01T09:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

test('a paused timer shows the saved time', () => {
  assert.equal(remainingAt({ timer_running: false, timer_remaining: 75, timer_started_at: iso(T0) }, T0 + 60_000), 75);
});

test('a running timer counts down from its start and stops at zero', () => {
  const s = { timer_running: true, timer_remaining: 90, timer_started_at: iso(T0) };
  assert.equal(remainingAt(s, T0), 90);
  assert.equal(remainingAt(s, T0 + 999), 90);
  assert.equal(remainingAt(s, T0 + 30_000), 60);
  assert.equal(remainingAt(s, T0 + 200_000), 0);
});

test('pause then resume: time spent paused is not counted (resume writes a new start)', () => {
  // Started at T0 with 60 s, paused after 20 s → 40 saved.
  const paused = { timer_running: false, timer_remaining: remainingAt({ timer_running: true, timer_remaining: 60, timer_started_at: iso(T0) }, T0 + 20_000), timer_started_at: iso(T0) };
  assert.equal(paused.timer_remaining, 40);
  // Resumed 5 minutes later with a fresh start time.
  const resumed = { ...paused, timer_running: true, timer_started_at: iso(T0 + 320_000) };
  assert.equal(remainingAt(resumed, T0 + 330_000), 30);
});

test('a start time in the future (clock drift) never adds time', () => {
  assert.equal(remainingAt({ timer_running: true, timer_remaining: 60, timer_started_at: iso(T0 + 5000) }, T0), 60);
});

test('clock offset: the smallest delay seen wins, broken timestamps are ignored', () => {
  const c = createClockOffset();
  assert.equal(c.get(), 0);
  c.sample(iso(T0), T0 + 30_400);     // this device runs 30 s fast, 400 ms delivery
  c.sample(iso(T0 + 1000), T0 + 31_100); // 100 ms delivery
  c.sample('nonsense', T0);
  c.sample(undefined, T0);
  assert.equal(c.get(), 30_100);
  assert.equal(c.serverNow(T0 + 30_100), T0);
});

test('chair and delegate with clocks 30 s apart show the same time', () => {
  const chair = createClockOffset();   // correct clock
  const delegate = createClockOffset(); // 30 s fast
  chair.sample(iso(T0), T0 + 80);
  delegate.sample(iso(T0), T0 + 30_080);
  const started = iso(chair.serverNow(T0 + 1000));
  const s = { timer_running: true, timer_remaining: 60, timer_started_at: started };
  assert.equal(remainingAt(s, chair.serverNow(T0 + 11_000)), 50);
  assert.equal(remainingAt(s, delegate.serverNow(T0 + 41_000)), 50);
});

test('formatting', () => {
  assert.equal(formatClock(75), '1:15');
  assert.equal(formatClock(5), '0:05');
  assert.equal(formatClock(-3), '0:00');
  assert.equal(formatDuration(90), '1 min 30 s');
  assert.equal(formatDuration(60), '1 min');
  assert.equal(formatDuration(45), '45 s');
});

test('timer tone', () => {
  assert.equal(timerTone(60, 60, false), 'idle');
  assert.equal(timerTone(50, 60, true), 'ok');
  assert.equal(timerTone(15, 60, true), 'low');
  assert.equal(timerTone(0, 60, false), 'out');
  assert.equal(timerTone(100, 300, true), 'ok');
  assert.equal(timerTone(30, 300, true), 'low');
});

test('reordering the speakers list writes only the rows that move', () => {
  const w = [{ id: 'a', position: 3 }, { id: 'b', position: 4 }, { id: 'c', position: 5 }, { id: 'd', position: 6 }];
  const r = reorderPositions(w, 'c', 0);
  assert.deepEqual(r.order.map(s => s.id), ['c', 'a', 'b', 'd']);
  assert.deepEqual(r.changes, [{ id: 'c', position: 3 }, { id: 'a', position: 4 }, { id: 'b', position: 5 }]);
  assert.deepEqual(reorderPositions(w, 'zz', 1).changes, []);
});

test('reordering spaces out duplicate positions', () => {
  const w = [{ id: 'a', position: 2 }, { id: 'b', position: 2 }, { id: 'c', position: 2 }];
  const r = reorderPositions(w, 'a', 2);
  assert.deepEqual(r.order.map(s => [s.id, s.position]), [['b', 2], ['c', 3], ['a', 4]]);
});
