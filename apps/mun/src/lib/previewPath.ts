const PREVIEW_HOST = /^turon-website(-[a-z0-9-]+)?\.vercel\.app$/i;
export const isPreviewHost = (hostname: string) => PREVIEW_HOST.test(hostname);

export function previewBase(location: Location = window.location): '/mun' | '/team' | '' {
  if (!isPreviewHost(location.hostname)) return '';
  if (/^\/team(?:\/|$)/i.test(location.pathname)) return '/team';
  if (!/^\/mun(?:\/|$)/i.test(location.pathname)) return '';

  // Keep the existing query-string entry points for the other apps.
  const subdomain = new URLSearchParams(location.search).get('subdomain');
  if (/^\/mun\/?$/i.test(location.pathname) &&
      ['admin', 'chair', 'debate', 'vibe', 'research'].includes(subdomain ?? '')) return '';
  return '/mun';
}
