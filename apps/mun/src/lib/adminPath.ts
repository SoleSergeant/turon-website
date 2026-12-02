/**
 * Builds an admin-panel link. On the real admin.* subdomain paths are used
 * as-is; anywhere else (localhost, previews) the admin route tree is
 * selected with ?subdomain=admin, so it has to be carried on every link.
 * team.turon.one/admin reuses some admin pages: their links go to its own paths.
 */
export const isAdminHost = () => window.location.hostname.startsWith('admin.');

const isTeamSite = () => {
  if (window.location.hostname.startsWith('team.')) return true;
  try { return sessionStorage.getItem('forced-subdomain') === 'team'; } catch { return false; }
};

/** Admin paths of the shared pages → their place under team.turon.one/admin. */
const TEAM_PATHS: Record<string, string> = {
  '/team/applications': '/admin',
  '/team/round': '/admin/form',
  '/team': '/admin/people',
};

export const adminPath = (path: string) => {
  if (isTeamSite()) return TEAM_PATHS[path] ?? '/admin';
  if (isAdminHost()) return path;
  return `${path}${path.includes('?') ? '&' : '?'}subdomain=admin`;
};
