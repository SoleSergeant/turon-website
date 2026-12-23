/**
 * Loads Admin → Today and the menu counts. Only queries what the admin may
 * open; a failed query becomes "couldn't load" for that line, never a 0.
 * Cached for a minute, dropped on any write (DATA_CHANGED_EVENT) and when the
 * tab comes back into focus, so counts follow decisions.
 */
import { supabase } from '@/integrations/supabase/client';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { isChairApplication } from '@/lib/applications';
import { DATA_CHANGED_EVENT } from '@/lib/adminPreview';
import { roundState, type RoundState } from '@/lib/programRules';
import { TEAM_APPLICATIONS_PATH, type Membership } from '@/lib/adminNav';
import {
  badgeCounts, canOpen, debateHistoryAlert, failedSources, telegramAlert, visibleAlerts, waitingItems,
  type Alert, type Row, type Source, type WaitingItem,
} from '@/lib/adminToday';

export interface TodayData {
  items: WaitingItem[];
  alerts: Alert[];
  failed: Source[];
  seasonName: string | null;
  rounds: { vibe: RoundState | null; research: RoundState | null; team: RoundState | null };
  loadedAt: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const rowsOf = (r: { data: unknown; error: unknown }): Row[] | null => (r.error ? null : ((r.data as Row[]) ?? []));
const skip = Promise.resolve({ data: null, error: 'skipped' });

async function load(m: Membership[]): Promise<TodayData> {
  const may = (path: string) => canOpen(m, path);
  const season = await getCurrentSeason().catch(() => null);
  const pending = 'status.is.null,status.eq.pending';

  const wantMun = may('/delegates') || may('/chairs');
  const wantRounds = may('/vibe/applications') || may('/research/applications') || may(TEAM_APPLICATIONS_PATH);
  const [apps, vols, msgs, debaters, roundsRes, sender, queued, scores, saved, accepted] = await Promise.all([
    wantMun ? inSeason(db.from('applications').select('created_at, application_type'), season).or(pending) : skip,
    may('/volunteers') ? inSeason(db.from('volunteer_applications').select('created_at'), season).eq('status', 'pending') : skip,
    may('/messages') ? db.from('contact_messages').select('created_at').is('responded_at', null) : skip,
    may('/debate') ? db.from('debate_registrations').select('created_at').eq('status', 'pending') : skip,
    wantRounds ? db.from('program_rounds').select('id, project, opens_at, closes_at').eq('is_current', true) : skip,
    may('/telegram') ? db.from('telegram_sender').select('enabled, stop_reason').eq('id', 1).maybeSingle() : skip,
    may('/telegram') ? db.from('telegram_outbox').select('id', { count: 'exact', head: true }).eq('status', 'queued') : skip,
    may('/debate-day') ? db.from('debate_scores').select('updated_at').order('updated_at', { ascending: false }).limit(1) : skip,
    may('/debate-day') ? db.from('participations').select('created_at').eq('role', 'debater').order('created_at', { ascending: false }).limit(1) : skip,
    may('/debate-day') ? db.from('debate_registrations').select('id', { count: 'exact', head: true }).eq('status', 'approved') : skip,
  ]);

  const rounds = (roundsRes.error ? [] : roundsRes.data ?? []) as { id: string; project: string; opens_at: string | null; closes_at: string | null }[];
  const round = (p: string) => rounds.find(r => r.project === p) ?? null;
  const programRows = async (p: 'vibe' | 'research' | 'team'): Promise<Row[] | null> => {
    if (!may(`/${p}/applications`) || roundsRes.error) return null;
    const r = round(p);
    if (!r) return [];
    return rowsOf(await db.from('program_applications').select('created_at').eq('round_id', r.id).eq('status', 'pending'));
  };
  const [vibeRows, researchRows, teamRows] = await Promise.all([programRows('vibe'), programRows('research'), programRows('team')]);

  const appRows = apps.error ? null : (apps.data ?? []) as (Row & { application_type: string | null })[];
  const sources: Source[] = [
    { key: 'mun-delegates', project: 'mun', label: 'Delegate applications', path: '/delegates', action: 'Review', badge: 'applications',
      rows: appRows && appRows.filter(a => !isChairApplication(a)) },
    { key: 'mun-volunteers', project: 'mun', label: 'Volunteer applications', path: '/volunteers', action: 'Review', badge: 'applications', rows: rowsOf(vols) },
    { key: 'mun-chairs', project: 'mun', label: 'Chair applications', path: '/chairs', action: 'Review', badge: 'applications',
      rows: appRows && appRows.filter(a => isChairApplication(a)) },
    { key: 'mun-messages', project: 'mun', label: 'Unanswered messages', path: '/messages', action: 'Reply', badge: 'messages', rows: rowsOf(msgs) },
    { key: 'debate-registrations', project: 'debate', label: 'Registrations to decide', path: '/debate', action: 'Review', badge: 'debaters', rows: rowsOf(debaters) },
    { key: 'vibe-applications', project: 'vibe', label: 'Team applications to decide', path: '/vibe/applications', action: 'Review', badge: 'vibe', rows: vibeRows },
    { key: 'research-applications', project: 'research', label: 'Applications to decide', path: '/research/applications', action: 'Review', badge: 'research', rows: researchRows },
    { key: 'team-applications', project: 'team', label: 'Applications to join the team', path: TEAM_APPLICATIONS_PATH, action: 'Review', badge: 'team', rows: teamRows },
  ];

  const alerts = visibleAlerts([
    sender.error ? null : telegramAlert(sender.data ?? null, queued.error ? 0 : queued.count ?? 0),
    scores.error ? null : debateHistoryAlert(scores.data?.[0]?.updated_at ?? null, saved.error ? null : saved.data?.[0]?.created_at ?? null, accepted.count ?? 0),
  ], m);

  return {
    items: waitingItems(sources, m),
    alerts,
    failed: failedSources(sources, m),
    seasonName: season?.name ?? null,
    rounds: {
      vibe: roundsRes.error ? null : roundState(round('vibe')),
      research: roundsRes.error ? null : roundState(round('research')),
      team: roundsRes.error ? null : roundState(round('team')),
    },
    loadedAt: Date.now(),
  };
}

// ── Cache: one load shared by the menu and the Today page ─────────────
let cache: { key: string; at: number; data: TodayData } | null = null;
let inflight: { key: string; p: Promise<TodayData> } | null = null;
const listeners = new Set<() => void>();
const keyOf = (m: Membership[]) => m.map(x => `${x.project}:${x.role}`).sort().join(',');

export function cachedToday(m: Membership[]): TodayData | null {
  return cache && cache.key === keyOf(m) ? cache.data : null;
}

export function loadToday(m: Membership[], force = false): Promise<TodayData> {
  const key = keyOf(m);
  if (!force && cache && cache.key === key && Date.now() - cache.at < 60_000) return Promise.resolve(cache.data);
  if (inflight && inflight.key === key) return inflight.p;
  const p = load(m).then(data => {
    cache = { key, at: Date.now(), data };
    inflight = null;
    return data;
  }, err => { inflight = null; throw err; });
  inflight = { key, p };
  return p;
}

/** Drop the cache and tell open pages to reload. */
export function invalidateToday() {
  cache = null;
  listeners.forEach(f => f());
}

export function onTodayInvalidated(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export const menuCounts = (d: TodayData | null) => (d ? badgeCounts(d.items) : {});

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') { // not in the phone app
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Several writes in a row (bulk decisions) → one reload.
  window.addEventListener(DATA_CHANGED_EVENT, () => { clearTimeout(timer); timer = setTimeout(invalidateToday, 400); });
  window.addEventListener('focus', () => { if (cache && Date.now() - cache.at > 15_000) invalidateToday(); });
}
