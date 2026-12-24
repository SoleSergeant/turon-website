import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extraAnswers, noteLine, parseNotes } from '../src/lib/applicationNotes.ts';

test('an answer of several lines comes back whole, also with colons and empty lines in it', () => {
  const notes = [noteLine('Previous MUNs', 'Tashkent MUN 2024\n\nWIUT MUN 2025: Best Delegate\nSamarkand MUN'), noteLine('Phone', ''), noteLine('Country/City', 'Uzbekistan, Fergana')].join('\n');
  assert.deepEqual(parseNotes(notes), [
    { label: 'Previous MUNs', value: 'Tashkent MUN 2024\nWIUT MUN 2025: Best Delegate\nSamarkand MUN' },
    { label: 'Phone', value: '' },
    { label: 'Country/City', value: 'Uzbekistan, Fergana' },
  ]);
});
test('older notes: a line without a label belongs to the answer above', () => {
  assert.deepEqual(parseNotes('Previous MUNs: One\nTwo\nGender: Female'), [{ label: 'Previous MUNs', value: 'One\nTwo' }, { label: 'Gender', value: 'Female' }]);
  assert.deepEqual(parseNotes(null), []);
});
test('a question with a colon in it keeps its answer', () => {
  assert.deepEqual(parseNotes(noteLine('Language: Uzbek or Russian?', 'Uzbek')), [{ label: 'Language - Uzbek or Russian?', value: 'Uzbek' }]);
});
test("answers to an admin's questions are kept, hidden and unanswered ones are not", () => {
  const q = (name: string, more = {}) => ({ name, label: name, visible: true, ...more });
  assert.deepEqual(extraAnswers([q('b', { order: 2 }), q('a', { order: 1 }), q('hidden', { visible: false }), q('fullName'), q('empty')],
    { a: 'x', b: 'y', hidden: 'z', fullName: 'N', empty: ' ' }, ['fullName']), ['a: x', 'b: y']);
});
