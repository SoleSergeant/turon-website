import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neededPreferences, prefRequired, preferencesProblem } from '../src/lib/committeePrefs.ts';

test('asks for up to three preferences, never more than there are committees', () => {
  assert.equal(neededPreferences(0), 0);
  assert.equal(neededPreferences(2), 2);
  assert.equal(neededPreferences(9), 3);
  assert.equal(prefRequired('committee_preference3', 2), false);
  assert.equal(prefRequired('committee_preference2', 2), true);
  assert.equal(prefRequired('full_name', 9), false);
});

test('preferencesProblem', () => {
  assert.match(preferencesProblem({}, 0)!, /not been announced/);
  assert.equal(preferencesProblem({ committee_preference1: 'UNSC', committee_preference2: 'WHO' }, 2), null);
  assert.match(preferencesProblem({ committee_preference1: 'UNSC' }, 2)!, /2 different/);
  assert.match(preferencesProblem({ committee_preference1: 'UNSC', committee_preference2: 'Not Selected' }, 5)!, /3 different/);
  assert.equal(preferencesProblem({ committee_preference1: 'A' }, 1), null);
});
