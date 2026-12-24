import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECE, UploadExpired, UploadStopped, uploadFile, type Answer, type Send } from '../src/lib/mediaUpload.ts';

const MB = 1024 * 1024;
const blob = new Blob([new Uint8Array(20 * MB).map((_, i) => i % 251)]);

/** Google's side of a resumable upload. `trouble(n)` may break the n-th direct request. */
function google(trouble: (n: number) => 'lost-before' | 'lost-half' | 'lost-answer' | 'busy' | 'refused' | undefined = () => undefined, hideRange = false) {
  const g = { got: 0, direct: 0, relayed: 0, sum: 0, expired: false, body: [] as Uint8Array[] };
  const take = async (range: string, piece: Blob | null): Promise<Answer> => {
    if (g.expired) return { status: 404 };
    const total = Number(range.split('/')[1]);
    if (piece) {
      const from = Number(/^bytes (\d+)-/.exec(range)![1]);
      if (from !== g.got) return { status: 400 };
      g.got += piece.size;
      g.body.push(new Uint8Array(await piece.arrayBuffer()));
    }
    return g.got === total ? { status: 200 } : { status: 308, range: g.got ? `bytes=0-${g.got - 1}` : null };
  };
  const direct: Send = async (range, piece, onBytes) => {
    const t = trouble(++g.direct);
    if (t === 'refused' || t === 'lost-before') throw new TypeError('network');
    if (t === 'busy') return { status: 503 };
    onBytes(piece!.size / 2);
    if (t === 'lost-half') { await take(`bytes ${g.got}-${g.got + MB - 1}/${blob.size}`, piece!.slice(0, MB)); throw new TypeError('network'); }
    const a = await take(range, piece);
    if (t === 'lost-answer') throw new TypeError('network');
    return hideRange ? { status: a.status } : a;
  };
  const relay: Send = async (range, piece) => { if (piece) g.relayed++; return take(range, piece); };
  return { g, direct, relay };
}
const run = (x: ReturnType<typeof google>, over = {}) => uploadFile({ blob, direct: x.direct, relay: x.relay, wait: async () => {}, ...over });
const whole = async (x: ReturnType<typeof google>) => assert.deepEqual(new Uint8Array(await new Blob(x.g.body as BlobPart[]).arrayBuffer()), new Uint8Array(await blob.arrayBuffer()));

test('pieces are a multiple of 256 KB', () => assert.equal(PIECE % (256 * 1024), 0));

test('a whole file in pieces, progress only forward to 100%', async () => {
  const x = google(); const seen: number[] = [];
  await run(x, { onProgress: (p: number) => seen.push(p) });
  await whole(x);
  assert.equal(x.g.direct, 3);
  assert.equal(seen.at(-1), 1);
  assert.ok(seen.slice(0, -1).every(p => p < 1));
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
});

test('cut off in the middle of a piece: goes on from the last byte Google has', async () => {
  const x = google(n => (n === 2 ? 'lost-half' : undefined));
  await run(x); await whole(x);
  assert.equal(x.g.relayed, 0, 'a break is no reason to send it through us');
});

test('the answer to the last piece gets lost: not sent twice', async () => {
  const x = google(n => (n === 3 ? 'lost-answer' : undefined));
  await run(x); await whole(x);
  assert.equal(x.g.direct, 3);
});

test('a browser that hides the Range header', async () => { const x = google(n => (n === 2 ? 'lost-half' : undefined), true); await run(x); await whole(x); });
test('a busy Google is asked again', async () => { const x = google(n => (n < 4 ? 'busy' : undefined)); await run(x); await whole(x); assert.equal(x.g.relayed, 0); });

test('Google refuses this browser: everything goes through us', async () => {
  const x = google(() => 'refused');
  await run(x); await whole(x);
  assert.deepEqual([x.g.direct, x.g.relayed], [2, 3]);
});

test('an earlier try goes on where it stopped', async () => {
  const x = google();
  x.g.got = 4 * MB; x.g.body.push(new Uint8Array(await blob.slice(0, 4 * MB).arrayBuffer()));
  await run(x, { resumed: true }); await whole(x);
  assert.equal(x.g.direct, 2);
});

test('an expired address, no internet at all, and cancelling', async () => {
  const x = google(); x.g.expired = true;
  await assert.rejects(run(x), UploadExpired);
  const off: Send = async () => { throw new TypeError('network'); };
  let waits = 0;
  await assert.rejects(uploadFile({ blob, direct: off, relay: off, wait: async () => { waits++; } }), UploadStopped);
  assert.ok(waits >= 5);
  const c = new AbortController();
  const y = google(n => { if (n === 2) c.abort(); return undefined; });
  await assert.rejects(run(y, { signal: c.signal }), { name: 'AbortError' });
});
