// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applicationsCsvRows, cleanQuestions, fromLocalInput, matchAnswers, missingAnswers, normaliseCode, questionProblem, roundState, toLocalInput,
} from '../src/lib/programRules.ts';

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
  assert.equal(fromLocalInput(toLocalInput(iso)), iso);
  assert.equal(fromLocalInput(''), null);
  assert.equal(toLocalInput(null), '');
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
