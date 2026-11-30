// Committee session timer maths, shared by the chair's MUN Command and the delegates' Live
// Session. Pure functions so they can be tested without a browser.
//
// The database row holds the timer as a snapshot: `timer_remaining` seconds left at
// `timer_started_at`, and whether it is running. Every screen works out the time left from
// that snapshot, so a screen that opens mid-speech shows the right time at once.
//
// Clocks: `timer_started_at` is written by the chair's device and read by every delegate's
// device. Their clocks can disagree. Each screen measures its offset from the database clock
// using the commit time Realtime attaches to every change it delivers, and both writes and
// reads use that corrected "server now".

export interface TimerSnapshot {
  timer_running: boolean;
  timer_remaining: number;
  timer_started_at: string | null;
}

/** Seconds left at `serverNowMs` (milliseconds on the database clock). Never negative. */
export function remainingAt(s: TimerSnapshot, serverNowMs: number): number {
  const base = Math.max(0, Math.floor(s.timer_remaining || 0));
  if (!s.timer_running || !s.timer_started_at) return base;
  const started = Date.parse(s.timer_started_at);
  if (Number.isNaN(started)) return base;
  // A start time slightly in the future (clock drift) must not add time.
  const elapsed = Math.max(0, Math.floor((serverNowMs - started) / 1000));
  return Math.max(0, base - elapsed);
}

/**
 * Estimates how far this device's clock is ahead of the database clock, from pairs of
 * (commit time, local receive time). Delivery always takes some time, so the smallest
 * difference seen is the best estimate. Starts at 0 (trust the device clock).
 */
export function createClockOffset() {
  let offset: number | null = null;
  return {
    sample(commitTimestamp: unknown, localMs: number) {
      if (typeof commitTimestamp !== 'string') return;
      const commit = Date.parse(commitTimestamp);
      if (Number.isNaN(commit)) return;
      const d = localMs - commit;
      // Ignore absurd values (a broken timestamp), keep the smallest plausible one.
      if (Math.abs(d) > 24 * 3600_000) return;
      offset = offset === null ? d : Math.min(offset, d);
    },
    /** Milliseconds this device is ahead of the database. */
    get(): number { return offset ?? 0; },
    serverNow(localMs: number = Date.now()): number { return localMs - (offset ?? 0); },
  };
}

/** 75 → "1:15", 5 → "0:05", 3725 → "62:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 90 → "1 min 30 s", 60 → "1 min", 45 → "45 s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (!m) return `${r} s`;
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** Share of the time left, 0–1, for a progress bar. */
export function timerShare(remaining: number, duration: number): number {
  if (!duration || duration <= 0) return 0;
  return Math.min(1, Math.max(0, remaining / duration));
}

/** How urgent the time left is: 'ok', 'low' (≤30 s, or ≤25% of a short timer), 'out'. */
export function timerTone(remaining: number, duration: number, running: boolean): 'idle' | 'ok' | 'low' | 'out' {
  if (duration > 0 && remaining === 0) return 'out';
  if (!running && remaining === duration) return 'idle';
  const lowAt = Math.min(30, Math.max(10, Math.round(duration * 0.25)));
  return remaining <= lowAt ? 'low' : 'ok';
}

/** New queue positions after moving `id` to `toIndex` among the waiting speakers. Only rows
 *  whose position changes are returned, so a move writes as few rows as possible. */
export function reorderPositions<T extends { id: string; position: number }>(
  waiting: T[], id: string, toIndex: number,
): { order: T[]; changes: { id: string; position: number }[] } {
  const from = waiting.findIndex(s => s.id === id);
  if (from === -1) return { order: waiting, changes: [] };
  const to = Math.max(0, Math.min(waiting.length - 1, toIndex));
  const order = [...waiting];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  // Keep the block's original slots (sorted), so done speakers' positions are untouched.
  const slots = waiting.map(s => s.position).sort((a, b) => a - b);
  const changes: { id: string; position: number }[] = [];
  const next = order.map((s, i) => {
    let pos = slots[i];
    // Equal positions (old rows) would make the order ambiguous: space them out.
    if (i > 0 && pos <= slots[i - 1]) { pos = slots[i - 1] + 1; slots[i] = pos; }
    if (pos !== s.position) changes.push({ id: s.id, position: pos });
    return { ...s, position: pos };
  });
  return { order: next, changes };
}
