/**
 * Media tasks: reading and saving (migration 091, Edge Function media-drive).
 * Shared with the Android app: no browser-only code here. Files and uploads are in media.ts.
 */
import { supabase } from '@/integrations/supabase/client';
import type { MediaFile, MediaLevel, MediaTask } from '@/lib/mediaRules';

// The generated Supabase types don't include migration 091.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** `code`: drive | full | incomplete | restart | large | retry (functions/media-drive/core.ts). */
export class MediaError extends Error { code?: string; constructor(message: string, code?: string) { super(message); this.name = 'MediaError'; this.code = code; } }

export const NO_NET = 'No connection. Check your internet and try again.';
async function rpc<T = void>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new MediaError(/fetch|network|load failed/i.test(error.message) ? NO_NET : error.message);
  return data as T;
}
async function read<T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new MediaError(NO_NET);
  return data as T;
}

/** One request to media-drive, with its own words for what went wrong. */
export async function drive<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('media-drive', { body: { action, ...body } });
  if (!error) return data as T;
  if (error.name === 'FunctionsFetchError') throw new MediaError(NO_NET);
  const answer = await (error.context as Response | undefined)?.json?.().catch(() => null);
  throw new MediaError(answer?.error || 'Something went wrong. Try again in a minute.', answer?.code);
}

// ── Reading ──
export interface Me { level: MediaLevel; id: string | null }
export async function fetchMe(): Promise<Me | null> {
  const [level, id] = await Promise.all([rpc<MediaLevel | null>('media_level'), rpc<string | null>('media_me')]);
  return level ? { level, id } : null;
}
const FILE = 'id, name, mime, size, drive_id, part, done_at';
/** Every task, or only the open ones. */
export async function fetchTasks(openOnly = false): Promise<MediaTask[]> {
  const all = db.from('media_tasks').select(`id, title, brief, project, assignee, deadline, status, caption, given_by, created_at, approved_at,
    person:media_people(name), versions:media_versions(id, n, note, made_by, submitted_at, review, comment, reviewed_by, files:media_files(${FILE}))`).order('created_at', { ascending: false });
  const rows = await read<MediaTask[]>(openOnly ? all.in('status', ['todo', 'submitted', 'changes']) : all);
  rows.forEach(t => { t.versions.sort((a, b) => b.n - a.n); t.versions.forEach(v => v.files.sort((a, b) => a.part - b.part)); });
  return rows;
}
/** Work waiting for a review, by the time it was sent. */
export const fetchWaiting = async () => (await read<{ submitted_at: string }[]>(
  db.from('media_versions').select('submitted_at, task:media_tasks!inner(status)').eq('task.status', 'submitted').is('review', null))).map(v => ({ created_at: v.submitted_at }));
/** Files already in Drive from an earlier visit to the Submit page, not sent yet. */
export const fetchPending = (task: string, me: string) =>
  read<MediaFile[]>(db.from('media_files').select(FILE).eq('task_id', task).eq('uploaded_by', me).is('version_id', null).not('done_at', 'is', null).order('part'));
export interface Person { id: string; email: string; name: string; level: Exclude<MediaLevel, 'owner'>; open_tasks: number }
export const fetchPeople = () => rpc<Person[]>('media_people_list');
export interface Notice { id: number; kind: string; task_id: string | null; title: string; body: string; created_at: string; read_at: string | null }
export const fetchNotices = () => read<Notice[]>(db.from('media_notices').select('id, kind, task_id, title, body, created_at, read_at').order('id', { ascending: false }).limit(50));
export const readNotices = () => rpc('media_read_notices');

export async function fetchThumbs(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data } = await supabase.storage.from('media-previews').createSignedUrls(ids.map(id => `${id}.jpg`), 3600);
  return Object.fromEntries((data ?? []).filter(d => d.signedUrl && !d.error && d.path).map(d => [d.path!.replace(/\.jpg$/, ''), d.signedUrl!]));
}

// ── Saving ──
export interface TaskInput { title: string; brief: string; project: string; assignee: string; deadline: string }
export const saveTask = (id: string | null, t: TaskInput) =>
  rpc<string>('media_save_task', { p_id: id, p_title: t.title, p_brief: t.brief, p_project: t.project || null, p_assignee: t.assignee || null, p_deadline: t.deadline || null });
export const cancelTask = (id: string) => rpc('media_cancel_task', { p_id: id });
export async function deleteTask(t: MediaTask) {
  const previews = t.versions.flatMap(v => v.files.map(f => `${f.id}.jpg`));
  if (previews.length) await supabase.storage.from('media-previews').remove(previews); // while their rows still allow it
  await rpc('media_delete_task', { p_id: t.id });
}
export const submitWork = (task: string, files: string[], note: string) => rpc('media_submit', { p_task: task, p_files: files, p_note: note });
export const reviewWork = (task: string, version: number, ok: boolean, comment: string) => rpc('media_review', { p_task: task, p_version: version, p_ok: ok, p_comment: comment });
export const saveCaption = (task: string, caption: string) => drive<{ drive: boolean }>('caption', { task, caption });
/** Deletes the older versions of approved work. */
export const cleanVersions = () => drive('clean');
export const savePerson = (p: Pick<Person, 'email' | 'name' | 'level'> & { id: string | null }) =>
  rpc<string>('media_save_person', { p_id: p.id, p_email: p.email, p_name: p.name, p_level: p.level });
export const removePerson = (id: string) => rpc('media_remove_person', { p_id: id });

// ── Google Drive ──
export interface DriveStatus { configured: boolean; state: 'off' | 'ok' | 'full' | 'broken'; account?: string; used?: number; limit?: number | null; failed?: string[] }
export const driveStatus = () => drive<DriveStatus>('status');
export const driveConnect = (state: string) => drive<{ url: string }>('connect', { state });
export const driveConnected = (code: string) => drive<DriveStatus>('connected', { code });
export const driveDisconnect = () => drive<DriveStatus>('disconnect');
/** Gives the people on the list view access to the folder and takes it from everyone else. */
export const driveShare = () => drive<{ failed: string[] }>('share');
