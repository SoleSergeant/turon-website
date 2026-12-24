import { useEffect, useRef } from 'react';

let sheets = 0;
const marked = () => !!(window.history.state as { sheet?: boolean } | null)?.sheet;

/**
 * For a record that covers the whole screen: the phone's Back closes it instead of leaving the page.
 * Opening adds one step to the history; closing with a button takes it away again.
 */
export function useBackCloses(close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    sheets++;
    if (!marked()) window.history.pushState({ ...window.history.state, sheet: true }, '');
    const onPop = () => {
      if (marked()) return;
      // Leaving a text field is what saves a note.
      (document.activeElement as HTMLElement | null)?.blur?.();
      latest.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      sheets--;
      window.removeEventListener('popstate', onPop);
      // Later, so moving to the next person (close + open) keeps the step.
      setTimeout(() => { if (!sheets && marked()) window.history.back(); });
    };
  }, []);
}
