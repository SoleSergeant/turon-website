import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PARTS, PARTS_BY_WEEK, WEEKS, canWrite, came, dueText, leadOf, missed, nameList, nextSession, partInfo, partOf, partState, scheduleProblem, sessionTime, sourceCount, taskNow, teamTitle, toRead,
  type PaperPart, type PaperTeam, type PartId, type SchoolSession,
} from '../src/lib/researchSchool.ts';

const part = (id: PartId, p: Partial<PaperPart> = {}): PaperPart => ({ part: id, lead_id: null, body: '', images: [], status: 'draft', version: 0, updated_at: '', comments: [], ...p });
const team = (...parts: PaperPart[]): PaperTeam => ({ id: 't', no: 2, members: [{ id: 'me', name: 'Aziza Karimova', is_me: true }, { id: 'you', name: 'Bobur Aliyev', is_me: false }], parts });
const at = (week: number, starts_at: string | null, p: Partial<SchoolSession> = {}): SchoolSession => ({ week, starts_at, place: null, join_url: null, recording_url: null, slides_url: null, ...p });
const now = (t: PaperTeam | null, week: number) => taskNow({ team: t, week, is_current: true });

test('eight weeks, and the database knows the same parts', () => {
  assert.equal(WEEKS.length, 8);
  const sql = readFileSync(new URL('../supabase/migrations/096_research_school_weeks.sql', import.meta.url), 'utf8');
  const lists = [...sql.matchAll(/IN \(('question'[^)]*)\)/g)].map(m => m[1].replace(/'/g, '').split(','));
  assert.equal(lists.length, 2);
  for (const l of lists) assert.deepEqual(l, PARTS.map(p => p.id));
  assert.deepEqual(sql.match(/IN \(('introduction'[^)]*)\)/)![1].replace(/'/g, '').split(','), PARTS.filter(p => p.led).map(p => p.id));
  assert.deepEqual(PARTS_BY_WEEK.slice(0, 4).map(p => p.id), ['question', 'introduction', 'methods', 'results']);
});

test('only the lead writes a part; without one, or after they left, anybody in the team', () => {
  const t = team(part('methods', { lead_id: 'me' }), part('results', { lead_id: 'you' }), part('discussion', { lead_id: 'gone' }));
  assert.deepEqual((['methods', 'results', 'discussion', 'question'] as PartId[]).map(p => canWrite(t, p)), [true, false, true, true]);
  assert.equal(leadOf(t, 'discussion'), null);
  assert.equal(partOf(t, 'question').version, 0);
});

test('the one thing to do now', () => {
  const done = (id: PartId) => part(id, { body: 'x', status: 'done' });
  assert.equal(now(null, 1).kind, 'no-team');
  assert.equal(now(team(), 9).kind, 'finished');
  assert.equal(taskNow({ team: team(), week: 3, is_current: false }).kind, 'finished');
  assert.deepEqual(now(team(), 1), { kind: 'write', part: partInfo('question'), late: false });
  const t = team(done('question'), part('introduction', { lead_id: 'you' }), part('methods', { lead_id: 'me' }));
  assert.deepEqual(now(t, 3), { kind: 'write', part: partInfo('methods'), late: false }, 'not the teammate’s introduction');
  assert.deepEqual(now(team(part('methods', { lead_id: 'me' })), 4), { kind: 'write', part: partInfo('methods'), late: true }, 'my own part before a shared older one');
  assert.equal(now(team(part('question', { status: 'changes', body: 'x' }), part('methods', { lead_id: 'me' })), 3).kind, 'answer');
  assert.equal(now(team(part('question', { status: 'sent', body: 'x' })), 1).kind, 'waiting');
  assert.equal(now(team(done('question'), part('introduction', { lead_id: 'you' })), 2).kind, 'team');
  assert.equal(now(team(done('question')), 1).kind, 'improve');
});

test('the state of a part in words', () => {
  const i = partInfo('methods')!;
  assert.deepEqual([part('methods'), part('methods', { body: 'x' }), part('methods', { status: 'sent' }), part('methods', { status: 'changes' }), part('methods', { status: 'done' })].map(p => partState(p, i, 3)),
    ['This week', 'Being written', 'Waiting for comments', 'Comments to answer', 'Done']);
  assert.equal(partState(part('methods'), i, 1), 'Week 3');
  assert.equal(partState(part('methods'), i, 5), 'Not written yet');
});

test('session times are Tashkent time; a running session is still the next one', () => {
  const s = [at(1, '2027-02-06T10:00:00Z'), at(2, '2027-02-13T10:00:00Z'), at(3, null)];
  assert.equal(sessionTime(s[0].starts_at!), 'Saturday 6 February, 15:00');
  assert.equal(nextSession(s, Date.parse('2027-02-06T11:30:00Z'))?.week, 1);
  assert.equal(nextSession(s, Date.parse('2027-02-06T12:30:00Z'))?.week, 2);
  assert.equal(nextSession(s, Date.parse('2027-03-01T00:00:00Z')), null);
  assert.equal(dueText(s, 1), 'Before Saturday’s session, 13 February');
  assert.equal(dueText(s, 2), 'This week');
});

test('attendance: not marked is not missed', () => {
  const a = { 1: true, 2: false, 4: true };
  assert.deepEqual([came(a), missed(a), missed({})], [2, 1, 0]);
});

test('parts to read: oldest first, and a team is called by its question', () => {
  const a = team(part('question', { body: ' Do we sleep enough? ', status: 'sent', updated_at: '2027-02-09' }));
  const b = team(part('methods', { body: 'x', status: 'sent', updated_at: '2027-02-08' }), part('results', { body: 'x' }));
  assert.deepEqual(toRead([a, b]).map(x => x.part.part), ['methods', 'question']);
  assert.deepEqual([teamTitle(a), teamTitle(b)], ['Do we sleep enough?', 'Team 2']);
  assert.deepEqual([nameList([]), nameList(['A']), nameList(['A', 'B']), nameList(['A', 'B', 'C'])], ['', 'A', 'A and B', 'A, B and C']);
  assert.equal(sourceCount('Karimov, A. (2024). Sleep.\n\n  \nUnicef (2023). Youth.'), 2);
});

test('the schedule an admin writes: https links, weeks in order, complete files', () => {
  assert.equal(scheduleProblem([at(1, '2027-02-06T10:00:00Z'), at(2, null), at(3, '2027-02-20T10:00:00Z', { join_url: 'https://zoom.us/j/1' })], [{ title: 'Sample', url: 'https://x.uz/a' }]), null);
  assert.match(scheduleProblem([at(1, '2027-02-06T10:00:00Z'), at(3, '2027-02-06T10:00:00Z')], [])!, /Week 3/);
  assert.match(scheduleProblem([at(2, null, { slides_url: 'http://x' })], [])!, /Week 2/);
  assert.ok(scheduleProblem([], [{ title: '', url: 'https://x' }]));
  assert.ok(scheduleProblem([], [{ title: 'x', url: 'javascript:alert(1)' }]));
});
