import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neededPreferences } from '../src/lib/committeePrefs.ts';

test('asks for up to three preferences, never more than there are committees', () => {
  assert.equal(neededPreferences(0), 0);
  assert.equal(neededPreferences(1), 1);
  assert.equal(neededPreferences(2), 2);
  assert.equal(neededPreferences(9), 3);
});
