import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia('(max-width: 767px)');
const subscribe = (f: () => void) => {
  const q = query();
  q.addEventListener('change', f);
  return () => q.removeEventListener('change', f);
};

/** Narrower than 768px: lists show cards instead of tables. */
export const usePhone = () => useSyncExternalStore(subscribe, () => query().matches);
