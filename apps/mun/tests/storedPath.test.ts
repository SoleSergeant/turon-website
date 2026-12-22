import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasFile, storedPath } from '../src/lib/storedPath.ts';

test('a saved path and an old full address give the same file', () => {
  assert.equal(storedPath('photos/a_1.jpg'), 'photos/a_1.jpg');
  assert.equal(storedPath('https://x.supabase.co/storage/v1/object/public/applications/position_papers/a%201.pdf'), null, 'spaces are never in our names');
  assert.equal(storedPath('https://x.supabase.co/storage/v1/object/public/applications/position_papers/a_1.pdf?t=2'), 'position_papers/a_1.pdf');
});
test('other addresses are not ours', () => {
  for (const v of [null, '', 'N/A', 'javascript:alert(1)', 'https://drive.google.com/x', 'flags/uz.png', 'https://x.supabase.co/storage/v1/object/public/resources/photos/a.jpg']) assert.equal(storedPath(v), null, String(v));
});
test('hasFile: files and links, never scripts', () => {
  assert.equal(hasFile('photos/a.jpg'), true);
  assert.equal(hasFile('https://drive.google.com/x'), true);
  assert.equal(hasFile('javascript:alert(1)'), false);
  assert.equal(hasFile(null), false);
});
