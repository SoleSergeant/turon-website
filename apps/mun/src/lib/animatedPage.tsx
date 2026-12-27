import { lazy, type ComponentType } from 'react';

/**
 * `lazy()` for a page that uses framer-motion: the library comes with the page, not with every
 * visit, and the page follows the visitor's "reduce motion" setting. tests/motion.test.ts says
 * which pages need it.
 */
export function animatedPage(load: () => Promise<{ default: ComponentType }>) {
  return lazy(async () => {
    const [{ default: Page }, { default: CalmMotion }] = await Promise.all([load(), import('@/components/CalmMotion')]);
    return { default: () => <CalmMotion><Page /></CalmMotion> };
  });
}
