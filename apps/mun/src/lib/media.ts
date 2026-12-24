/** Media tasks: reading, saving and files (migration 091, Edge Function media-drive). */
import { supabase } from '@/integrations/supabase/client';
import { uploadFile, UploadExpired, xhrSend } from '@/lib/mediaUpload';
import type { MediaFile, MediaLevel, MediaTask } from '@/lib/mediaRules';

// The generated Supabase types don't include migration 091.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/media-drive`;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

/** `code`: drive | full | incomplete | restart | large | retry (functions/media-drive/core.ts). */
export class MediaError extends Error { code?: string; constructor(message: string, code?: string) { super(message); this.name = 'MediaError'; this.code = code; } }

const NO_NET = 'No connection. Check your internet and try again.';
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

const headers = async () => {
  const { data } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token ?? ''}`, apikey: KEY };
};
async function drive<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(FN, { method: 'POST', headers: { ...(await headers()), 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) });
  } catch { throw new MediaError(NO_NET); }
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new MediaError(answer.error || 'Something went wrong. Try again in a minute.', answer.code);
  return answer as T;
}

// ── Reading ──
export interface Me { level: MediaLevel; id: string | null }
export async function fetchMe(): Promise<Me | null> {
  const [level, id] = await Promise.all([rpc<MediaLevel | null>('media_level'), rpc<string | null>('media_me')]);
  return level ? { level, id } : null;
}
const FILE = 'id, name, mime, size, drive_id, part, done_at';
export async function fetchTasks(): Promise<MediaTask[]> {
  const rows = await read<MediaTask[]>(db.from('media_tasks').select(`id, title, brief, project, assignee, deadline, status, caption, given_by, created_at, approved_at,
    person:media_people(name), versions:media_versions(id, n, note, made_by, submitted_at, review, comment, reviewed_by, files:media_files(${FILE}))`).order('created_at', { ascending: false }));
  rows.forEach(t => { t.versions.sort((a, b) => b.n - a.n); t.versions.forEach(v => v.files.sort((a, b) => a.part - b.part)); });
  return rows;
}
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
  return Object.fromEntries((data ?? []).filter(d => d.signedUrl && !d.error && d.path).map(d => [d.path!.replace(/\.jpg$/, ''), d.signedUrl]));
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

// ── Files ──
/** Waits, and then on until the page is in front and online: iPhones pause pages in the background. */
const wait = async (ms: number) => {
  await new Promise(r => setTimeout(r, ms));
  while (document.hidden || !navigator.onLine) {
    await new Promise<void>(r => {
      const go = () => { document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); r(); };
      document.addEventListener('visibilitychange', go);
      window.addEventListener('online', go);
    });
  }
};

/** Puts one file into Drive. `onId` gives its row as soon as there is one. */
export async function sendToDrive(task: string, file: File, mime: string, o: { onId: (id: string) => void; onProgress: (part: number) => void; signal: AbortSignal }): Promise<string> {
  for (let turn = 0; ; turn++) {
    const { file: id, url, resumed } = await drive<{ file: string; url: string; resumed: boolean }>('start', { task, name: file.name, mime, size: file.size, restart: turn > 0 });
    o.signal.throwIfAborted();
    o.onId(id);
    try {
      await uploadFile({
        blob: file, resumed, wait, signal: o.signal, onProgress: o.onProgress,
        direct: xhrSend('PUT', url, () => ({}), 'Content-Range', x => ({ status: x.status, range: x.status === 308 ? x.getResponseHeader('Range') : null })),
        relay: xhrSend('PUT', `${FN}?file=${id}`, headers, 'X-Content-Range', x => {
          const a = JSON.parse(x.responseText || '{}');
          if (a.code === 'restart') throw new UploadExpired();
          if (x.status !== 200) throw new Error('relay');
          return a;
        }),
      });
      await drive('finish', { file: id });
      return id;
    } catch (e) {
      const again = e instanceof UploadExpired || (e instanceof MediaError && (e.code === 'restart' || e.code === 'incomplete'));
      if (!again || turn >= 2) throw e;
    }
  }
}
export const discardFile = (id: string) => drive('discard', { file: id });

export async function fetchOriginal(f: Pick<MediaFile, 'id' | 'name' | 'mime'>, name: string): Promise<File> {
  let res: Response;
  try { res = await fetch(`${FN}?file=${f.id}`, { headers: await headers() }); } catch { throw new MediaError(NO_NET); }
  if (!res.ok) { const a = await res.json().catch(() => ({})); throw new MediaError(a.error || 'Could not download the file.', a.code); }
  return new File([await res.blob()], name, { type: f.mime });
}

/** A small picture of a photo or of a video's start, under 200 KB; null when the browser can't read the file. */
export async function makePreview(file: File, mime: string): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    let source: CanvasImageSource, w: number, h: number;
    if (mime.startsWith('video/')) {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
      await new Promise<void>((ok, no) => {
        const timer = setTimeout(() => no(new Error('slow')), 10_000);
        v.onerror = () => { clearTimeout(timer); no(new Error('unreadable')); };
        v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
        v.onseeked = () => { clearTimeout(timer); ok(); };
        v.load();
      });
      source = v; w = v.videoWidth; h = v.videoHeight;
    } else {
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img; w = img.naturalWidth; h = img.naturalHeight;
    }
    for (const max of [960, 640, 400]) {
      const k = Math.min(1, max / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.8));
      if (blob && blob.size < 200 * 1024) return blob;
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
/** Without it the page shows a plain tile, so a failure is no problem. */
export const savePreview = (id: string, picture: Blob) =>
  supabase.storage.from('media-previews').upload(`${id}.jpg`, picture, { contentType: 'image/jpeg' }).catch(() => {});
