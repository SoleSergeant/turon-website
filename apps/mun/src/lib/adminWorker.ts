/** Turon Admin's notification worker, only ever on admin.turon.one. */
export const ADMIN_WORKER = '/admin-sw.js';

export function isAdminWorker(scriptURL: string): boolean {
  try {
    const u = new URL(scriptURL);
    return u.hostname.startsWith('admin.') && u.pathname === ADMIN_WORKER;
  } catch { return false; }
}
