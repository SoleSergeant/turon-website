import { useMemo } from 'react';
import { seasonsData } from '@/data/seasonsData';
import { useContent } from './store';
import type { PastSeason } from './sections';

/** All past seasons, in the order set in Admin → Site content → Seasons. */
export function usePastSeasons(): PastSeason[] {
  const { seasons } = useContent('past_seasons') as { seasons: PastSeason[] };
  return useMemo(() => seasons.map(s => ({ ...s, date: dayFirst(s.date) })), [seasons]);
}

/** "March 29, 2026" (how older seasons were saved) → "29 March 2026", like every other date. */
const dayFirst = (date: string) => (date ?? '').replace(/\b([A-Z][a-z]+) (\d{1,2}), (\d{4})/g, '$2 $1 $3');

/**
 * One season by its internal ID (e.g. "season3"). Falls back to the built-in
 * data so a legacy page still renders if an admin renames or removes it.
 */
export function usePastSeason(id: string): PastSeason {
  const seasons = usePastSeasons();
  const found = seasons.find(s => s.id === id);
  if (found) return found;
  const builtIn = seasonsData.find(s => s.id === id) ?? seasonsData[0];
  return { ...builtIn, menu_label: builtIn.title, show_in_menu: false };
}

/** Last segment of a season's address, e.g. "/seasons/camu" → "camu". */
export const seasonSlug = (route: string) => (route || '').replace(/\/+$/, '').split('/').pop() || '';

/** Season photo URLs may be site paths ("seasons/x/1.jpg") or uploaded URLs. */
export const photoSrc = (url: string | undefined) =>
  !url ? '' : /^(https?:)?\/\//.test(url) || url.startsWith('/') ? url : `/${url}`;

/** The site's own season photos have a 720px copy beside them (1.jpg → 1-720.webp): enough for the photo grid. */
export const photoSet = (url: string | undefined) => {
  const src = photoSrc(url);
  return src.startsWith('/seasons/') ? encodeURI(`${src.replace(/\.\w+$/, '')}-720.webp`) + ` 720w, ${encodeURI(src)} 1600w` : undefined;
};
