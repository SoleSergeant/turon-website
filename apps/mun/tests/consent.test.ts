import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, consentQuestion, consentMissing, consentNote } from '../src/lib/consent.ts';
import { fieldProblems } from '../src/lib/requiredFields.ts';

const today = new Date(2026, 11, 22);
test('age counts full years, up to the birthday itself', () => {
  assert.equal(ageOn('2010-12-22', today), 16);
  assert.equal(ageOn('2010-12-23', today), 15);
  assert.equal(ageOn('', today), null);
  assert.equal(ageOn('2030-01-01', today), null);
});
test('under 16 needs a guardian, 16 and over is not asked, unknown age is asked', () => {
  assert.equal(consentQuestion('2012-01-01', today), 'guardian');
  assert.equal(consentQuestion('2009-05-05', today), 'none');
  assert.equal(consentQuestion(undefined, today), 'either');
  assert.equal(consentMissing(false, '2012-01-01', today), true);
  assert.equal(consentMissing(false, '2009-05-05', today), false);
  assert.match(consentNote(true, '2012-01-01', today), /confirmed by the applicant/);
  assert.match(consentNote(false, '2009-05-05', today), /not needed/);
});
test('missing answers are listed in order, with a message for each', () => {
  const fields = [{ name: 'a', label: 'A' }, { name: 'b', label: 'B', type: 'select' }, { name: 'c', label: 'C', type: 'email' }];
  assert.deepEqual(Object.entries(fieldProblems(fields, { a: ' ', c: 'nope' })), [
    ['a', 'Please fill this in.'], ['b', 'Please choose an option.'], ['c', 'Please check this email address.'],
  ]);
  assert.deepEqual(fieldProblems(fields, { a: 'x', b: 'y', c: 'z@z.uz' }), {});
});
