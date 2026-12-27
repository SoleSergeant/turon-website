import { useEffect, useRef } from 'react';

/**
 * For a row or table that scrolls sideways: marks the sides where there is more
 * (`data-more-left`, `data-more-right`; `.scroll-edges` in index.css fades them), and keeps the
 * current tab in view. `at` = what changes when another tab is current.
 */
export function useScrollEdges<T extends HTMLElement>(at?: unknown) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mark = () => {
      const left = Math.abs(el.scrollLeft);
      el.toggleAttribute('data-more-left', left > 2);
      el.toggleAttribute('data-more-right', left + el.clientWidth < el.scrollWidth - 2);
    };
    mark();
    el.addEventListener('scroll', mark, { passive: true });
    const size = new ResizeObserver(mark);
    size.observe(el);
    for (const child of Array.from(el.children)) size.observe(child);
    return () => { el.removeEventListener('scroll', mark); size.disconnect(); };
  }, [at]);

  useEffect(() => {
    const el = ref.current;
    const tab = el?.querySelector<HTMLElement>('[aria-current="page"], [role="tab"][aria-selected="true"]');
    // Only sideways: scrollIntoView could move the page too.
    if (el && tab) el.scrollLeft += tab.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - tab.offsetWidth) / 2;
  }, [at]);

  return ref;
}
