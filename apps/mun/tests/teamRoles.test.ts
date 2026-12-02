// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEAM_ROLES, applyHref, findRole, preselectRole } from '../src/lib/teamRoles.ts';
import type { Question } from '../src/lib/program.ts';

// The live join form's role question (2026-12-02).
const LIVE: Question[] = [
  { id: 'role', label: 'Which role are you applying for?', type: 'choice', required: true, options: [
    'President Associate', 'Director Associate, Media', 'Director Associate, Academics', 'Director Associate, Operations',
    'Project Lead, TuronMUN', 'Project Lead, Turon Debate',
  ] },
  { id: 'why', label: 'Why this role?', type: 'long', required: true },
];

test('every role picks its own option on the live form', () => {
  for (const r of TEAM_ROLES) assert.deepEqual(preselectRole(LIVE, r.slug), { role: r.formOption }, r.slug);
});

test('slugs are unique and old anchors still find their role', () => {
  assert.equal(new Set(TEAM_ROLES.map(r => r.slug)).size, TEAM_ROLES.length);
  assert.equal(findRole('media')?.slug, 'media-associate');
  assert.equal(findRole('#turon-debate-lead')?.slug, 'debate-lead');
  assert.equal(findRole('MEDIA-ASSOCIATE')?.slug, 'media-associate');
  assert.equal(findRole('director-associates'), null);
  assert.equal(findRole(''), null);
  assert.equal(findRole(null), null);
});

test('apply links carry the slug', () => {
  assert.equal(applyHref(findRole('media-associate')), '/apply?role=media-associate');
  assert.equal(applyHref(null), '/apply');
});

test('a renamed option still matches on the role name, ignoring case, punctuation and order', () => {
  const qs: Question[] = [{ id: 'r', label: 'Role', type: 'choice', required: true, options: ['TuronMUN project lead', 'media associate'] }];
  assert.deepEqual(preselectRole(qs, 'turonmun-lead'), { r: 'TuronMUN project lead' });
  assert.deepEqual(preselectRole(qs, 'media-associate'), { r: 'media associate' });
});

test('nothing is picked when the form has no matching option, or the slug is unknown', () => {
  assert.deepEqual(preselectRole(LIVE, 'nope'), {});
  assert.deepEqual(preselectRole(LIVE, null), {});
  const old: Question[] = [{ id: 'role', label: 'Role', type: 'choice', required: true, options: ['TuronMUN team', 'Media', 'Volunteer'] }];
  assert.deepEqual(preselectRole(old, 'media-associate'), {}, '"Media" alone is a different role');
});

test('questions shown only after another answer are never pre-filled', () => {
  const qs: Question[] = [
    { id: 'kind', label: 'Kind', type: 'choice', required: true, options: ['Lead', 'Member'] },
    { id: 'which', label: 'Which', type: 'choice', required: true, options: ['President Associate'], show_if: { question: 'kind', values: ['Lead'] } },
  ];
  assert.deepEqual(preselectRole(qs, 'president-associate'), {});
});
