import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMAILS, emailDef, emailTextProblem, fillWords, LIMITS } from '../src/lib/emailTexts.ts';

test('every built-in text can be saved as it is, and leaves no {word} unfilled', () => {
  assert.equal(new Set(EMAILS.map(e => e.id)).size, EMAILS.length);
  for (const e of EMAILS) {
    assert.equal(emailTextProblem(e, e), null, e.id);
    assert.match(e.id, /^[a-z_]{1,40}$/);
    const v = Object.fromEntries(e.words.map(w => [w.word, w.sample]));
    assert.doesNotMatch(fillWords(e.subject + e.body, v), /[{}]/, e.id);
  }
});

test('values go in once, and an empty one leaves no gap', () => {
  assert.equal(fillWords('Dear {name}, fee {amount}.', { name: '{amount}', amount: '' }), 'Dear {amount}, fee.');
  assert.equal(fillWords('{name}: {amount} $& {other}', { name: '$1', amount: '(5 UZS)' }), '$1: (5 UZS) $& {other}');
});

test('mistakes are named before saving', () => {
  const reply = emailDef('mun_reply');
  assert.match(emailTextProblem(reply, { ...reply, body: 'Dear {name}' })!, /Keep \{message\}/);
  assert.match(emailTextProblem(reply, { ...reply, body: '{message} {nmae}' })!, /\{nmae\} doesn't work/);
  assert.match(emailTextProblem(reply, { ...reply, subject: ' ' })!, /subject/);
  assert.match(emailTextProblem(reply, { ...reply, body: '{message}' + 'x'.repeat(LIMITS.body) })!, /too long/);
});

test('the database has the same limits', () => {
  const sql = readFileSync(new URL('../supabase/migrations/089_email_texts.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes(`BETWEEN 1 AND ${LIMITS.subject}`) && sql.includes(`BETWEEN 1 AND ${LIMITS.body}`) && sql.includes(`length(button) <= ${LIMITS.button}`));
});

test('an accepted student is told to confirm the place and to ask a parent', () => {
  const e = emailDef('research_accepted');
  assert.match(e.body, /confirm that you will take part/);
  assert.match(e.body, /permission from your parent or guardian/);
  assert.doesNotMatch(emailDef('team_accepted').body, /at Turon team/);
});
