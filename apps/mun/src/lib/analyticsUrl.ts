/**
 * The address Vercel Web Analytics may record for a page view, or null to record nothing.
 * Admin and chair pages and the media team's tasks aren't counted. Certificate, service-record and parent-permission codes, and everything
 * after "?" or "#" (sign-in tokens, return addresses) except utm_ tags, never leave the browser.
 */
export function analyticsUrl(address: string): string | null {
  const url = new URL(address);
  if (/^(admin|chair)\./i.test(url.hostname)) return null;
  if (/^(\/team)?\/(admin|tasks)(\/|$)/.test(url.pathname)) return null;
  url.pathname = url.pathname.replace(/\/verify\/.+$/, '/verify/[code]').replace(/\/parent\/(?!example$).+$/, '/parent/[code]');
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (!key.startsWith('utm_')) url.searchParams.delete(key);
  }
  return url.toString();
}
