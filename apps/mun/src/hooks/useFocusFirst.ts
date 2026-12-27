import { useEffect, useRef } from 'react';

/** For a heading that opens in place of the page (a form, a detail view): it takes the focus, so the keyboard and screen readers start there. Give it tabIndex={-1}. */
export function useFocusFirst<T extends HTMLElement = HTMLHeadingElement>() {
  const ref = useRef<T>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return ref;
}
