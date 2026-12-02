import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type PublicPages = { schedule: boolean; awards: boolean };

const NONE: PublicPages = { schedule: false, awards: false };

async function has(query: PromiseLike<{ count: number | null; error: unknown }>) {
  const { count, error } = await query;
  return !error && (count ?? 0) > 0;
}

/**
 * Which optional public pages have something to show. The menus and footer
 * hide Schedule and Awards until they do (Resources always has its
 * external links, so it stays), so visitors never
 * land on an empty page. Hidden while loading; one cached check per visit.
 */
export function usePublicPages(): PublicPages {
  const { data } = useQuery({
    queryKey: ['public-pages'],
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<PublicPages> => {
      const [schedule, awards] = await Promise.all([
        has(supabase.from('schedule_events').select('id', { count: 'exact', head: true })),
        supabase.from('award_settings').select('published').eq('id', 1).maybeSingle()
          .then(({ data }) => !!data?.published),
      ]);
      return { schedule, awards };
    },
  });
  return data ?? NONE;
}
