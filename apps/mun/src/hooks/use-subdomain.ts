import { useMemo } from 'react';
import { isPreviewHost, previewBase } from '@/lib/previewPath';

export type Subdomain = 'admin' | 'chair' | 'debate' | 'vibe' | 'research' | 'team' | 'none';

export const useSubdomain = (): Subdomain => {
  return useMemo(() => {
    const hostname = window.location.hostname;
    
    // For local development, treat localhost as 'none' 
    // but allow forced subdomain via query param for testing
    // Legacy overrides are remembered for this browser tab. The /mun and
    // /team preview prefixes identify their sites without tab state.
    const urlParams = new URLSearchParams(window.location.search);
    const allowed = ['admin', 'chair', 'debate', 'vibe', 'research', 'team'];
    let forcedSubdomain = urlParams.get('subdomain');
    const base = previewBase();
    try {
      if (forcedSubdomain === 'none') sessionStorage.removeItem('forced-subdomain');
      else if (!base && forcedSubdomain && allowed.includes(forcedSubdomain)) sessionStorage.setItem('forced-subdomain', forcedSubdomain);
      else if (!base) forcedSubdomain = sessionStorage.getItem('forced-subdomain');
    } catch { /* storage blocked */ }
    if (base) return base === '/team' ? 'team' : 'none';
    if (forcedSubdomain === 'team' && isPreviewHost(hostname)) forcedSubdomain = null;
    if (forcedSubdomain && allowed.includes(forcedSubdomain)) {
      return forcedSubdomain as Subdomain;
    }

    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'none';
    }

    if (hostname.startsWith('admin.')) {
      return 'admin';
    }
    
    if (hostname.startsWith('chair.')) {
      return 'chair';
    }

    // Turon Debate — debat.turonmun.com / debat.turon.one (debate.* works too)
    if (hostname.startsWith('debat.') || hostname.startsWith('debate.')) {
      return 'debate';
    }

    // Vibe Turon — vibe.turon.one
    if (hostname.startsWith('vibe.')) {
      return 'vibe';
    }

    // Turon Research — research.turon.one: the site itself is static (apps/research);
    // only /apply and the sign-in return pages reach this app (middleware.js).
    if (hostname.startsWith('research.')) {
      return 'research';
    }

    // Turon team page — team.turon.one (its admin is team.turon.one/admin)
    if (hostname.startsWith('team.')) {
      return 'team';
    }

    return 'none';
  }, []);
};
