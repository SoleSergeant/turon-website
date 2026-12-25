/**
 * The admin menu: four projects, each a list of groups, plus the shared
 * "Turon" section at the bottom of every menu and the Today home. Every tab says who may open it as
 * `{ project, roles }` (docs/ADMIN_V2_SPEC.md, section 1); the routes in
 * App.tsx use the same pairs, so the menu and the pages never disagree.
 * An owner passes every check. Pure data + helpers (tests/adminNav.test.ts).
 */

/** Old single-role names (admin_users.role before memberships). Kept for pages not yet moved over. */
export type Role = 'sg' | 'academics' | 'logistics' | 'registration' | 'judge' | 'chair' | 'co_chair';
export type BadgeKey = 'applications' | 'debaters' | 'messages' | 'vibe' | 'research' | 'team';
export type ProjectId = 'mun' | 'debate' | 'vibe' | 'research';
/** Where a membership applies: one project, 'team' (team.turon.one/admin, not part of this menu), or 'all' (owners). */
export type Scope = 'all' | ProjectId | 'team';
export type Level = 'owner' | 'director' | 'lead' | 'academics' | 'logistics' | 'desk' | 'reviewer' | 'judge';

export interface Membership { project: Scope; role: Level }
/**
 * Who may open a page. `project: 'any'` means the role in any one project
 * (Admin accounts: every project lead). Owners always pass.
 */
export interface Access { project: Scope | 'any'; roles: Level[] }

export interface NavTab extends Access { path: string; label: string }
export interface NavGroup { id: string; label: string; icon: string; badge?: BadgeKey; tabs: NavTab[] }
export interface NavProject { id: ProjectId; label: string; groups: NavGroup[] }

/** The levels each project has (section 1). */
export const PROJECT_LEVELS: Record<Scope, Level[]> = {
  all: ['owner'],
  mun: ['lead', 'academics', 'logistics', 'desk'],
  debate: ['lead', 'reviewer', 'judge', 'desk'],
  vibe: ['lead', 'reviewer', 'desk'],
  research: ['lead', 'reviewer'],
  team: ['director'],
};

export const PROJECT_LABELS: Record<Scope, string> = {
  all: 'All projects', mun: 'TuronMUN', debate: 'Turon Debate', vibe: 'Vibe Turon', research: 'Turon Research', team: 'Turon team',
};

export const LEVEL_LABELS: Record<Level, string> = {
  owner: 'Owner', director: 'Director', lead: 'Lead', academics: 'Academics', logistics: 'Logistics', desk: 'Desk', reviewer: 'Reviewer', judge: 'Judge',
};

export const LEVEL_HINTS: Record<Level, string> = {
  owner: 'Everything in every project, including accounts, website text, Telegram and emails',
  director: 'Reads the applications to join the team and accepts, waitlists or rejects them, at team.turon.one/admin',
  lead: 'Runs the project: every page in it, and adds Reviewers and Desk',
  academics: 'Applications, chairs, committees, schedule, awards, form and fees, messages',
  logistics: 'Volunteers, overview and check-in',
  desk: 'Check-in only: names, team and status, no contact details',
  reviewer: 'Reads applications and accepts, waitlists or rejects them',
  judge: 'Starts and scores debate rounds, sees results',
};

/** True when these memberships pass `{ project, roles }`. */
export function can(memberships: Membership[], project: Access['project'], roles: Level[]): boolean {
  if (memberships.some(m => m.project === 'all' && m.role === 'owner')) return true;
  return memberships.some(m =>
    m.project !== 'all' && roles.includes(m.role) && (project === 'any' || m.project === project),
  );
}

const OWNER: Access = { project: 'all', roles: ['owner'] };
const mun = (...roles: Level[]): Access => ({ project: 'mun', roles });
const debate = (...roles: Level[]): Access => ({ project: 'debate', roles });
const vibe = (...roles: Level[]): Access => ({ project: 'vibe', roles });
const research = (...roles: Level[]): Access => ({ project: 'research', roles });

const MUN_ACADEMIC = mun('lead', 'academics');

export const PROJECTS: NavProject[] = [
  {
    id: 'mun', label: 'TuronMUN', groups: [
      { id: 'home', label: 'Overview', icon: 'home', tabs: [
        { path: '/dashboard', label: 'Overview', ...mun('lead', 'academics', 'logistics') },
        { path: '/analytics', label: 'Analytics', ...MUN_ACADEMIC },
        // TuronMUN seasons (starting one archives MUN seats, awards and chairs): owners only.
        { path: '/seasons', label: 'Seasons', ...OWNER },
      ] },
      { id: 'applications', label: 'Applications', icon: 'users', badge: 'applications', tabs: [
        { path: '/delegates', label: 'Delegates', ...MUN_ACADEMIC },
        { path: '/chairs', label: 'Chairs', ...MUN_ACADEMIC },
        { path: '/volunteers', label: 'Volunteers', ...mun('lead', 'logistics') },
        { path: '/forms', label: 'Form and fees', ...MUN_ACADEMIC },
      ] },
      { id: 'committees', label: 'Committees and seats', icon: 'globe', tabs: [
        { path: '/committees', label: 'Committees', ...MUN_ACADEMIC },
        { path: '/allocation', label: 'Seats', ...MUN_ACADEMIC },
      ] },
      { id: 'programme', label: 'Programme', icon: 'calendar', tabs: [
        { path: '/schedule', label: 'Schedule', ...MUN_ACADEMIC },
        { path: '/resources', label: 'Resources', ...MUN_ACADEMIC },
      ] },
      { id: 'checkin', label: 'Check-in', icon: 'qr', tabs: [
        { path: '/check-in', label: 'Check-in', ...mun('lead', 'academics', 'logistics', 'desk') },
      ] },
      { id: 'results', label: 'Awards and certificates', icon: 'award', tabs: [
        { path: '/awards', label: 'Awards', ...MUN_ACADEMIC },
        { path: '/certificates', label: 'Certificates', ...MUN_ACADEMIC },
      ] },
      { id: 'inbox', label: 'Messages', icon: 'mail', badge: 'messages', tabs: [
        { path: '/messages', label: 'Messages', ...MUN_ACADEMIC },
      ] },
    ],
  },
  {
    id: 'debate', label: 'Turon Debate', groups: [
      { id: 'dhome', label: 'Overview', icon: 'home', tabs: [
        { path: '/debate-home', label: 'Overview', ...debate('lead', 'reviewer') },
      ] },
      { id: 'dreg', label: 'Registrations', icon: 'mic', badge: 'debaters', tabs: [
        { path: '/debate', label: 'Registrations', ...debate('lead', 'reviewer') },
      ] },
      // Check-in is its own menu item, as in TuronMUN and Vibe Turon.
      { id: 'dcheckin', label: 'Check-in', icon: 'qr', tabs: [
        { path: '/debate-check-in', label: 'Check-in', ...debate('lead', 'desk') },
      ] },
      { id: 'dday', label: 'Event day', icon: 'swords', tabs: [
        { path: '/debate-day', label: 'Teams and rounds', ...debate('lead') },
      ] },
      { id: 'djudge', label: 'Judging', icon: 'gavel', tabs: [
        { path: '/judging', label: 'Judging', ...debate('lead', 'judge', 'reviewer') },
      ] },
      { id: 'dcert', label: 'Certificates', icon: 'scroll', tabs: [
        { path: '/certificates', label: 'Certificates', ...debate('lead') },
      ] },
    ],
  },
  {
    id: 'vibe', label: 'Vibe Turon', groups: [
      { id: 'vapps', label: 'Applications', icon: 'users', badge: 'vibe', tabs: [
        { path: '/vibe/applications', label: 'Applications', ...vibe('lead', 'reviewer') },
      ] },
      { id: 'vround', label: 'Round', icon: 'calendar', tabs: [
        { path: '/vibe/round', label: 'Round', ...vibe('lead') },
      ] },
      { id: 'vcheckin', label: 'Check-in', icon: 'qr', tabs: [
        { path: '/vibe/check-in', label: 'Check-in', ...vibe('lead', 'desk') },
      ] },
    ],
  },
  {
    id: 'research', label: 'Turon Research', groups: [
      { id: 'rapps', label: 'Applications', icon: 'users', badge: 'research', tabs: [
        { path: '/research/applications', label: 'Applications', ...research('lead', 'reviewer') },
        { path: '/research/helpers', label: 'Helpers', ...research('lead') },
      ] },
      { id: 'rschool', label: 'School', icon: 'scroll', tabs: [
        { path: '/research/groups', label: 'Groups', ...research('lead') },
        { path: '/research/weeks', label: 'Weeks and files', ...research('lead') },
      ] },
      { id: 'rround', label: 'Round', icon: 'calendar', tabs: [
        { path: '/research/round', label: 'Round', ...research('lead') },
      ] },
    ],
  },
];

/**
 * The "Turon" section under every project menu: tools that belong to no
 * single project. Telegram and website text used to sit in several menus.
 */
export const SHARED: NavGroup[] = [
  { id: 'telegram', label: 'Telegram', icon: 'send', tabs: [
    { path: '/telegram', label: 'Telegram', ...OWNER },
  ] },
  { id: 'website', label: 'Website text', icon: 'monitor', tabs: [
    { path: '/content', label: 'All sections', ...OWNER },
    { path: '/debate-site', label: 'Turon Debate', ...OWNER },
    { path: '/vibe-site', label: 'Vibe Turon', ...OWNER },
    { path: '/emails', label: 'Emails', ...OWNER },
    { path: '/launch', label: 'Project launch', ...OWNER },
  ] },
  { id: 'people', label: 'People and access', icon: 'shield', tabs: [
    { path: '/accounts', label: 'Admin accounts', project: 'any', roles: ['lead'] },
  ] },
  { id: 'settings', label: 'Activity log', icon: 'settings', tabs: [
    { path: '/activity', label: 'Activity log', ...OWNER },
  ] },
];

/** team.turon.one/admin → Applications: Directors, and owners as everywhere. The form and the team list stay with owners. */
export const TEAM_APPLICATIONS: Access = { project: 'team', roles: ['director'] };

/** The cross-project home. Owners, and anyone with pages in two or more projects. */
export const TODAY_PATH = '/today';
export function showsToday(memberships: Membership[]): boolean {
  return can(memberships, 'all', ['owner']) || visibleProjects(memberships).length >= 2;
}

/** Applications to join the team: reached from Today and the phone's Applications tab, not the menu (also at team.turon.one/admin). */
export const TEAM_APPLICATIONS_PATH = '/team/applications';

/** The access rule of a page, from the menu (first match). */
export function accessFor(path: string): Access | null {
  if (path === TEAM_APPLICATIONS_PATH) return TEAM_APPLICATIONS;
  for (const g of [...PROJECTS.flatMap(p => p.groups), ...SHARED]) {
    const t = g.tabs.find(x => x.path === path);
    if (t) return { project: t.project, roles: t.roles };
  }
  return null;
}

/** Groups with only the tabs these memberships may open; groups left empty are dropped. */
export function visibleGroups(groups: NavGroup[], memberships: Membership[]): NavGroup[] {
  return groups
    .map(g => ({ ...g, tabs: g.tabs.filter(t => can(memberships, t.project, t.roles)) }))
    .filter(g => g.tabs.length > 0);
}

/** Projects the admin has at least one page in (one → no switcher). */
export function visibleProjects(memberships: Membership[]): NavProject[] {
  return PROJECTS
    .map(p => ({ ...p, groups: visibleGroups(p.groups, memberships) }))
    .filter(p => p.groups.length > 0);
}

/**
 * The first page this admin may open: where a sign-in or a refused page lands.
 * With a preferred project, that project's first page; otherwise Today for those who have it.
 */
export function homePath(memberships: Membership[], preferred?: ProjectId): string | null {
  const projects = visibleProjects(memberships);
  if (!preferred && showsToday(memberships)) return TODAY_PATH;
  const p = projects.find(x => x.id === preferred) ?? projects[0];
  if (p) return p.groups[0].tabs[0].path;
  const shared = visibleGroups(SHARED, memberships);
  return shared[0]?.tabs[0].path ?? null;
}

/**
 * Which project and group a path belongs to. A page in several projects
 * (Certificates, Telegram) or in the shared groups keeps the project you were in.
 */
export function locate(path: string, current: ProjectId): { project: ProjectId; group: NavGroup } | null {
  const has = (g: NavGroup) => g.tabs.some(t => t.path === path);
  const homes = PROJECTS.filter(p => p.groups.some(has));
  const inCurrent = PROJECTS.find(p => p.id === current)?.groups.find(has);
  if (inCurrent) return { project: current, group: inCurrent };
  if (homes.length) return { project: homes[0].id, group: homes[0].groups.find(has)! };
  const shared = SHARED.find(has);
  return shared ? { project: current, group: shared } : null;
}

/** Short line under the admin's name, e.g. "Owner" or "Vibe Turon lead · Debate judge". */
export function describeMemberships(memberships: Membership[]): string {
  if (memberships.some(m => m.project === 'all' && m.role === 'owner')) return 'Owner';
  if (!memberships.length) return 'Admin';
  return memberships
    .filter(m => m.project !== 'all')
    .map(m => `${PROJECT_LABELS[m.project]} ${LEVEL_LABELS[m.role].toLowerCase()}`)
    .join(' · ');
}

/** The project the admin is working in, kept per browser tab. */
export const PROJECT_KEY = 'admin-project';
const IDS: ProjectId[] = ['mun', 'debate', 'vibe', 'research'];
export function readProject(): ProjectId {
  try {
    const v = sessionStorage.getItem(PROJECT_KEY) as ProjectId | null;
    return v && IDS.includes(v) ? v : 'mun';
  } catch { return 'mun'; }
}

/**
 * Old `allow={['sg','academics']}` lists → memberships. 'sg' means MUN lead
 * (owners pass anyway); 'judge' means a Turon Debate judge.
 */
export function canLegacy(memberships: Membership[], allow: (Role | null)[]): boolean {
  const munRoles: Level[] = [];
  if (allow.includes('sg')) munRoles.push('lead');
  if (allow.includes('academics')) munRoles.push('academics');
  if (allow.includes('logistics')) munRoles.push('logistics');
  if (allow.includes('registration')) munRoles.push('desk');
  if (munRoles.length && can(memberships, 'mun', munRoles)) return true;
  if (allow.includes('judge') && can(memberships, 'debate', ['judge'])) return true;
  return can(memberships, 'all', ['owner']);
}

/** The single legacy MUN role old pages read (`role === 'sg'` and so on). */
export function legacyRole(memberships: Membership[]): 'sg' | 'academics' | 'logistics' | 'registration' | 'judge' | null {
  const has = (project: Scope, role: Level) => memberships.some(m => m.project === project && m.role === role);
  if (has('all', 'owner') || has('mun', 'lead')) return 'sg';
  if (has('mun', 'academics')) return 'academics';
  if (has('mun', 'logistics')) return 'logistics';
  if (has('mun', 'desk')) return 'registration';
  if (has('debate', 'judge')) return 'judge';
  return null;
}
