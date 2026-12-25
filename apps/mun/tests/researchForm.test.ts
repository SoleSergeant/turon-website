import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DRAFT, firstProblem, stepProblems, stepsOf, thingsToDo, wordCount, type ResearchDraft } from '../src/lib/researchForm.ts';
import type { Question } from '../src/lib/program.ts';

const words = (n: number) => Array(n).fill('why').join(' ');
const Q: Question[] = [
  { id: 'wonder', label: 'Wonder', type: 'long', required: true },
  { id: 'net', label: 'Internet', type: 'choice', options: ['Yes', 'No'], required: true },
  { id: 'note', label: 'Anything else', type: 'long', required: false },
];
const full: ResearchDraft = { name: 'Sabina', grade: '9', school: 'School 5', region: 'Fergana', answers: { wonder: words(20), net: 'Yes' } };

test('steps: written questions together, then choices; an empty step is left out', () => {
  assert.deepEqual(stepsOf(Q, {}), ['about', 'write', 'choose', 'check']);
  assert.deepEqual(stepsOf(Q.filter(q => q.type !== 'choice'), {}), ['about', 'write', 'check']);
  assert.deepEqual(stepsOf([], {}), ['about', 'check']);
});
test('the School takes grades 8 to 11 only', () => {
  for (const g of ['8', '9', '10', '11']) assert.deepEqual(stepProblems('about', { ...full, grade: g }, Q), {});
  for (const g of ['', '7 or below', 'Finished school']) assert.ok(stepProblems('about', { ...full, grade: g }, Q).grade);
});
test('required paragraphs need 20 words; optional ones can be short or empty', () => {
  assert.ok(stepProblems('write', { ...full, answers: { wonder: words(19) } }, Q).wonder);
  assert.deepEqual(stepProblems('write', { ...full, answers: { wonder: words(20), note: 'ok' } }, Q), {});
  assert.equal(wordCount('  one\n two  '), 2);
  assert.equal(wordCount(undefined), 0);
});
test('sending goes back to the first unfinished step', () => {
  assert.equal(firstProblem(EMPTY_DRAFT, Q), 'about');
  assert.equal(firstProblem({ ...full, answers: { wonder: words(20) } }, Q), 'choose');
  assert.equal(firstProblem(full, Q), null);
});
test('an accepted student: adults skip the parent, the group waits for its link', () => {
  const p = { committed_at: null, adult_at: null, group_opened_at: null, parent_code: 'x', parent_agreed_at: null, parent_withdrawn_at: null, group_url: null, confirm_by: null };
  assert.deepEqual(thingsToDo(p), ['commit', 'parent']);
  assert.deepEqual(thingsToDo({ ...p, committed_at: 'x', adult_at: 'x', group_url: 'https://t.me/x' }), ['group']);
  assert.deepEqual(thingsToDo({ ...p, committed_at: 'x', parent_agreed_at: 'x' }), []);
});
