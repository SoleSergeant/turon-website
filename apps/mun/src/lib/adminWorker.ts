/** The two notification workers: Turon Admin's (admin.turon.one) and the media tasks' (team.turon.one). */
export const ADMIN_WORKER = '/admin-sw.js';
export const TASKS_WORKER = '/tasks-sw.js';

/** Every other worker is unregistered (src/main.tsx). */
export function isOurWorker(scriptURL: string): boolean {
  try {
    const u = new URL(scriptURL);
    return (u.hostname.startsWith('admin.') && u.pathname === ADMIN_WORKER) || (u.hostname.startsWith('team.') && u.pathname === TASKS_WORKER);
  } catch { return false; }
}
