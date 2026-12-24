/**
 * Vibe Turon / Turon Research applications and per-project admin access
 * (docs/ADMIN_V2_SPEC.md, section 2). The generated Supabase types don't
 * include these tables and RPCs yet, so the shapes are written out here and
 * every call goes through one untyped handle in this file.
 */
import { plainError } from '@/lib/plainError';
import { supabase } from '@/integrations/supabase/client';
import type { Level, Membership, Scope } from '@/lib/adminNav';
import { TEAM_URL, VIBE_URL } from '@/lib/domains';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type ProgramProject = 'vibe' | 'research' | 'team';
export type ProgramStatus = 'pending' | 'accepted' | 'waitlisted' | 'rejected';
export type QuestionType = 'short' | 'long' | 'choice';

/** Ask a question only when an earlier one-choice question was answered with one of `values`. */
export interface ShowIf {
  question: string;
  values: string[];
}

export interface Question {
  id: string;
  label: string;
  help?: string;
  type: QuestionType;
  options?: string[];
  required: boolean;
  /** No show_if = asked of everyone. */
  show_if?: ShowIf;
}

export interface ProgramRound {
  id: string;
  project: ProgramProject;
  name: string;
  opens_at: string | null;
  closes_at: string | null;
  team_max: number;
  questions: Question[];
  is_current: boolean;
  created_at: string;
}

/** What an applicant fills in about themselves (p_profile). */
export interface Profile {
  full_name: string;
  email: string;
  phone: string;
  telegram: string;
  school: string;
  grade: string;
  city: string;
}

export interface ProgramMember extends Partial<Profile> {
  id: string;
  application_id?: string;
  round_id?: string;
  user_id?: string;
  is_captain: boolean;
  full_name: string;
  checked_in_at?: string | null;
  joined_at?: string | null;
  /** my_program_applications(): this row is the signed-in person (only their own row has contact details). */
  is_me?: boolean;
}

export interface ProgramApplication {
  id: string;
  round_id: string;
  project: ProgramProject;
  captain_id: string;
  team_name: string | null;
  join_code: string | null;
  answers: Record<string, string>;
  status: ProgramStatus;
  admin_notes?: string | null;
  decided_by?: string | null;
  decided_at?: string | null;
  decision_emailed_at?: string | null;
  created_at: string;
  updated_at?: string;
  program_members?: ProgramMember[];
}

/** One row of my_program_applications(): my application, its team and its round. */
export interface MyApplication extends Omit<ProgramApplication, 'captain_id'> {
  members: ProgramMember[];
  is_captain: boolean;
  my_member_id: string;
  round_name?: string | null;
  opens_at?: string | null;
  closes_at?: string | null;
  team_max?: number | null;
  is_open?: boolean;
  is_current?: boolean;
}

export interface CheckinRow {
  member_id: string;
  application_id: string;
  is_captain: boolean;
  full_name: string;
  team_name: string | null;
  status: ProgramStatus;
  checked_in_at: string | null;
}

export interface MembershipRow {
  id: string;
  email: string;
  full_name: string | null;
  project: Scope;
  role: Level;
  is_active?: boolean | null;
  created_at?: string | null;
  created_by?: string | null;
}

const RESEARCH_URL = 'https://research.turon.one';

/** Names and public addresses, for admin links and emails. */
export const PROGRAMS: Record<ProgramProject, { name: string; site: string; apply: string }> = {
  vibe: { name: 'Vibe Turon', site: VIBE_URL, apply: `${VIBE_URL}/apply` },
  research: { name: 'Turon Research', site: RESEARCH_URL, apply: `${RESEARCH_URL}/apply` },
  team: { name: 'Turon team', site: TEAM_URL, apply: `${TEAM_URL}/apply` },
};

export class ProgramError extends Error {}

/** Supabase error → readable message (the RPCs raise plain-English messages). */
const fail = (error: { message?: string } | null, fallback: string): never => {
  const msg = (error?.message || fallback).replace(/^.*?ERROR:\s*/i, '');
  throw new ProgramError(msg);
};

const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await db.rpc(fn, args);
  if (error) fail(error, `${fn} failed`);
  return data as T;
};

const asArray = <T>(data: unknown): T[] => (Array.isArray(data) ? data : data ? [data as T] : []);

// ── Admin access ───────────────────────────────────────────────────────

const OLD_ROLES: Record<string, Membership[]> = {
  sg: [{ project: 'all', role: 'owner' }],
  admin: [{ project: 'all', role: 'owner' }],
  superadmin: [{ project: 'all', role: 'owner' }],
  academics: [{ project: 'mun', role: 'academics' }],
  logistics: [{ project: 'mun', role: 'logistics' }],
  registration: [{ project: 'mun', role: 'desk' }, { project: 'debate', role: 'desk' }],
  judge: [{ project: 'debate', role: 'judge' }],
};

/**
 * My memberships. Until the memberships migration is applied, falls back to
 * the old admin_users.role so the panel keeps working.
 */
export async function fetchMyMemberships(): Promise<Membership[]> {
  const { data, error } = await db.rpc('my_memberships');
  if (!error) return asArray<Membership>(data).filter(m => m && m.project && m.role);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return [];
  const { data: row } = await supabase.from('admin_users').select('role').eq('email', user.email.toLowerCase()).eq('is_active', true).maybeSingle();
  return OLD_ROLES[(row as { role?: string } | null)?.role ?? ''] ?? [];
}

export const listAdminMemberships = async () => asArray<MembershipRow>(await rpc('list_admin_memberships'));
export const addAdminMembership = (email: string, fullName: string, project: Scope, role: Level) =>
  rpc('add_admin_membership', { p_email: email.trim().toLowerCase(), p_full_name: fullName.trim(), p_project: project, p_role: role });
export const removeAdminMembership = (id: string) => rpc('remove_admin_membership', { p_id: id });

// ── Rounds ─────────────────────────────────────────────────────────────

const normaliseRound = (r: ProgramRound): ProgramRound => ({
  ...r,
  team_max: Number(r.team_max) || 1,
  questions: Array.isArray(r.questions) ? r.questions : [],
});

/** The project's current round (public read), or null. */
export async function fetchCurrentRound(project: ProgramProject): Promise<ProgramRound | null> {
  const { data, error } = await db.from('program_rounds').select('*').eq('project', project).eq('is_current', true).maybeSingle();
  if (error) fail(error, 'Could not load the round');
  return data ? normaliseRound(data) : null;
}

export async function fetchRounds(project: ProgramProject): Promise<ProgramRound[]> {
  const { data, error } = await db.from('program_rounds').select('*').eq('project', project).order('created_at', { ascending: false });
  if (error) fail(error, 'Could not load rounds');
  return (data || []).map(normaliseRound);
}

/** `questions: null` keeps them (they are locked once anyone has applied). */
export const updateRound = (roundId: string, p: { opens_at: string | null; closes_at: string | null; questions: Question[] | null; team_max: number }) =>
  rpc('update_program_round', { p_round_id: roundId, p_opens_at: p.opens_at, p_closes_at: p.closes_at, p_questions: p.questions, p_team_max: p.team_max });

export const startRound = (project: ProgramProject, name: string, teamMax: number) =>
  rpc('start_program_round', { p_project: project, p_name: name.trim(), p_team_max: teamMax });

/** Owners only: deletes the round and its applications; the newest earlier round becomes current. */
export const deleteRound = (roundId: string) => rpc('delete_program_round', { p_round_id: roundId });

export const setVibeStatus = (status: 'coming_soon' | 'open' | 'finished') => rpc('set_vibe_status', { p_status: status });
/** Turon Debate registration switch (owner or Debate lead); deadline null = none. */
export const setDebateRegistration = (open: boolean, deadline: string | null) =>
  rpc('set_debate_registration', { p_open: open, p_deadline: deadline });

// ── Applicant side ─────────────────────────────────────────────────────

export async function fetchMyApplications(project: ProgramProject): Promise<MyApplication[]> {
  const rows = asArray<MyApplication>(await rpc('my_program_applications', { p_project: project }));
  return rows.map(r => ({
    ...r,
    answers: r.answers && typeof r.answers === 'object' ? r.answers : {},
    members: asArray<ProgramMember>(r.members ?? r.program_members),
  }));
}

export const applyToRound = (roundId: string, teamName: string | null, answers: Record<string, string>, profile: Profile) =>
  rpc('apply_to_round', { p_round_id: roundId, p_team_name: teamName, p_answers: answers, p_profile: profile });
export const updateMyApplication = (applicationId: string, teamName: string | null, answers: Record<string, string>) =>
  rpc('update_my_application', { p_application_id: applicationId, p_team_name: teamName, p_answers: answers });
export const updateMyProfile = (memberId: string, profile: Profile) =>
  rpc('update_my_profile', { p_member_id: memberId, p_profile: profile });
export const joinTeam = (code: string, profile: Profile) => rpc('join_team', { p_code: code, p_profile: profile });
export const leaveTeam = (applicationId: string) => rpc('leave_team', { p_application_id: applicationId });
export const removeTeamMember = (memberId: string) => rpc('remove_team_member', { p_member_id: memberId });

// ── Staff side ─────────────────────────────────────────────────────────

/** Applications of a round with their members (owner / lead / reviewer). */
export async function fetchRoundApplications(roundId: string): Promise<ProgramApplication[]> {
  const { data, error } = await db.from('program_applications')
    .select('*, program_members(*)')
    .eq('round_id', roundId)
    .order('created_at', { ascending: false });
  if (error) fail(error, 'Could not load applications');
  return (data || []).map((a: ProgramApplication) => ({
    ...a,
    answers: a.answers && typeof a.answers === 'object' ? a.answers : {},
    program_members: [...(a.program_members || [])].sort((x, y) => Number(y.is_captain) - Number(x.is_captain)),
  }));
}

/** Count of applications in a round (for the questions lock). Head-only, so desk-safe. */
export async function countRoundApplications(roundId: string): Promise<number | null> {
  const { count, error } = await db.from('program_applications').select('id', { count: 'exact', head: true }).eq('round_id', roundId);
  return error ? null : count ?? 0;
}

/** Accept / waitlist / reject (or back to pending). The note is left as it is. */
export const decideApplication = (id: string, status: ProgramStatus) =>
  rpc('decide_program_application', { p_id: id, p_status: status, p_note: null });

/** Saves the internal note only (status unchanged); empty clears it. */
export const saveAdminNote = (id: string, note: string) =>
  rpc('decide_program_application', { p_id: id, p_status: null, p_note: note });

/** After the decision email went out (owner only). */
export const markDecisionEmailed = (ids: string[]) => rpc('mark_program_decision_emailed', { p_ids: ids });

export async function fetchCheckinList(roundId: string): Promise<CheckinRow[]> {
  return asArray<CheckinRow>(await rpc('program_checkin_list', { p_round_id: roundId }));
}

export const setCheckIn = (memberId: string, checked: boolean) => rpc('set_program_check_in', { p_member_id: memberId, p_checked: checked });

/** A caught error's message, for toasts. */
export const errorMessage = (err: unknown, fallback = 'Something went wrong. Please try again.') =>
  err instanceof Error && err.message ? plainError(err.message) : typeof err === 'string' ? err : fallback;
