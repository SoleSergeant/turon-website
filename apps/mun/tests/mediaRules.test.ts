import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/lib/mediaRules.ts';
import { PROJECTS as FOLDERS, RELAY_MAX } from '../supabase/functions/media-drive/core.ts';

const t = (over: Partial<M.MediaTask>): M.MediaTask => ({ id: 'x', title: 'T', brief: '', project: 'mun', assignee: 'a', deadline: '2026-12-26', status: 'todo', caption: '', given_by: 'H', created_at: '', approved_at: null, person: null, versions: [], ...over });

test('the page and the server agree on projects and the download limit', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(M.PROJECTS).map(([k, v]) => [k, v.name])), FOLDERS);
  assert.equal(M.DOWNLOAD_MAX, RELAY_MAX);
});
test('dates', () => {
  const now = '2026-12-24';
  assert.equal(M.today(new Date('2026-12-24T19:30:00Z')), '2026-12-25', 'Tashkent, not London');
  assert.deepEqual(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-18', '2027-01-05'].map(d => M.dueText(d, now)),
    ['Due today', 'Due tomorrow', 'Due Sat 26 December', 'Was due Fri 18 December', 'Due Tue 5 January 2027']);
  assert.equal(M.isLate(t({ deadline: '2026-12-23' }), now), true);
  assert.equal(M.isLate(t({ deadline: '2026-12-23', status: 'submitted' }), now), false);
});
test('sizes and types', () => {
  assert.deepEqual([500, 2_500_000, 224_395_264, 3e9].map(M.sizeText), ['1 KB', '2.4 MB', '214 MB', '2.8 GB']);
  assert.equal(M.fileType({ name: 'IMG_1.MOV', type: '' }), 'video/quicktime');
  assert.equal(M.fileType({ name: 'a.pdf', type: 'application/pdf' }), '');
});
test('a member sees their own tasks, a head everyone\'s with the review first', () => {
  const all = [t({ id: '1', deadline: '2026-12-30' }), t({ id: '2' }), t({ id: '3', assignee: 'b', status: 'submitted' }), t({ id: '4', status: 'changes' }), t({ id: '5', status: 'approved' }), t({ id: '6', status: 'cancelled' })];
  const ids = (level: M.MediaLevel, me: string | null) => M.openGroups(all, level, me).map(g => [g.title, ...g.tasks.map(x => x.id)]);
  assert.deepEqual(ids('member', 'a'), [['Changes needed', '4'], ['To do', '2', '1']]);
  assert.deepEqual(ids('head', 'h')[0], ['Needs your review', '3']);
});
test('archive search', () => {
  const all = [t({ id: '1', status: 'approved', title: 'Recap reel', caption: 'Five rounds #TuronDebate', project: 'debate', approved_at: '1' }), t({ id: '2', status: 'approved', title: 'Teaser', approved_at: '2' }), t({ id: '3', title: 'Recap' })];
  assert.deepEqual(M.archive(all, '', '').map(x => x.id), ['2', '1']);
  assert.deepEqual(M.archive(all, 'rounds RECAP', '').map(x => x.id), ['1']);
  assert.deepEqual(M.archive(all, '', 'mun').map(x => x.id), ['2']);
});
