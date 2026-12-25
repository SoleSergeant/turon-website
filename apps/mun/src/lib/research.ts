/** Turon Research calls (migration 095): a student's place, a parent's permission, people who want to help. */
import { supabase } from '@/integrations/supabase/client';
import { ProgramError } from '@/lib/program';
import type { ResearchPlace } from '@/lib/researchForm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const check = <T>({ data, error }: { data: unknown; error: { message?: string } | null }): T => {
  if (error) throw new ProgramError(error.message || 'Something went wrong. Please try again.');
  return data as T;
};

export type HelperRole = 'mentor' | 'group' | 'review';
export const HELPER_ROLES: { id: HelperRole; title: string; time: string; text: string; button: string }[] = [
  { id: 'mentor', title: 'Mentor a student', time: 'An hour a week, online, for 10 weeks', button: 'I can mentor', text: 'You’ve finished your own research project: a master’s or PhD student, a lecturer, or a graduate at home or abroad. You guide one winner and comment on drafts. You don’t write any of the paper.' },
  { id: 'group', title: 'Lead a small group', time: 'An hour a week, online', button: 'I can lead a group', text: 'You keep a group of students moving: 10–12 in the School, or 5–6 in the competition. You notice early when someone gets stuck.' },
  { id: 'review', title: 'Review papers', time: 'During the competition', button: 'I can review', text: 'You check that plans are safe, then read and score papers with a clear guide.' },
];

// ── Student ────────────────────────────────────────────────────────────
export const myResearchPlace = async () => check<ResearchPlace | null>(await db.rpc('my_research_place'));
export const researchStep = async (step: 'commit' | 'adult' | 'minor' | 'group') =>
  check<ResearchPlace>(await db.rpc('research_step', { p_step: step }));

// ── Parent (the code in the link is the key) ───────────────────────────
export interface ParentPage { student: string; agreed_at: string | null; withdrawn_at: string | null }
export const parentPage = async (code: string) => check<ParentPage | null>(await db.rpc('research_parent_page', { p_code: code }));
export const parentAnswer = async (code: string, agree: boolean, name: string) =>
  check<ParentPage>(await db.rpc('research_parent_answer', { p_code: code, p_agree: agree, p_name: name }));

// ── Helpers ────────────────────────────────────────────────────────────
export const offerHelp = async (p: { role: HelperRole; name: string; contact: string; about: string }) =>
  check<void>(await db.rpc('research_offer_help', { p_role: p.role, p_name: p.name, p_contact: p.contact, p_about: p.about }));

export interface Helper { id: string; role: HelperRole; full_name: string; contact: string; about: string | null; contacted_at: string | null; created_at: string }
export const listHelpers = async () => check<Helper[]>(await db.from('research_helpers').select('*').order('created_at', { ascending: false }));
export const markContacted = async (id: string, done: boolean) =>
  check(await db.from('research_helpers').update({ contacted_at: done ? new Date().toISOString() : null }).eq('id', id));
export const deleteHelper = async (id: string) => check(await db.from('research_helpers').delete().eq('id', id));

// ── Staff ──────────────────────────────────────────────────────────────
export interface StudentChecklist {
  application_id: string; committed_at: string | null; adult_at: string | null; group_opened_at: string | null;
  parent_name: string | null; parent_agreed_at: string | null; parent_withdrawn_at: string | null;
}
export const studentChecklist = async (applicationId: string) => check<StudentChecklist | null>(await db.from('research_students')
  .select('application_id, committed_at, adult_at, group_opened_at, parent_name, parent_agreed_at, parent_withdrawn_at').eq('application_id', applicationId).maybeSingle());

export interface RoundDetails { group_url: string | null; confirm_by: string | null }
export const roundDetails = async (roundId: string) =>
  check<RoundDetails | null>(await db.from('research_rounds').select('group_url, confirm_by').eq('round_id', roundId).maybeSingle()) ?? { group_url: null, confirm_by: null };
export const saveRoundDetails = async (roundId: string, d: RoundDetails) =>
  check(await db.from('research_rounds').upsert({ round_id: roundId, ...d, updated_at: new Date().toISOString() }));
