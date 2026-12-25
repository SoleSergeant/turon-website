import { useSyncExternalStore } from 'react';

const media = (text: string) => {
  const query = () => window.matchMedia(text);
  const subscribe = (f: () => void) => {
    const q = query();
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  };
  return () => useSyncExternalStore(subscribe, () => query().matches);
};

/** Narrower than 768px: lists show cards instead of tables. */
export const usePhone = media('(max-width: 767px)');
/** Laptop width, the same as Tailwind's `lg`. */
export const useWide = media('(min-width: 1024px)');
