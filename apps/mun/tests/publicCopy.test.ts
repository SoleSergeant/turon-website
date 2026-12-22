import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortUpdates, updateDate } from '../src/lib/updates.ts';
import { debateInfo } from '../src/lib/debateInfo.ts';
import { fieldProblem } from '../src/lib/requiredFields.ts';

const u = (date: string, title: string) => ({ date, title, text: '', url: '' });

test('updates: newest first, undated last, untitled dropped', () => {
  assert.deepEqual(sortUpdates([u('2027-01-02', 'a'), u('soon', 'c'), u('2027-02-01', 'b'), u('2027-03-01', ' ')]).map(x => x.title), ['b', 'a', 'c']);
  assert.equal(updateDate('2027-01-15'), '15 January 2027');
  assert.equal(updateDate('January'), 'January');
});

test('the debate date becomes "Last round" only after that day ends in Tashkent', () => {
  const info = [{ label: 'Date', value: '20 December 2026' }, { label: 'Venue', value: 'Fergana' }];
  assert.equal(debateInfo(info, Date.parse('2026-12-20T18:58:00Z'))[0].label, 'Date');
  assert.equal(debateInfo(info, Date.parse('2026-12-20T19:01:00Z'))[0].label, 'Last round');
  assert.equal(debateInfo([{ label: 'Date', value: 'To be announced' }])[0].label, 'Date');
  assert.equal(debateInfo(info, Date.parse('2027-01-01'))[1].label, 'Venue');
});

test('required fields: empty, bad email and too short are named', () => {
  const f = { name: 'x', label: 'Answer', required: true };
  assert.ok(fieldProblem({ ...f, type: 'text' }, ' '));
  assert.ok(fieldProblem({ ...f, type: 'email' }, 'a@b'));
  assert.ok(fieldProblem({ ...f, type: 'textarea', minLength: 30 }, 'short'));
  assert.equal(fieldProblem({ ...f, type: 'email' }, 'a@b.uz'), null);
});
