/**
 * Turon Admin as a phone app: the bottom bar and the notification topics.
 * Pure data + helpers (tests/adminApp.test.ts). Who may see what comes from
 * the menu (adminNav.ts), so the bar and the pages never disagree.
 */
import {
  accessFor, can, PROJECT_LABELS, showsToday, TEAM_APPLICATIONS_PATH, TODAY_PATH,
  type Access, type BadgeKey, type Membership, type ProjectId,
} from './adminNav.ts';

export interface AppPage { path: string; label: string; project: ProjectId | null; badge?: BadgeKey }
export interface AppTab { id: 'home' | 'applications' | 'checkin' | 'judging'; label: string; pages: AppPage[] }

const page = (path: string, label: string, project: ProjectId | null, badge?: BadgeKey): AppPage => ({ path, label, project, badge });

const OVERVIEWS = [page('/dashboard', 'TuronMUN', 'mun'), page('/debate-home', 'Turon Debate', 'debate')];
const LISTS = [
  page('/delegates', 'Delegates', 'mun'),
  page('/chairs', 'Chairs', 'mun'),
  page('/volunteers', 'Volunteers', 'mun'),
  page('/debate', PROJECT_LABELS.debate, 'debate'),
  page('/vibe/applications', PROJECT_LABELS.vibe, 'vibe'),
  page('/research/applications', PROJECT_LABELS.research, 'research'),
  page(TEAM_APPLICATIONS_PATH, 'Turon team', null),
];
const DESKS = [
  page('/check-in', PROJECT_LABELS.mun, 'mun'),
  page('/debate-check-in', PROJECT_LABELS.debate, 'debate'),
  page('/vibe/check-in', PROJECT_LABELS.vibe, 'vibe'),
];
const JUDGING = [page('/judging', 'Judging', 'debate')];

/** The bottom bar for these memberships, without "More" (always last, drawn by the bar). */
export function appTabs(memberships: Membership[]): AppTab[] {
  const open = (pages: AppPage[]) => pages.filter(p => {
    const a = accessFor(p.path);
    return !!a && can(memberships, a.project, a.roles);
  });
  const today = showsToday(memberships);
  // Owners reach judging from the menu; the tab is for people who came to judge.
  const owner = can(memberships, 'all', ['owner']);
  const tabs: AppTab[] = [
    today
      ? { id: 'home', label: 'Today', pages: [{ path: TODAY_PATH, label: 'Today', project: null }] }
      : { id: 'home', label: 'Overview', pages: open(OVERVIEWS) },
    { id: 'applications', label: 'Applications', pages: open(LISTS) },
    { id: 'checkin', label: 'Check-in', pages: open(DESKS) },
    { id: 'judging', label: 'Judging', pages: owner ? [] : open(JUDGING) },
  ];
  return tabs.filter(t => t.pages.length > 0);
}

/** The TuronMUN desk opens with the camera on when it's reached from the bar. */
export const tabHref = (p: AppPage) => (p.path === '/check-in' ? '/check-in?scan=1' : p.path);

// ── Notifications ──────────────────────────────────────────────────────
// Keep in step with push_topics() in supabase/migrations/092_media_push_owners.sql, which decides
// who really gets each one (e2e/push.test.mjs compares the two).
export interface Topic extends Access { id: string; label: string; group: string; path: string | null }

const topic = (id: string, group: string, label: string, path: string): Topic => ({ id, group, label, path, ...accessFor(path)! });

export const TOPICS: Topic[] = [
  topic('mun_delegates', PROJECT_LABELS.mun, 'Delegate applications', '/delegates'),
  topic('mun_chairs', PROJECT_LABELS.mun, 'Chair applications', '/chairs'),
  topic('mun_volunteers', PROJECT_LABELS.mun, 'Volunteer applications', '/volunteers'),
  topic('mun_messages', PROJECT_LABELS.mun, 'Contact messages', '/messages'),
  topic('debate', PROJECT_LABELS.debate, 'Registrations', '/debate'),
  topic('vibe', PROJECT_LABELS.vibe, 'Applications', '/vibe/applications'),
  topic('research', PROJECT_LABELS.research, 'Applications', '/research/applications'),
  // On team.turon.one/admin, which only owners can open.
  { id: 'team', group: 'Turon', label: 'Applications to join the team', path: null, project: 'all', roles: ['owner'] },
  // The Android app has its own screen; on the website /media-tasks leads to team.turon.one/tasks.
  { id: 'media', group: 'Turon', label: 'Media work to review', path: null, project: 'all', roles: ['owner'] },
  topic('telegram', 'Turon', 'Telegram sender stops by itself', '/telegram'),
];

export const topicsFor = (memberships: Membership[]) => TOPICS.filter(t => can(memberships, t.project, t.roles));

/** iPhone or iPad. iPads say they're a Mac, but a Mac has no touch screen. */
export const isIos = (userAgent: string, touchPoints: number) =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
