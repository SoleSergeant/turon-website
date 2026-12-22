import type { Membership } from './adminNav';

export type TwoStepScreen = 'pass' | 'code' | 'setup';

/** What an admin sees after signing in. A phone that is set up is always asked for. */
export function twoStepScreen({ hasFactor, passed, memberships, later }: {
  hasFactor: boolean; passed: boolean; memberships: Membership[]; later: boolean;
}): TwoStepScreen {
  if (hasFactor) return passed ? 'pass' : 'code';
  const senior = memberships.some(m => m.role === 'owner' || m.role === 'lead');
  return senior && !later ? 'setup' : 'pass';
}
