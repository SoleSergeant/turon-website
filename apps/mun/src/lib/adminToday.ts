/**
 * Admin → Today: what is waiting, across every project the admin can act in.
 * Pure helpers only (tests/adminToday.test.ts); the queries live in
 * src/lib/adminTodayData.ts.
 *
 * Rules (agreed with the redesign, see the "Admin Redesign Previews" canvas):
 * - Only things someone must act on are counted. States such as "Coming soon"
 *   go in the project strip, not the count.
 * - Each item is shown only to admins who may open its page (same pairs as the menu).
 * - Telegram is a problem only when the sender stopped by itself, or messages
 *   are queued while it is off. Switched off on purpose with nothing queued = fine.
 * - Debate "save results" only when judges scored after the last save.
 */
import { accessFor, can, PROJECT_LABELS, type BadgeKey, type Membership, type ProjectId } from './adminNav.ts';

/** What a line on Today belongs to: a project, or the team (join applications, Owners only). */
export type TodayProject = ProjectId | 'team';
export const TODAY_LABELS: Record<TodayProject, string> = { ...PROJECT_LABELS, team: 'Turon team' };

export interface Row { created_at: string | null }

/** One kind of waiting work. `rows` = the waiting rows (only created_at is read); null = couldn't load. */
export interface Source {
  key: string;
  project: TodayProject;
  label: string;
  path: string;
  action: string;
  badge: BadgeKey;
  rows: Row[] | null;
}

export interface WaitingItem {
  key: string;
  project: TodayProject;
  label: string;
  path: string;
  action: string;
  badge: BadgeKey;
  count: number;
  oldest: string | null;
}

export type Tone = 'red' | 'amber';
export interface Alert { key: string; title: string; text: string; path: string; action: string; tone: Tone }

/** May these memberships open this page? Unknown pages: no. */
export function canOpen(memberships: Membership[], path: string): boolean {
  const a = accessFor(path.split('?')[0]);
  return !!a && can(memberships, a.project, a.roles);
}

/** Count + oldest of each loaded source the admin may act on; empty ones dropped. */
export function waitingItems(sources: Source[], memberships: Membership[]): WaitingItem[] {
  return sources
    .filter(s => s.rows !== null && canOpen(memberships, s.path))
    .map(s => {
      const dates = s.rows!.map(r => r.created_at).filter((d): d is string => !!d).sort();
      return {
        key: s.key, project: s.project, label: s.label, path: s.path, action: s.action, badge: s.badge,
        count: s.rows!.length, oldest: dates[0] ?? null,
      };
    })
    .filter(i => i.count > 0);
}

/** Sources that failed to load and that the admin would have seen (shown as "Couldn't load"). */
export function failedSources(sources: Source[], memberships: Membership[]): Source[] {
  return sources.filter(s => s.rows === null && canOpen(memberships, s.path));
}

export const total = (items: WaitingItem[]) => items.reduce((n, i) => n + i.count, 0);

export function badgeCounts(items: WaitingItem[]): Partial<Record<BadgeKey, number>> {
  const out: Partial<Record<BadgeKey, number>> = {};
  for (const i of items) out[i.badge] = (out[i.badge] ?? 0) + i.count;
  return out;
}

export function projectCounts(items: WaitingItem[]): Partial<Record<TodayProject, number>> {
  const out: Partial<Record<TodayProject, number>> = {};
  for (const i of items) out[i.project] = (out[i.project] ?? 0) + i.count;
  return out;
}

export interface SenderRow { enabled: boolean; stop_reason: string | null }

/** Telegram sender problem, or null when there is nothing to fix. */
export function telegramAlert(sender: SenderRow | null, queued: number): Alert | null {
  if (!sender || sender.enabled) return null;
  if (sender.stop_reason) {
    return {
      key: 'telegram', title: 'Telegram sender', tone: 'red', path: '/telegram', action: 'Open Telegram',
      text: `stopped by itself: ${sender.stop_reason}${queued ? `. ${queued} message${queued === 1 ? ' is' : 's are'} waiting.` : ''}`,
    };
  }
  if (queued > 0) {
    return {
      key: 'telegram', title: 'Telegram sender', tone: 'red', path: '/telegram', action: 'Switch on',
      text: `is off and ${queued} message${queued === 1 ? ' is' : 's are'} queued.`,
    };
  }
  return null;
}

/** Turon Debate: judges scored after the last "save to history" (same rule as Debate → Overview). */
export function debateHistoryAlert(scoredAt: string | null, savedAt: string | null, accepted: number): Alert | null {
  if (!scoredAt || accepted <= 0) return null;
  if (savedAt && savedAt >= scoredAt) return null;
  return {
    key: 'debate-history', title: 'Turon Debate', tone: 'amber', path: '/debate-day', action: 'Save results',
    text: 'judges scored after the last save. Save the results to history before starting a new edition.',
  };
}

/** Alerts the admin may act on. */
export function visibleAlerts(alerts: (Alert | null)[], memberships: Membership[]): Alert[] {
  return alerts.filter((a): a is Alert => !!a && canOpen(memberships, a.path))
    .sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'red' ? -1 : 1));
}

/** "5 hours", "3 days", "just now". */
export function ageLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return '';
  const ms = now - new Date(iso).getTime();
  if (!(ms >= 0)) return 'just now';
  const min = Math.floor(ms / 60000);
  if (min < 60) return min < 2 ? 'just now' : `${min} minutes`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? '1 hour' : `${h} hours`;
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day' : `${d} days`;
}
