import { useCallback, useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

interface Committee {
  id: string;
  name: string;
  abbreviation?: string;
  description: string;
  topics: string[];
  image_url?: string;
  imageUrl?: string;
  chair?: string;
  co_chair?: string;
  chairs?: string[];
  is_active?: boolean;
  created_at: string;
}

const transform = (committee: any) => {
  const nameMatch = committee.name?.match(/^(.+?)\s*\(([^)]+)\)$/);
  return {
    ...committee,
    name: nameMatch ? nameMatch[1].trim() : committee.name,
    abbreviation: nameMatch ? nameMatch[2] : committee.abbreviation,
    imageUrl: committee.image_url || undefined,
    chairs: [committee.chair, committee.co_chair].filter(Boolean),
  };
};

/** Active committees from the database. `failed` is not the same as "none": say which. */
export const useCommittees = () => {
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const done = (ok: boolean, rows: any[] = []) => {
      if (cancelled) return;
      if (ok) setCommittees(rows.map(transform));
      setFailed(!ok);
      setLoading(false);
    };
    supabase
      .from('committees')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .then(({ data, error }) => done(!error && !!data, data ?? []), () => done(false));
    return () => { cancelled = true; };
  }, [round]);

  const refresh = useCallback(() => setRound(n => n + 1), []);
  return { committees, loading, failed, refresh };
};
