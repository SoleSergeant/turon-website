import { useSubdomain } from '@/hooks/use-subdomain';

/**
 * Turon Research: the site itself is static (apps/research). Only /apply is
 * this app: research.turon.one/apply, or /research/apply on the app host and
 * preview addresses. The static site is at "/" on research.turon.one and at
 * /research/ elsewhere.
 */
export function useResearchPaths() {
  const onHost = useSubdomain() === 'research';
  return { apply: onHost ? '/apply' : '/research/apply', home: onHost ? '/' : '/research/' };
}
