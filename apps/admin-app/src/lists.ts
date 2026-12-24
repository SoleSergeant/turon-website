// Every application list in one shape, so one screen shows them all. Queries, statuses and
// decisions are the website's (pages/admin/*.tsx); what an account may read or change is up to the database.
import { accessFor, can, PROJECT_LABELS, TEAM_APPLICATIONS_PATH, type Membership } from '@/lib/adminNav';
import { changedMeanwhile, changedMessage } from '@/lib/changedMeanwhile';
import { decideApplication, fetchRoundApplications, fetchCurrentRound, type ProgramApplication, type ProgramProject, type ProgramRound } from '@/lib/program';
import { matchAnswers } from '@/lib/programRules';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { parseNotes } from '@/lib/applicationNotes';
import { safeHref } from '@/lib/safeUrl';
import { hasFile } from '@/lib/storedPath';
import { supabase } from './supabase';

export type Status = 'pending' | 'accepted' | 'waitlisted' | 'rejected';
export type Decision = Exclude<Status, 'pending'>;
export const STATUS: Record<Status, string> = { pending: 'Pending', accepted: 'Accepted', waitlisted: 'Waitlisted', rejected: 'Rejected' };

export interface Line { label: string; value: string; kind?: 'email' | 'phone' | 'telegram' | 'file' | 'link' }
export interface Section { title: string; lines: Line[] }
export interface Item {
  id: string; title: string; sub: string; created: string; status: Status;
  /** The status as the database has it. */
  raw: string;
  /** Shown instead of the status word (a volunteer who was "Contacted"). */
  note?: string;
  search: string;
  sections: Section[];
  chair?: { email: string; role: 'chair' | 'co_chair'; committee: string };
}
export interface AppList {
  path: string; label: string; noun: string;
  load: () => Promise<Item[]>;
  decide: (item: Item, d: Decision) => Promise<void>;
  /** A decision as this list's table stores it. */
  raw: (d: Decision) => string;
}

type Row = Record<string, unknown>;
const EMPTY = new Set(['', 'n/a', 'none', 'not specified', 'not provided', 'null', '-', 'undefined']);
const str = (v: unknown) => { const s = v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).trim(); return EMPTY.has(s.toLowerCase()) ? '' : s; };
const line = (label: string, v: unknown, kind?: Line['kind']): Line => ({ label, value: str(v), kind });
/** Sections without their unanswered lines, and without sections that have none left. */
export const filled = (sections: Section[]) => sections
  .map(s => ({ ...s, lines: s.lines.filter(l => l.value) })).filter(s => s.lines.length);
const file = (label: string, v: unknown): Line => (hasFile(v as string) ? line(label, v, 'file') : line(label, ''));
const link = (label: string, v: unknown): Line => (safeHref(v as string) ? line(label, v, 'link') : line(label, v));

const toStatus = (s: unknown): Status => (s === 'approved' || s === 'accepted' ? 'accepted' : s === 'waitlisted' || s === 'rejected' ? s : 'pending');
const toDb = (d: Decision) => (d === 'accepted' ? 'approved' : d);
const searchable = (sections: Section[], ...more: string[]) => [...more, ...sections.flatMap(s => s.lines.map(l => l.value))].join('\n').toLowerCase();

/** The form's extra answers are kept as "Question: answer" lines in notes. */
export function noteLines(notes: unknown): Line[] {
  return parseNotes(str(notes)).flatMap(({ label, value }) => {
    if (/^application type$/i.test(label)) return [];
    return [/ url$/i.test(label) ? file(label.replace(/ url$/i, ''), value) : line(label, value)];
  }).filter(l => l.value);
}

function munSections(a: Row, chair: boolean): Section[] {
  const notes = noteLines(a.notes);
  const fromNotes = (re: RegExp) => notes.find(l => re.test(l.label))?.value;
  const main = [
    line('Email', a.email, 'email'),
    line('Phone', str(a.phone) || fromNotes(/^phone$/i), 'phone'),
    line('Telegram', str(a.telegram_username) || fromNotes(/^telegram$/i), 'telegram'),
    line('School', a.institution),
    line('Home city / country', a.country),
    line('Date of birth', str(a.date_of_birth) || fromNotes(/^date of birth$/i)),
  ];
  const sections: Section[] = [
    { title: 'Person', lines: main },
    { title: 'Committees', lines: [line('1st', a.committee_preference1), line('2nd', a.committee_preference2), line('3rd', a.committee_preference3)] },
    { title: 'Experience', lines: [line('Experience', a.experience), line('Previous MUNs', a.previous_muns), link('Portfolio', a.portfolio_link), line('IELTS', a.ielts_score), line('SAT', a.sat_score)] },
    { title: 'Answers', lines: [
      line('Motivation', str(a.motivation).replace(/^Interest:\s*/, '')), line('What makes them different', a.unique_delegate_trait), line('Issue they care about', a.issue_interest),
      line(str(a.type1_selected_prompt) || 'Insight question', a.type1_insight_response), line(str(a.type2_selected_prompt) || 'Political question', a.type2_political_response),
      line('Discount', a.discount_eligibility),
    ] },
    { title: 'Files', lines: [file('Photo', a.photo_url), file('Certificate', a.certificate_url), file('IELTS certificate', a.ielts_certificate_url), file('SAT certificate', a.sat_certificate_url)] },
    ...(chair ? [] : [{ title: 'Health and emergency', lines: [
      line('Dietary', a.dietary_restrictions), line('Emergency contact', a.emergency_contact_name), line('Relation', a.emergency_contact_relation), line('Emergency phone', a.emergency_contact_phone, 'phone'),
    ] }, { title: 'Payment', lines: str(a.status) === 'approved' ? [line('Status', a.payment_status), line('Amount (UZS)', a.payment_amount)] : [] }]),
  ];
  // Everything else they answered, once each.
  const shown = new Set(sections.flatMap(s => s.lines.filter(l => l.value).flatMap(l => [l.label.toLowerCase(), l.value.toLowerCase()])));
  sections.push({ title: 'More answers', lines: notes.filter(l => !shown.has(l.label.toLowerCase()) && !shown.has(l.value.toLowerCase())) });
  return filled(sections);
}

async function loadMun(chair: boolean): Promise<Item[]> {
  const season = await getCurrentSeason();
  const all = inSeason(supabase.from('applications').select('*'), season).order('created_at', { ascending: false });
  const { data, error } = await (chair ? all.eq('application_type', 'chair') : all.neq('application_type', 'chair'));
  if (error) throw error;
  return (data as Row[]).map(a => {
    const sections = munSections(a, chair);
    const title = str(a.full_name) || 'Unnamed', sub = str(a.institution);
    const role = noteLines(a.notes).find(l => /^role preference$/i.test(l.label))?.value ?? 'Chair';
    return {
      id: str(a.id), title, sub: chair ? [role, sub].filter(Boolean).join(' · ') : sub, created: str(a.created_at), status: toStatus(a.status), raw: str(a.status) || 'pending',
      search: searchable(sections, title), sections,
      ...(chair ? { chair: { email: str(a.email), role: /co-?\s?chair/i.test(role) && !/^chair\b/i.test(role) ? 'co_chair' as const : 'chair' as const, committee: str(a.committee_preference1) } } : {}),
    };
  });
}

type Reviewed = Parameters<typeof changedMeanwhile>[0];
/** Nothing is saved when another admin changed the status since this list was loaded. */
async function stillSame(table: Reviewed, item: Item) {
  const changed = await changedMeanwhile(table, [{ id: item.id, status: item.raw }]);
  if (!changed.length) return;
  const { title, description } = changedMessage(changed);
  throw new DecidedMeanwhile(`${title}. ${description}`, toStatus(changed[0].status), changed[0].status);
}
export class DecidedMeanwhile extends Error {
  constructor(message: string, readonly status: Status, readonly raw: string) { super(message); }
}

async function save(table: Reviewed, item: Item, fields: Row) {
  const { id } = item;
  await stillSame(table, item);
  // Asking for the row back: a change the database quietly refused returns none.
  const { data, error } = await supabase.from(table).update(fields).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error("It wasn't saved: your level can't change this application.");
}
const reviewed = () => new Date().toISOString();

async function loadVolunteers(): Promise<Item[]> {
  const season = await getCurrentSeason();
  const { data, error } = await inSeason(supabase.from('volunteer_applications').select('*'), season).order('created_at', { ascending: false });
  if (error) throw error;
  return (data as Row[]).map(v => {
    const contact = str(v.telegram_or_phone);
    const sections = filled([
      { title: 'Person', lines: [line('Email', v.email, 'email'), line('Contact', contact, /^\+?[\d\s()-]{7,}$/.test(contact) ? 'phone' : 'telegram'), line('Birthday', v.date_of_birth), line('Location', v.location), line('School', v.school_name)] },
      { title: 'Answers', lines: [line('What they bring', v.what_you_bring), line('Anything else', v.anything_else)] },
      { title: 'Deposit', lines: [line('Committed', v.commit_to_deposit), line('Payment', v.payment_status)] },
      { title: 'More answers', lines: noteLines(v.notes) },
    ]);
    const title = str(v.full_name) || 'Unnamed';
    return { id: str(v.id), title, sub: str(v.school_name) || str(v.location), created: str(v.created_at), status: toStatus(v.status), raw: str(v.status) || 'pending', note: v.status === 'contacted' ? 'Contacted' : undefined, search: searchable(sections, title), sections };
  });
}

async function loadDebate(): Promise<Item[]> {
  const { data, error } = await supabase.from('debate_registrations').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data as Row[]).map(r => {
    const sections = filled([
      { title: 'Person', lines: [line('Email', r.email, 'email'), line('Phone', r.phone, 'phone'), line('Telegram', r.telegram, 'telegram'), line('School / university', r.institution), line('Grade', r.grade), line('City', r.city), line('Date of birth', r.date_of_birth), line('Gender', r.gender)] },
      { title: 'Debate', lines: [line('Preferred side', r.preferred_side), line('English', r.english_level), line('Experience', r.experience), line('Past tournaments', r.past_tournaments), line('Motivation', r.motivation), line('Heard from', r.heard_from)] },
      { title: 'Team notes', lines: [line('Note', r.admin_notes)] },
    ]);
    const title = str(r.full_name) || 'Unnamed';
    return { id: str(r.id), title, sub: str(r.institution), created: str(r.created_at), status: toStatus(r.status), raw: str(r.status) || 'pending', search: searchable(sections, title), sections };
  });
}

function programItem(a: ProgramApplication, round: ProgramRound, teams: boolean): Item {
  const members = a.program_members ?? [];
  const lead = members[0];
  const sections = filled([
    ...members.map((m, i) => ({
      title: teams ? `${m.full_name}${i === 0 ? ' (captain)' : ''}` : 'Person',
      lines: [line('Email', m.email, 'email'), line('Phone', m.phone, 'phone'), line('Telegram', m.telegram, 'telegram'), line('School', m.school), line('Grade', m.grade), line('City', m.city)],
    })),
    { title: 'Answers', lines: matchAnswers(round.questions, a.answers).map(x => line(x.label, x.value)) },
    { title: 'Team notes', lines: [line('Note', a.admin_notes)] },
  ]);
  const title = (teams && str(a.team_name)) || str(lead?.full_name) || 'Unnamed';
  return { id: a.id, title, sub: teams ? `${members.length} ${members.length === 1 ? 'person' : 'people'}` : str(lead?.school), created: a.created_at, status: toStatus(a.status), raw: str(a.status) || 'pending', search: searchable(sections, title, ...members.map(m => m.full_name)), sections };
}
const loadProgram = (project: ProgramProject) => async (): Promise<Item[]> => {
  const round = await fetchCurrentRound(project);
  if (!round) return [];
  const apps = await fetchRoundApplications(round.id);
  return apps.map(a => programItem(a, round, project === 'vibe' && round.team_max > 1));
};
const decideProgram = async (i: Item, d: Decision) => { await stillSame('program_applications', i); await decideApplication(i.id, d); };

export const TEAM_LIST = TEAM_APPLICATIONS_PATH;
const LISTS: AppList[] = [
  { path: '/delegates', label: 'Delegates', noun: 'delegate applications', load: () => loadMun(false), decide: (i, d) => save('applications', i, { status: toDb(d), reviewed_at: reviewed() }), raw: toDb },
  { path: '/chairs', label: 'Chairs', noun: 'chair applications', load: () => loadMun(true), decide: (i, d) => save('applications', i, { status: toDb(d), reviewed_at: reviewed() }), raw: toDb },
  { path: '/volunteers', label: 'Volunteers', noun: 'volunteer applications', load: loadVolunteers, decide: (i, d) => save('volunteer_applications', i, { status: toDb(d) }), raw: toDb },
  { path: '/debate', label: PROJECT_LABELS.debate, noun: 'registrations', load: loadDebate,
    // As on the website: a new decision hasn't been emailed yet, and only accepted debaters keep a seat.
    decide: (i, d) => save('debate_registrations', i, { status: toDb(d), reviewed_at: reviewed(), decision_emailed_at: null, ...(d === 'accepted' ? {} : { team_id: null, slot: null }) }), raw: toDb },
  { path: '/vibe/applications', label: PROJECT_LABELS.vibe, noun: 'applications', load: loadProgram('vibe'), decide: decideProgram, raw: d => d },
  { path: '/research/applications', label: PROJECT_LABELS.research, noun: 'applications', load: loadProgram('research'), decide: decideProgram, raw: d => d },
  { path: TEAM_LIST, label: 'Team', noun: 'applications to join the team', load: loadProgram('team'), decide: decideProgram, raw: d => d },
];

export const listsFor = (m: Membership[]) => LISTS.filter(l => { const a = accessFor(l.path); return !!a && can(m, a.project, a.roles); });

// ── Accepting a chair ──────────────────────────────────────────────────
export async function committees(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from('committees').select('id, name').eq('is_active', true).order('name');
  if (error) throw error;
  return data;
}
export async function acceptChair(i: Item, role: string, committeeId: string) {
  await stillSame('applications', i);
  const { error } = await supabase.rpc('assign_chair_application', { p_application_id: i.id, p_email: i.chair!.email, p_full_name: i.title, p_role: role, p_committee_id: committeeId });
  if (error) throw error;
}
