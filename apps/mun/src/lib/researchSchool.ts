/** The Research School's eight weeks: the parts of the paper and what to do now. Pure (tests/researchSchool.test.ts). */

export type PartId = 'question' | 'abstract' | 'introduction' | 'methods' | 'results' | 'discussion' | 'conclusion' | 'references';
export type PartStatus = 'draft' | 'sent' | 'changes' | 'done';

export interface SchoolSession { week: number; starts_at: string | null; place: string | null; join_url: string | null; recording_url: string | null; slides_url: string | null }
export interface SchoolFile { title: string; url: string }
export interface PartComment { id: string; author: string; body: string; at: string; mine: boolean }
export interface PaperPart { part: PartId; lead_id: string | null; body: string; images: string[]; status: PartStatus; version: number; updated_at: string; comments: PartComment[] }
export interface Teammate { id: string; name: string; is_me: boolean }
export interface PaperTeam { id: string; no: number; members: Teammate[]; parts: PaperPart[] }
/** Who came, by week: true, false (missed), or no key (not marked). */
export type Attendance = Record<string, boolean>;
export interface School {
  is_current: boolean; week: number; sessions: SchoolSession[]; files: SchoolFile[];
  group: { name: string; leader: string | null } | null; team: PaperTeam | null; attendance: Attendance;
}

export const WEEKS = ['Thinking like a researcher', 'Finding and reading sources', 'Methods and ethics', 'Making sense of data', 'Writing the paper', 'Improving and presenting', 'Feedback clinic', 'Closing day'];
export const LAST_WEEK = 8;
/** One missed session still earns the certificate. */
export const MAY_MISS = 1;

export interface PartInfo { id: PartId; title: string; week: number; /** one student leads it */ led: boolean; ask: string; goes: string; example?: string }
/** In the order of the finished paper, after the question. The database repeats the ids (096). */
export const PARTS: PartInfo[] = [
  { id: 'question', title: 'Question', week: 1, led: false, ask: 'One question your team can answer with the shared survey. It becomes the title of your paper.', goes: 'One sentence that ends with a question mark. Specific enough to answer with numbers.', example: 'Do students who sleep less use their phones more?' },
  { id: 'abstract', title: 'Abstract', week: 5, led: false, ask: 'The whole study in about 100 words: the question, how you answered it, what you found.', goes: 'Write it last. Someone who reads only this should know your answer.' },
  { id: 'introduction', title: 'Introduction', week: 2, led: true, ask: 'Say what you’re asking, why it matters and what others already found. Use at least 3 sources.', goes: 'The question, why anyone should care, and what is already known.', example: 'Many teachers in our school say students are tired because of their phones. We wanted to know if the two really go together.' },
  { id: 'methods', title: 'Methods', week: 3, led: true, ask: 'Say who answered the survey, what you asked, and how you protected privacy. About half a page.', goes: 'Who answered. What you asked. How you protected privacy. Clear enough that someone could repeat it.', example: '64 students from two schools answered an online form. We didn’t ask for names.' },
  { id: 'results', title: 'Results', week: 4, led: true, ask: 'Say what you found, with 1–2 charts. Only what the numbers show.', goes: 'The main numbers in words, and a chart. Save what they mean for the Discussion.' },
  { id: 'discussion', title: 'Discussion', week: 5, led: true, ask: 'Say what your results mean, and what your study can’t show.', goes: 'What it means, other reasons that could explain it, and the limits of your survey.' },
  { id: 'conclusion', title: 'Conclusion', week: 5, led: false, ask: 'Answer your question in 2–3 sentences.', goes: 'The answer. If it’s “no”, or “we can’t tell”, that counts just as much.' },
  { id: 'references', title: 'References', week: 5, led: false, ask: 'List every source you used, in APA style, one on each line.', goes: 'One source on each line. Start it in week 2 and add as you go.' },
];
export const partInfo = (id: string) => PARTS.find(p => p.id === id);
/** By the week it is written in: how the paper grows. */
export const PARTS_BY_WEEK = [...PARTS].sort((a, b) => a.week - b.week);

const EMPTY = { lead_id: null, body: '', images: [], status: 'draft' as const, version: 0, updated_at: '', comments: [] };
export const partOf = (team: PaperTeam, id: PartId): PaperPart => team.parts.find(p => p.part === id) ?? { part: id, ...EMPTY };
/** The member who leads a part; null when nobody does, or they left the team. */
export const leadOf = (team: PaperTeam, id: PartId) => team.members.find(m => m.id === partOf(team, id).lead_id) ?? null;
export const canWrite = (team: PaperTeam, id: PartId) => { const lead = leadOf(team, id); return !lead || lead.is_me; };
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
export function nameList(names: string[]) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Short state of a part for its heading. */
export function partState(p: PaperPart, info: PartInfo, week: number): string {
  if (p.status === 'done') return 'Done';
  if (p.status === 'sent') return 'Waiting for comments';
  if (p.status === 'changes') return 'Comments to answer';
  if (p.body.trim()) return 'Being written';
  return info.week > week ? `Week ${info.week}` : info.week === week ? 'This week' : 'Not written yet';
}

export type Task =
  | { kind: 'finished' }
  | { kind: 'no-team' }
  | { kind: 'answer' | 'write'; part: PartInfo; late: boolean }
  | { kind: 'waiting'; parts: PartInfo[] }
  | { kind: 'team'; parts: PartInfo[] }
  | { kind: 'improve' };

/** The one thing to do now: comments first, then what is late or due this week, my own part before a shared one. */
export function taskNow(school: Pick<School, 'team' | 'week' | 'is_current'>): Task {
  const { team, week } = school;
  if (!school.is_current || week > LAST_WEEK) return { kind: 'finished' };
  if (!team) return { kind: 'no-team' };
  const mine = (i: PartInfo) => (leadOf(team, i.id)?.is_me ? 0 : 1);
  const order = (a: PartInfo, b: PartInfo) => mine(a) - mine(b) || a.week - b.week;
  const writable = PARTS_BY_WEEK.filter(i => canWrite(team, i.id));
  const answer = writable.filter(i => partOf(team, i.id).status === 'changes').sort(order)[0];
  if (answer) return { kind: 'answer', part: answer, late: false };
  const write = writable.filter(i => i.week <= week && partOf(team, i.id).status === 'draft').sort(order)[0];
  if (write) return { kind: 'write', part: write, late: write.week < week };
  const waiting = PARTS_BY_WEEK.filter(i => canWrite(team, i.id) && partOf(team, i.id).status === 'sent');
  if (waiting.length) return { kind: 'waiting', parts: waiting };
  const others = PARTS_BY_WEEK.filter(i => i.week <= week && partOf(team, i.id).status !== 'done');
  if (others.length) return { kind: 'team', parts: others };
  return { kind: 'improve' };
}

export const sessionOf = (sessions: SchoolSession[], week: number) => sessions.find(s => s.week === week) ?? null;
/** The next session that has a date. A session stays "next" for its two hours, so the join link is there while it runs. */
export function nextSession(sessions: SchoolSession[], now = Date.now()): SchoolSession | null {
  return sessions.filter(s => s.starts_at && Date.parse(s.starts_at) + 2 * 3600e3 > now).sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!))[0] ?? null;
}
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString('en-GB', { ...o, timeZone: 'Asia/Tashkent' });
/** "Saturday 6 February, 15:00" */
export const sessionTime = (iso: string) => `${fmt(iso, { weekday: 'long' })} ${fmt(iso, { day: 'numeric', month: 'long' })}, ${fmt(iso, { hour: '2-digit', minute: '2-digit' })}`;
/** "6 February" */
export const shortDate = (iso: string) => fmt(iso, { day: 'numeric', month: 'long' });
/** Homework is due before the next session. */
export function dueText(sessions: SchoolSession[], week: number): string {
  const next = sessionOf(sessions, week + 1);
  return next?.starts_at ? `Before ${fmt(next.starts_at, { weekday: 'long' })}’s session, ${fmt(next.starts_at, { day: 'numeric', month: 'long' })}` : 'This week';
}

export const missed = (a: Attendance) => Object.values(a).filter(v => v === false).length;
export const came = (a: Attendance) => Object.values(a).filter(v => v === true).length;

export const sourceCount = (text: string) => text.split('\n').filter(l => l.trim().length > 10).length;

export interface GroupStudent { id: string; name: string; school: string | null; grade: string | null; team_id: string | null; permission: boolean; attendance: Attendance }
export interface GroupPage { id: string; name: string; group_url: string | null; week: number; sessions: SchoolSession[]; files: SchoolFile[]; students: GroupStudent[]; teams: PaperTeam[] }
/** Parts waiting for the group leader, the oldest first. */
export const toRead = (teams: PaperTeam[]) => teams
  .flatMap(team => team.parts.filter(p => p.status === 'sent').map(p => ({ team, part: p, info: partInfo(p.part)! })))
  .sort((a, b) => a.part.updated_at.localeCompare(b.part.updated_at));
export const teamTitle = (team: PaperTeam) => partOf(team, 'question').body.trim() || `Team ${team.no}`;
export const TEAM_NUMBERS = [1, 2, 3, 4, 5, 6];

/** What is wrong with the weeks and files an admin wrote, or null. */
export function scheduleProblem(weeks: SchoolSession[], files: SchoolFile[]): string | null {
  const https = (u: string | null) => !u || /^https:\/\/\S+$/.test(u);
  for (const w of weeks) if (![w.join_url, w.recording_url, w.slides_url].every(https)) return `Week ${w.week}: links should start with https://`;
  const dated = weeks.filter(w => w.starts_at).sort((a, b) => a.week - b.week);
  const wrong = dated.find((w, i) => i > 0 && Date.parse(w.starts_at!) <= Date.parse(dated[i - 1].starts_at!));
  if (wrong) return `Week ${wrong.week} should be later than the week before it.`;
  if (files.some(f => !f.title || !f.url)) return 'Every file needs a name and a link.';
  if (files.some(f => !https(f.url))) return 'File links should start with https://';
  return null;
}
