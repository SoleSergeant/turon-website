// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applicationsCsvRows, choiceQuestionsBefore, cleanQuestions, followRenamedOptions, fromTashkentInput, matchAnswers, missingAnswers, normaliseCode,
  questionProblem, roundState, toTashkentInput, visibleAnswers, visibleQuestions,
} from '../src/lib/programRules.ts';
import type { Question } from '../src/lib/program.ts';

const H = 3600_000;

test('roundState: open only between both dates', () => {
  const now = Date.parse('2027-02-10T12:00:00Z');
  const at = (h: number) => new Date(now + h * H).toISOString();
  assert.equal(roundState(null, now), 'none');
  assert.equal(roundState({ opens_at: null, closes_at: at(5) }, now), 'unscheduled');
  assert.equal(roundState({ opens_at: at(1), closes_at: at(5) }, now), 'upcoming');
  assert.equal(roundState({ opens_at: at(-1), closes_at: at(5) }, now), 'open');
  assert.equal(roundState({ opens_at: at(-5), closes_at: at(-1) }, now), 'closed');
});

test('join codes are tidied', () => {
  assert.equal(normaliseCode(' abc-234 '), 'ABC234');
  assert.equal(normaliseCode('abcdefgh'), 'ABCDEF');
});

test('questions: problems, cleaning, required answers', () => {
  assert.equal(questionProblem([{ id: 'a', label: ' ', type: 'short', required: true }]), 'Question 1 needs a question.');
  assert.match(questionProblem([{ id: 'a', label: 'Pick', type: 'choice', options: ['One', ' '], required: true }])!, /two choices/);
  assert.equal(questionProblem([{ id: 'a', label: 'Why?', type: 'long', required: true }]), null);
  assert.deepEqual(cleanQuestions([{ id: 'a', label: ' Why? ', help: ' ', type: 'long', options: ['x'], required: true }]),
    [{ id: 'a', label: 'Why?', type: 'long', required: true }]);
  const qs = [{ id: 'a', label: 'A', type: 'short' as const, required: true }, { id: 'b', label: 'B', type: 'short' as const, required: false }];
  assert.deepEqual(missingAnswers(qs, { a: '  ', b: '' }), ['A']);
  assert.deepEqual(missingAnswers(qs, { a: 'yes' }), []);
});

test('answers are matched to questions, old answers kept', () => {
  const qs = [{ id: 'a', label: 'A', type: 'short' as const, required: true }];
  assert.deepEqual(matchAnswers(qs, { a: '1', gone: '2' }), [{ label: 'A', value: '1' }, { label: 'gone', value: '2' }]);
});

test('datetime-local round trip', () => {
  const iso = '2027-02-10T07:30:00.000Z';
  assert.equal(fromTashkentInput(toTashkentInput(iso)), iso);
  assert.equal(fromTashkentInput(''), null);
  assert.equal(toTashkentInput(null), '');
  // Tashkent time (UTC+5), whatever the computer is set to.
  assert.equal(toTashkentInput('2027-01-15T18:59:00.000Z'), '2027-01-15T23:59');
  assert.equal(fromTashkentInput('2027-01-16T00:30'), '2027-01-15T19:30:00.000Z');
});

test('CSV: one row per person, team columns only for teams', () => {
  const app = {
    id: '1', round_id: 'r', project: 'vibe' as const, captain_id: 'u', team_name: 'Rockets', join_code: 'ABC234',
    answers: { a: 'Yes' }, status: 'accepted' as const, created_at: '2027-02-10T07:30:00Z', admin_notes: 'good',
    program_members: [
      { id: 'm1', is_captain: true, full_name: 'Ali', email: 'ali@example.com' },
      { id: 'm2', is_captain: false, full_name: 'Vali', email: 'vali@example.com' },
    ],
  };
  const rows = applicationsCsvRows([app], [{ id: 'a', label: 'Laptop?', type: 'short', required: true }], true);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].slice(0, 3), ['Team', 'Captain', 'Name']);
  assert.deepEqual(rows[1].slice(0, 4), ['Rockets', 'yes', 'Ali', 'ali@example.com']);
  assert.equal(rows[2][2], 'Vali');
  assert.equal(rows[0].at(-2), 'Laptop?');
  assert.equal(rows[1].at(-1), 'good');
  assert.equal(applicationsCsvRows([app], [], false)[0][0], 'Name');
});

// Role questions (085): asked only after an answer to an earlier one-choice question.
const role: Question = { id: 'role', label: 'Role', type: 'choice', options: ['Media', 'Academics', 'Volunteer'], required: true };
const why: Question = { id: 'why', label: 'Why?', type: 'long', required: true };
const folio: Question = { id: 'folio', label: 'Portfolio', type: 'short', required: true, show_if: { question: 'role', values: ['Media'] } };
const kind: Question = { id: 'kind', label: 'Photo or video?', type: 'choice', options: ['Photo', 'Video'], required: false, show_if: { question: 'role', values: ['Media'] } };
const camera: Question = { id: 'camera', label: 'Own camera?', type: 'short', required: true, show_if: { question: 'kind', values: ['Video'] } };
const days: Question = { id: 'days', label: 'Days', type: 'short', required: true, show_if: { question: 'role', values: ['Volunteer', 'Academics'] } };
const form = [role, why, folio, kind, camera, days];

test('visibleQuestions: everyone, then only the picked role, chains follow their parent', () => {
  const ids = (a: Record<string, string>) => visibleQuestions(form, a).map(q => q.id);
  assert.deepEqual(ids({}), ['role', 'why']);
  assert.deepEqual(ids({ role: 'Media' }), ['role', 'why', 'folio', 'kind']);
  assert.deepEqual(ids({ role: 'Media', kind: 'Video' }), ['role', 'why', 'folio', 'kind', 'camera']);
  // camera depends on kind, which is hidden for Volunteer: hidden too, even with a stale answer
  assert.deepEqual(ids({ role: 'Volunteer', kind: 'Video' }), ['role', 'why', 'days']);
  assert.deepEqual(ids({ role: ' Academics ' }), ['role', 'why', 'days']);
});

test('missingAnswers / visibleAnswers ignore questions the applicant is not asked', () => {
  assert.deepEqual(missingAnswers(form, { role: 'Volunteer', why: 'x' }), ['Days']);
  assert.deepEqual(missingAnswers(form, { role: 'Media', why: 'x' }), ['Portfolio']);
  assert.deepEqual(
    visibleAnswers(form, { role: 'Volunteer', why: 'x', folio: 'old', days: 'Sat' }),
    { role: 'Volunteer', why: 'x', days: 'Sat' },
  );
});

test('questionProblem: show_if must point at a one-choice question above with real options', () => {
  assert.equal(questionProblem(form), null);
  assert.match(questionProblem([folio, role]) ?? '', /isn't above it/);
  assert.match(questionProblem([why, { ...folio, show_if: { question: 'why', values: ['x'] } }]) ?? '', /isn't above it/);
  assert.match(questionProblem([role, { ...folio, show_if: { question: 'role', values: [] } }]) ?? '', /pick at least one/);
  assert.match(questionProblem([role, { ...folio, show_if: { question: 'role', values: ['Design'] } }]) ?? '', /"Design", which isn't a choice in question 1/);
  assert.match(questionProblem(Array.from({ length: 61 }, (_, i) => ({ ...why, id: `q${i}` }))) ?? '', /At most 60/);
});

test('cleanQuestions keeps show_if (trimmed, no duplicates); Everyone has none', () => {
  const [, a, b] = cleanQuestions([role, { ...folio, show_if: { question: 'role', values: [' Media', 'Media', ''] } }, why]);
  assert.deepEqual(a.show_if, { question: 'role', values: ['Media'] });
  assert.equal('show_if' in b, false);
});

test('followRenamedOptions: renaming an option keeps it ticked; adding or removing lines does not guess', () => {
  const renamed = followRenamedOptions(form, 'role', ['Media', 'Academics', 'Volunteer'], ['Media team', 'Academics', 'Volunteer']);
  assert.deepEqual(renamed.find(q => q.id === 'folio')!.show_if!.values, ['Media team']);
  assert.deepEqual(renamed.find(q => q.id === 'days')!.show_if!.values, ['Volunteer', 'Academics']);
  assert.equal(followRenamedOptions(form, 'role', ['Media', 'Academics', 'Volunteer'], ['Media', 'Academics']), form);
});

test('choiceQuestionsBefore lists one-choice questions above a position', () => {
  assert.deepEqual(choiceQuestionsBefore(form, 0), []);
  assert.deepEqual(choiceQuestionsBefore(form, 4).map(q => q.id), ['role', 'kind']);
});

test('matchAnswers leaves out other roles\' questions but keeps any saved answer', () => {
  const labels = (a: Record<string, string>) => matchAnswers(form, a).map(x => x.label);
  assert.deepEqual(labels({ role: 'Volunteer', why: 'x', days: 'Sat' }), ['Role', 'Why?', 'Days']);
  assert.deepEqual(labels({ role: 'Volunteer', folio: 'kept' }), ['Role', 'Why?', 'Portfolio', 'Days']);
  // a subset (the role shown elsewhere) still decides visibility from the full list
  assert.deepEqual(matchAnswers([why, folio], { role: 'Media', why: 'x' }, form).map(x => x.label), ['Why?', 'Portfolio']);
});
