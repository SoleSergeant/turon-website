/**
 * "View as": an owner previews the admin panel as another level (e.g. a
 * Turon Debate judge). The menu, page access and buttons follow that level;
 * the database still answers as the owner, so the preview is read-only:
 * every write is stopped in the browser before it leaves (see `isWrite` and
 * the fetch wrapper in integrations/supabase/client.ts).
 *
 * Kept per browser tab (sessionStorage), so it survives reloads in that tab
 * only; signing out ends it. Pure helpers are tested in tests/adminPreview.test.ts.
 */
import { PROJECT_LEVELS, type Level, type Membership, type ProjectId } from './adminNav.ts';

export interface Preview { project: ProjectId; role: Level }

export const PREVIEW_KEY = 'admin-view-as';
export const PREVIEW_BLOCKED = 'Preview: not saved. Exit the preview to make changes.';
/** Fired on window when the preview stops a write. */
export const PREVIEW_BLOCKED_EVENT = 'admin-preview-blocked';
/** Fired on window after any successful write, so counts refresh. */
export const DATA_CHANGED_EVENT = 'admin-data-changed';

/** Functions the admin panel calls only to read. Everything else sent with POST counts as a write. */
export const READ_RPCS = new Set([
  'my_memberships', 'list_admin_memberships', 'search_users_for_admin', 'program_checkin_list',
  'my_program_applications', 'my_debate_assignment', 'form_approved_count', 'debate_side_stats',
  'debate_roster', 'debate_public_results', 'debate_checkin_list', 'verify_certificate',
  'site_content_editors', 'mun_checkin_list', 'mun_application_stats', 'email_allowance_left',
  'push_public_key', 'research_school_admin',
]);

export function isValidPreview(p: unknown): p is Preview {
  if (!p || typeof p !== 'object') return false;
  const { project, role } = p as Record<string, unknown>;
  if (typeof project !== 'string' || typeof role !== 'string' || project === 'all' || project === 'team') return false;
  return (PROJECT_LEVELS[project as ProjectId] ?? []).includes(role as Level);
}

/**
 * True for requests that change something: table writes, functions that
 * aren't on the read list, Edge Functions, file uploads and account changes.
 * Reads (GET/HEAD) and sign-in/token refresh/sign-out are never writes.
 */
export function isWrite(method: string, url: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  let path: string;
  try { path = new URL(url, 'http://x').pathname; } catch { return true; }
  if (path.includes('/rest/v1/rpc/')) {
    const fn = path.split('/rest/v1/rpc/')[1]?.split('/')[0] ?? '';
    return !READ_RPCS.has(fn);
  }
  if (path.includes('/rest/v1/')) return true;
  if (path.includes('/functions/v1/')) return true;
  if (path.includes('/storage/v1/')) return true;
  if (path.endsWith('/auth/v1/user')) return true; // email/password changes
  return false;
}

/** Table/function writes (not uploads or Edge Functions): the ones that change counts. */
export const isDataWrite = (method: string, url: string) => isWrite(method, url) && url.includes('/rest/v1/');

export function readPreview(): Preview | null {
  try {
    const raw = sessionStorage.getItem(PREVIEW_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return isValidPreview(p) ? { project: p.project, role: p.role } : null;
  } catch { return null; }
}

export const isPreviewing = () => readPreview() !== null;

export function startPreview(p: Preview) {
  try { sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(p)); } catch { /* private mode: no preview */ }
}

export function stopPreview() {
  try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* nothing stored */ }
}

/** The memberships the panel should use: the preview's level, only for a real owner. */
export function effectiveMemberships(real: Membership[], preview: Preview | null): Membership[] {
  const owner = real.some(m => m.project === 'all' && m.role === 'owner');
  return owner && preview ? [{ project: preview.project, role: preview.role }] : real;
}
