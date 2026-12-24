/** Media tasks: types and rules without the database, so Node can test them (tests/mediaRules.test.ts). */
export type MediaLevel = 'owner' | 'head' | 'director' | 'member';
export type MediaStatus = 'todo' | 'submitted' | 'changes' | 'approved' | 'cancelled';
export type MediaProject = 'turon' | 'mun' | 'debate' | 'vibe' | 'research';

export interface MediaFile { id: string; name: string; mime: string; size: number; drive_id: string | null; part: number; done_at: string | null }
export interface MediaVersion { id: string; n: number; note: string; made_by: string; submitted_at: string; review: 'approved' | 'changes' | null; comment: string; reviewed_by: string | null; files: MediaFile[] }
export interface MediaTask {
  id: string; title: string; brief: string; project: MediaProject; assignee: string; deadline: string; status: MediaStatus; caption: string;
  given_by: string; created_at: string; approved_at: string | null; person: { name: string } | null; versions: MediaVersion[];
}

/** Same names as the Drive folders (functions/media-drive/core.ts; a test compares them). */
export const PROJECTS: Record<MediaProject, { name: string; colour: string }> = {
  turon: { name: 'All of Turon', colour: '#013399' },
  mun: { name: 'TuronMUN', colour: '#001644' },
  debate: { name: 'Turon Debate', colour: '#800032' },
  vibe: { name: 'Vibe Turon', colour: '#6741D9' },
  research: { name: 'Turon Research', colour: '#0B7285' },
};
export const LEVELS: Record<Exclude<MediaLevel, 'owner'>, string> = { member: 'Member', head: 'Head of Media', director: 'Director of Media' };

/** Up to this size a file downloads inside the page; larger ones open in Drive (RELAY_MAX in core.ts). */
export const DOWNLOAD_MAX = 20 * 1024 * 1024;

export const manages = (level: MediaLevel) => level !== 'member';
export const driveView = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
export const driveDownload = (id: string) => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;

/** Today in Tashkent, "2026-12-24". */
export const today = (now = new Date()) => new Date(now.getTime() + 5 * 3_600_000).toISOString().slice(0, 10); // always UTC+5
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
/** "Sat 26 December"; with the year when it isn't this one. */
export function dayText(day: string, now = today()) {
  const d = noon(day);
  const text = `${d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`;
  return day.slice(0, 4) === now.slice(0, 4) ? text : `${text} ${day.slice(0, 4)}`;
}
/** "Due today", "Due tomorrow", "Was due Fri 18 December", "Due Sat 26 December". */
export function dueText(day: string, now = today()) {
  const days = Math.round((noon(day).getTime() - noon(now).getTime()) / 86_400_000);
  if (days < 0) return `Was due ${dayText(day, now)}`;
  return days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due ${dayText(day, now)}`;
}
export const isLate = (t: Pick<MediaTask, 'deadline' | 'status'>, now = today()) => (t.status === 'todo' || t.status === 'changes') && t.deadline < now;

export function sizeText(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return mb < 1000 ? `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}

export function statusText(status: MediaStatus, manager: boolean) {
  return { todo: 'To do', submitted: manager ? 'Ready to review' : 'Waiting for review', changes: 'Changes needed', approved: 'Approved', cancelled: 'Cancelled' }[status];
}

/** The Tasks page: what waits for this person first, nearest deadline first. */
export function openGroups(tasks: MediaTask[], level: MediaLevel, me: string | null) {
  const manager = manages(level);
  const mine = tasks.filter(t => manager || t.assignee === me);
  const by = (status: MediaStatus) => mine.filter(t => t.status === status).sort((a, b) => a.deadline.localeCompare(b.deadline) || a.title.localeCompare(b.title));
  const groups = [
    { title: 'Changes needed', tasks: by('changes') },
    { title: 'To do', tasks: by('todo') },
  ];
  const sent = { title: manager ? 'Needs your review' : 'Waiting for review', tasks: by('submitted') };
  return (manager ? [sent, ...groups] : [...groups, sent]).filter(g => g.tasks.length > 0);
}

export function archive(tasks: MediaTask[], search: string, project: MediaProject | '') {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return tasks
    .filter(t => t.status === 'approved' && (!project || t.project === project))
    .filter(t => { const text = `${t.title} ${t.caption}`.toLowerCase(); return words.every(w => text.includes(w)); })
    .sort((a, b) => (b.approved_at ?? '').localeCompare(a.approved_at ?? ''));
}

export const latest = (t: MediaTask): MediaVersion | null => t.versions.reduce<MediaVersion | null>((a, v) => (!a || v.n > a.n ? v : a), null);

/** iPhones sometimes leave the type empty. */
export function fileType(file: { name: string; type: string }) {
  if (/^(video|image)\//.test(file.type)) return file.type.toLowerCase();
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase() ?? '';
  return ({ mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/x-m4v', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp' } as Record<string, string>)[ext] ?? '';
}
