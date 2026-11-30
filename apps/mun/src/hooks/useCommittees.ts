import { useState, useEffect } from 'react';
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

const STATIC_FALLBACK: Committee[] = [
  {
    id: 'static-1',
    name: 'United Nations General Assembly',
    abbreviation: 'UNGA',
    description: 'The main forum for international discussions, where all UN member states collaborate to address global issues.',
    topics: ['Global Refugee Crisis', 'Humanitarian Aid'],
    imageUrl: '/images/committees/unga.png',
    chairs: [],
    created_at: '',
  },
  {
    id: 'static-2',
    name: 'World Trade Organization',
    abbreviation: 'WTO',
    description: 'Oversees global trade rules, ensuring stability and fairness in international markets.',
    topics: ['Trade Wars', 'Economic Sanctions'],
    imageUrl: '/images/committees/wto.jpg',
    chairs: [],
    created_at: '',
  },
  {
    id: 'static-3',
    name: 'Economic and Social Council',
    abbreviation: 'ECOSOC',
    description: 'ECOSOC coordinates the work of the 14 UN specialized agencies, functional commissions and regional commissions.',
    topics: ['Sustainable Development Goals', 'Digital Economy'],
    imageUrl: '/images/committees/ecosoc.avif',
    chairs: [],
    created_at: '',
  },
  {
    id: 'static-4',
    name: 'Human Rights Council',
    abbreviation: 'HRC',
    description: 'Responsible for promoting and protecting human rights worldwide and addressing violations.',
    topics: ['Modern Slavery', 'Global Supply Chain'],
    imageUrl: '/images/committees/HRC.png',
    chairs: [],
    created_at: '',
  },
];

const transform = (committee: any) => {
  const nameMatch = committee.name?.match(/^(.+?)\s*\(([^)]+)\)$/);
  return {
    ...committee,
    name: nameMatch ? nameMatch[1].trim() : committee.name,
    abbreviation: nameMatch ? nameMatch[2] : committee.abbreviation,
    imageUrl: committee.image_url || '/images/committees/unga.png',
    chairs: [committee.chair, committee.co_chair].filter(Boolean),
  };
};

/**
 * Active committees from the database.
 * Public pages pass nothing and show a built-in list until (or unless) real ones load.
 * Forms pass { fallback: false }: applicants must only pick committees that exist.
 */
export const useCommittees = ({ fallback = true }: { fallback?: boolean } = {}) => {
  // With the fallback: no blank period, no skeleton wait.
  const [committees, setCommittees] = useState<Committee[]>(fallback ? STATIC_FALLBACK : []);
  const [loading, setLoading] = useState(!fallback);

  useEffect(() => {
    let cancelled = false;

    // Silently try to fetch live data in the background.
    // If Supabase returns real active committees, swap in the live data.
    // If it fails or returns nothing, we keep the static fallback already shown.
    supabase
      .from('committees')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data && (data.length > 0 || !fallback)) {
          setCommittees(data.map(transform));
        }
        // On error / empty result: keep what is already in state
        setLoading(false);
      })
      .then(undefined, () => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fallback]);

  return { committees, loading };
};
