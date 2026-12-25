/** Turon Research calls (migrations 095, 096): a student's place, a parent's permission, people who want to help, the School's weeks. */
import { supabase } from '@/integrations/supabase/client';
import { ProgramError } from '@/lib/program';
import type { ResearchPlace } from '@/lib/researchForm';
import type { GroupPage, PartId, School, SchoolFile, SchoolSession } from '@/lib/researchSchool';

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

// ── The School's weeks (migration 096) ─────────────────────────────────
export const mySchool = async () => check<School | null>(await db.rpc('my_research_school'));
export const savePart = async (p: { part: PartId; body: string; images: string[]; version: number; send: boolean }) =>
  check<School>(await db.rpc('research_save_part', { p_part: p.part, p_body: p.body, p_images: p.images, p_version: p.version, p_send: p.send }));

const pictures = () => supabase.storage.from('research');
/** Shrinks a picture to a JPEG on white (charts are often transparent PNGs) and adds it to the team's folder. */
export async function uploadPicture(teamId: string, file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i); i.onerror = () => no(new ProgramError('This file isn’t a picture we can open. Try a JPEG or PNG.')); i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new ProgramError('This picture couldn’t be read.'))), 'image/jpeg', 0.88));
    const path = `${teamId}/${crypto.randomUUID()}.jpg`;
    const { error } = await pictures().upload(path, blob, { contentType: 'image/jpeg' });
    if (error) throw new ProgramError('The picture didn’t upload. Check your internet and try again.');
    return path;
  } finally { URL.revokeObjectURL(url); }
}
/** Private pictures open with links that work for an hour. */
export async function pictureUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await pictures().createSignedUrls(paths, 3600);
  return Object.fromEntries((data ?? []).filter(x => x.path && x.signedUrl).map(x => [x.path!, x.signedUrl]));
}

export const myGroups = async () => check<{ id: string; name: string; mine: boolean }[]>(await db.rpc('my_research_groups'));
export const groupPage = async (id: string) => check<GroupPage | null>(await db.rpc('research_group_page', { p_group: id }));
export const commentPart = async (p: { team: string; part: PartId; body: string; decision: 'comment' | 'done' | 'changes'; version: number }) =>
  check<GroupPage>(await db.rpc('research_comment', { p_team: p.team, p_part: p.part, p_body: p.body, p_decision: p.decision, p_version: p.version }));
export const deleteComment = async (id: string) => check(await db.rpc('research_delete_comment', { p_id: id }));
export const setAttendance = async (student: string, week: number, present: boolean | null) =>
  check(await db.rpc('research_set_attendance', { p_application: student, p_week: week, p_present: present }));
export const setPartLead = async (team: string, part: PartId, student: string | null) =>
  check(await db.rpc('research_set_part_lead', { p_team: team, p_part: part, p_application: student }));
export const placeStudent = async (student: string, group: string | null, team: number | null) =>
  check(await db.rpc('research_place_student', { p_application: student, p_group: group, p_team_no: team }));

export interface SchoolGroup { id: string; name: string; leader_name: string | null; leader_email: string | null; group_url: string | null }
export interface SchoolStudent { id: string; name: string; school: string | null; grade: string | null; region: string | null; group_id: string | null; team_no: number | null; permission: boolean; committed: boolean; missed: number }
export const schoolAdmin = async (roundId: string) =>
  check<{ week: number; groups: SchoolGroup[]; students: SchoolStudent[] } | null>(await db.rpc('research_school_admin', { p_round: roundId }));
export const saveGroup = async (roundId: string, g: Omit<SchoolGroup, 'id'> & { id?: string }) => {
  const { id, ...row } = g;
  return check(id ? await db.from('research_groups').update(row).eq('id', id) : await db.from('research_groups').insert({ ...row, round_id: roundId }));
};
export const deleteGroup = async (id: string) => check(await db.from('research_groups').delete().eq('id', id));

export const listSessions = async (roundId: string) =>
  check<SchoolSession[]>(await db.from('research_sessions').select('week, starts_at, place, join_url, recording_url, slides_url').eq('round_id', roundId).order('week'));
export const saveSessions = async (roundId: string, rows: SchoolSession[]) =>
  check(await db.from('research_sessions').upsert(rows.map(r => ({ ...r, round_id: roundId }))));
export const listFiles = async (roundId: string) =>
  check<{ files: SchoolFile[] } | null>(await db.from('research_rounds').select('files').eq('round_id', roundId).maybeSingle())?.files ?? [];
export const saveFiles = async (roundId: string, files: SchoolFile[]) =>
  check(await db.from('research_rounds').upsert({ round_id: roundId, files, updated_at: new Date().toISOString() }));
