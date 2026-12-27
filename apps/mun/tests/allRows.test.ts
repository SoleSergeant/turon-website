import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allRows, PAGE } from '../src/lib/allRows.ts';

const table = (n: number) => {
  const rows = Array.from({ length: n }, (_, i) => i);
  const asked: [number, number][] = [];
  return { asked, page: async (from: number, to: number) => { asked.push([from, to]); return { data: rows.slice(from, to + 1), error: null }; } };
};

test('allRows: every row, in order, with no request more than needed', async () => {
  for (const [n, requests] of [[0, 1], [3, 1], [PAGE, 2], [PAGE + 1, 2], [2 * PAGE + 5, 3]]) {
    const t = table(n);
    const { data } = await allRows(t.page);
    assert.deepEqual(data, Array.from({ length: n }, (_, i) => i));
    assert.equal(t.asked.length, requests, `${n} rows`);
  }
});

test('allRows: a page that fails is a failure, never a shorter list', async () => {
  const t = table(PAGE + 5);
  const r = await allRows(async (from, to) => (from ? { data: null, error: 'no' } : t.page(from, to)));
  assert.deepEqual(r, { data: null, error: 'no' });
});
