import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twoStepScreen } from '../src/lib/twoStep.ts';

const owner = [{ project: 'all', role: 'owner' }] as never;
const desk = [{ project: 'mun', role: 'desk' }] as never;
test('a set-up phone is always asked for, "later" or not', () => {
  assert.equal(twoStepScreen({ hasFactor: true, passed: false, memberships: desk, later: true }), 'code');
  assert.equal(twoStepScreen({ hasFactor: true, passed: true, memberships: owner, later: false }), 'pass');
});
test('owners and leads are offered the set-up, others are not', () => {
  assert.equal(twoStepScreen({ hasFactor: false, passed: false, memberships: owner, later: false }), 'setup');
  assert.equal(twoStepScreen({ hasFactor: false, passed: false, memberships: owner, later: true }), 'pass');
  assert.equal(twoStepScreen({ hasFactor: false, passed: false, memberships: desk, later: false }), 'pass');
});
