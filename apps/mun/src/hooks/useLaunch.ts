import { useContent } from '@/content/store';

/**
 * Whether a project hidden until launch is launched yet (Admin → Website text → Project launch).
 * Until the saved setting loads this says "not launched", so a hidden name never flashes up.
 */
export function useLaunched(project: 'vibe' | 'research'): boolean {
  return useContent('launch')[project] === 'launched';
}
