import { useSubdomain } from '@/hooks/use-subdomain';

/**
 * Turon Research: the public pages are static (scripts/research-pages.mjs); this app serves
 * apply, me ("My paper" and its pages), group (a group leader's page), help and parent/CODE. They sit at the root of research.turon.one and
 * under /research/ on the app host and preview addresses.
 */
export function useResearchPaths() {
  const base = useSubdomain() === 'research' ? '' : '/research';
  const at = (page: string) => `${base}/${page}`;
  return { at, home: at(''), apply: at('apply'), me: at('me'), help: at('help'), group: at('group'), files: at('me/files'), print: at('me/paper'), write: (part: string) => at(`me/write/${part}`) };
}
