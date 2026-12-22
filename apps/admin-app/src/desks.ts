// The three check-in desks in one shape. Names, team and status only: that is all the database gives a desk.
import { accessFor, can, PROJECT_LABELS, type Membership } from '@/lib/adminNav';
import { fetchCheckinList, fetchCurrentRound, setCheckIn } from '@/lib/program';
import { supabase } from './supabase';

export interface Person { id: string; kind: string; name: string; detail: string; at: string | null }
export interface Desk {
  path: string; label: string; camera: boolean;
  load: () => Promise<Person[]>;
  /** Saves and returns the arrival time kept by the database (null after undoing). */
  set: (p: Person, checked: boolean) => Promise<string | null>;
}
const byName = (a: Person, b: Person) => a.name.localeCompare(b.name);

async function check(kind: string, id: string, checked: boolean) {
  const { data, error } = await supabase.rpc('set_check_in', { p_kind: kind, p_id: id, p_checked: checked });
  if (error) throw error;
  return checked ? (data as string | null) ?? new Date().toISOString() : null;
}

const DESKS: Desk[] = [
  {
    path: '/check-in', label: PROJECT_LABELS.mun, camera: true,
    async load() {
      const [list, comms] = await Promise.all([supabase.rpc('mun_checkin_list'), supabase.from('committees').select('id, name')]);
      if (list.error) throw list.error;
      if (comms.error) throw comms.error;
      const name = new Map((comms.data as { id: string; name: string }[]).map(c => [c.id, c.name]));
      type R = { kind: string; id: string; full_name: string; committee_id: string | null; country?: string; role?: string; checked_in_at: string | null };
      return (list.data as R[]).map(p => ({
        id: p.id, kind: p.kind, name: p.full_name || 'Unnamed', at: p.checked_in_at,
        detail: [p.kind === 'chair' ? (p.role === 'co_chair' ? 'Co-Chair' : 'Chair') : p.country, p.committee_id && name.get(p.committee_id)].filter(Boolean).join(' · ') || 'No committee',
      })).sort(byName);
    },
    set: (p, c) => check(p.kind === 'delegate' ? 'delegate' : 'chair', p.id, c),
  },
  {
    path: '/debate-check-in', label: PROJECT_LABELS.debate, camera: false,
    async load() {
      const { data, error } = await supabase.rpc('debate_checkin_list');
      if (error) throw error;
      type R = { kind: string; id: string; full_name: string | null; institution: string | null; team_label: string | null; team_name: string | null; checked_in_at: string | null };
      return (data as R[]).map(r => ({
        id: r.id, kind: r.kind, name: r.full_name || 'Unnamed', at: r.checked_in_at,
        detail: r.kind === 'judge' ? 'Judge' : r.team_label ? `Team ${r.team_label}${r.team_name ? ` · ${r.team_name}` : ''}` : r.institution || 'Debater',
      })).sort(byName);
    },
    set: (p, c) => check(p.kind === 'debater' ? 'debater' : 'chair', p.id, c),
  },
  {
    path: '/vibe/check-in', label: PROJECT_LABELS.vibe, camera: false,
    async load() {
      const round = await fetchCurrentRound('vibe');
      if (!round) return [];
      return (await fetchCheckinList(round.id)).map(r => ({ id: r.member_id, kind: 'member', name: r.full_name, detail: r.team_name ?? 'On their own', at: r.checked_in_at })).sort(byName);
    },
    async set(p, c) { const at = await setCheckIn(p.id, c); return c ? (typeof at === 'string' ? at : new Date().toISOString()) : null; },
  },
];
export const desksFor = (m: Membership[]) => DESKS.filter(d => { const a = accessFor(d.path); return !!a && can(m, a.project, a.roles); });
