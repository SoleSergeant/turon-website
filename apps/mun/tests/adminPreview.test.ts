// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveMemberships, isDataWrite, isValidPreview, isWrite } from '../src/lib/adminPreview.ts';

const API = 'https://acq.supabase.co';

test('reads pass, writes are stopped', () => {
  assert.ok(!isWrite('GET', `${API}/rest/v1/applications?select=*`));
  assert.ok(!isWrite('HEAD', `${API}/rest/v1/applications?select=id`));
  for (const m of ['POST', 'PATCH', 'PUT', 'DELETE']) assert.ok(isWrite(m, `${API}/rest/v1/applications`), m);
  assert.ok(isWrite('post', `${API}/rest/v1/applications`), 'method case');
});

test('functions: read list passes, everything else is a write', () => {
  assert.ok(!isWrite('POST', `${API}/rest/v1/rpc/my_memberships`));
  assert.ok(!isWrite('POST', `${API}/rest/v1/rpc/debate_public_results`));
  assert.ok(isWrite('POST', `${API}/rest/v1/rpc/decide_program_application`));
  assert.ok(isWrite('POST', `${API}/rest/v1/rpc/start_new_debate_edition`));
  assert.ok(isWrite('POST', `${API}/rest/v1/rpc/assign_seat`));
});

test('Edge Functions, uploads and account changes are writes; sign-in is not', () => {
  assert.ok(isWrite('POST', `${API}/functions/v1/send-email`));
  assert.ok(isWrite('POST', `${API}/storage/v1/object/photos/a.jpg`));
  assert.ok(isWrite('PUT', `${API}/auth/v1/user`));
  assert.ok(!isWrite('POST', `${API}/auth/v1/token?grant_type=refresh_token`));
  assert.ok(!isWrite('POST', `${API}/auth/v1/logout`));
});

test('only table and function writes refresh the counts', () => {
  assert.ok(isDataWrite('PATCH', `${API}/rest/v1/applications?id=eq.1`));
  assert.ok(!isDataWrite('POST', `${API}/functions/v1/send-email`));
  assert.ok(!isDataWrite('GET', `${API}/rest/v1/applications`));
});

test('preview levels must exist in the project', () => {
  assert.ok(isValidPreview({ project: 'debate', role: 'judge' }));
  assert.ok(isValidPreview({ project: 'mun', role: 'desk' }));
  assert.ok(!isValidPreview({ project: 'research', role: 'desk' }));
  assert.ok(!isValidPreview({ project: 'team', role: 'director' }), 'no page in this panel to preview');
  assert.ok(!isValidPreview({ project: 'all', role: 'owner' }));
  assert.ok(!isValidPreview({ project: 'mun', role: 'owner' }));
  assert.ok(!isValidPreview(null));
});

test('only a real owner can preview', () => {
  const owner = [{ project: 'all' as const, role: 'owner' as const }];
  const lead = [{ project: 'mun' as const, role: 'lead' as const }];
  const p = { project: 'debate' as const, role: 'judge' as const };
  assert.deepEqual(effectiveMemberships(owner, p), [{ project: 'debate', role: 'judge' }]);
  assert.equal(effectiveMemberships(owner, null), owner);
  assert.equal(effectiveMemberships(lead, p), lead);
});
