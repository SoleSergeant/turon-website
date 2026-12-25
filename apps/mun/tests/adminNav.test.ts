// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECTS, SHARED, TEAM_APPLICATIONS, TODAY_PATH, accessFor, can, canLegacy, describeMemberships, homePath, legacyRole, locate, showsToday, visibleGroups, visibleProjects, type Membership,
} from '../src/lib/adminNav.ts';

const OWNER: Membership[] = [{ project: 'all', role: 'owner' }];
const ids = (m: Membership[]) => visibleProjects(m).map(p => p.id);
const paths = (m: Membership[]) => [...visibleProjects(m).flatMap(p => p.groups), ...visibleGroups(SHARED, m)].flatMap(g => g.tabs.map(t => t.path));

test('every page sits in the menu, nothing lost', () => {
  const all = [...PROJECTS.flatMap(p => p.groups), ...SHARED].flatMap(g => g.tabs.map(t => t.path));
  for (const p of ['/dashboard', '/analytics', '/delegates', '/chairs', '/volunteers', '/forms', '/committees', '/allocation',
    '/schedule', '/resources', '/check-in', '/awards', '/certificates', '/messages', '/debate', '/debate-day', '/judging',
    '/content', '/accounts', '/seasons', '/activity', '/debate-home', '/debate-site', '/telegram', '/debate-check-in',
    '/vibe/applications', '/vibe/round', '/vibe/check-in', '/vibe-site', '/research/applications', '/research/round', '/research/groups', '/research/weeks']) {
    assert.ok(all.includes(p), p);
  }
  assert.deepEqual(PROJECTS.map(p => p.label), ['TuronMUN', 'Turon Debate', 'Vibe Turon', 'Turon Research']);
});

test('every tab declares a project and roles', () => {
  for (const t of [...PROJECTS.flatMap(p => p.groups), ...SHARED].flatMap(g => g.tabs)) {
    assert.ok(['all', 'any', 'mun', 'debate', 'vibe', 'research'].includes(t.project), t.path);
    assert.ok(t.roles.length > 0, t.path);
  }
});

test('locate: unique pages pick their project; shared pages keep the current one', () => {
  assert.equal(locate('/delegates', 'debate')?.project, 'mun');
  assert.equal(locate('/delegates', 'debate')?.group.id, 'applications');
  assert.equal(locate('/debate-day', 'mun')?.project, 'debate');
  assert.equal(locate('/certificates', 'debate')?.group.id, 'dcert');
  assert.equal(locate('/certificates', 'mun')?.group.id, 'results');
  // Seasons are TuronMUN's: they open in the MUN menu from any project.
  assert.deepEqual([locate('/seasons', 'debate')?.project, locate('/seasons', 'debate')?.group.id], ['mun', 'home']);
  assert.deepEqual([locate('/activity', 'vibe')?.project, locate('/activity', 'vibe')?.group.id], ['vibe', 'settings']);
  assert.deepEqual([locate('/telegram', 'debate')?.project, locate('/telegram', 'debate')?.group.id], ['debate', 'telegram']);
  assert.equal(locate('/debate-site', 'vibe')?.group.id, 'website');
  assert.equal(locate('/vibe/round', 'mun')?.project, 'vibe');
  assert.equal(locate('/research/applications', 'vibe')?.project, 'research');
  assert.equal(locate('/judging/print', 'mun'), null);
});

test('owner passes everything and sees all four projects', () => {
  assert.ok(can(OWNER, 'all', ['owner']));
  assert.ok(can(OWNER, 'vibe', ['desk']));
  assert.deepEqual(ids(OWNER), ['mun', 'debate', 'vibe', 'research']);
  assert.ok(paths(OWNER).includes('/telegram') && paths(OWNER).includes('/accounts') && paths(OWNER).includes('/content'));
});

test('owner-only pages: Telegram, website text, seasons, activity', () => {
  for (const p of ['/telegram', '/content', '/debate-site', '/vibe-site', '/seasons', '/activity']) {
    assert.deepEqual(accessFor(p), { project: 'all', roles: ['owner'] }, p);
  }
  const munLead: Membership[] = [{ project: 'mun', role: 'lead' }];
  assert.ok(!paths(munLead).includes('/telegram'));
  assert.ok(!paths(munLead).includes('/content'));
});

test('Accounts: owners and any project lead, nobody else', () => {
  assert.ok(paths([{ project: 'vibe', role: 'lead' }]).includes('/accounts'));
  assert.ok(paths([{ project: 'research', role: 'lead' }]).includes('/accounts'));
  assert.ok(!paths([{ project: 'vibe', role: 'reviewer' }]).includes('/accounts'));
  assert.ok(!paths([{ project: 'mun', role: 'academics' }]).includes('/accounts'));
});

test('the switcher shows only the projects someone belongs to', () => {
  assert.deepEqual(ids([{ project: 'vibe', role: 'reviewer' }]), ['vibe']);
  assert.deepEqual(ids([{ project: 'vibe', role: 'desk' }]), ['vibe']);
  assert.deepEqual(visibleProjects([{ project: 'vibe', role: 'desk' }])[0].groups.map(g => g.id), ['vcheckin']);
  assert.deepEqual(ids([{ project: 'research', role: 'reviewer' }, { project: 'debate', role: 'judge' }]), ['debate', 'research']);
  assert.deepEqual(ids([]), []);
  // A Vibe lead: applications, round and check-in, not the website text.
  assert.deepEqual(visibleProjects([{ project: 'vibe', role: 'lead' }])[0].groups.map(g => g.id), ['vapps', 'vround', 'vcheckin']);
});

test('MUN levels match the permission table', () => {
  const l = visibleGroups(PROJECTS[0].groups, [{ project: 'mun', role: 'logistics' }]);
  assert.deepEqual(l.map(g => [g.id, g.tabs.map(t => t.path)]), [['home', ['/dashboard']], ['applications', ['/volunteers']], ['checkin', ['/check-in']]]);
  const a = visibleGroups(PROJECTS[0].groups, [{ project: 'mun', role: 'academics' }]).flatMap(g => g.tabs.map(t => t.path));
  for (const p of ['/forms', '/messages', '/delegates', '/chairs']) assert.ok(a.includes(p), p);
  assert.ok(!a.includes('/volunteers') && !a.includes('/telegram'));
  assert.deepEqual(ids([{ project: 'mun', role: 'desk' }]), ['mun']);
  assert.deepEqual(paths([{ project: 'mun', role: 'desk' }]), ['/check-in']);
});

test('Debate levels match the permission table', () => {
  assert.deepEqual(paths([{ project: 'debate', role: 'judge' }]), ['/judging']);
  assert.deepEqual(paths([{ project: 'debate', role: 'desk' }]), ['/debate-check-in']);
  // Check-in is a top-level item in every project that has one.
  assert.deepEqual(visibleGroups(PROJECTS[1].groups, [{ project: 'debate', role: 'desk' }]).map(g => g.label), ['Check-in']);
  for (const p of PROJECTS.slice(0, 3)) assert.ok(p.groups.some(g => g.label === 'Check-in' && g.tabs.length === 1), p.id);
  const r = paths([{ project: 'debate', role: 'reviewer' }]);
  assert.ok(r.includes('/debate') && r.includes('/judging') && !r.includes('/debate-day'));
});

test('a Director only has the team applications: no page in the admin panel', () => {
  const director: Membership[] = [{ project: 'team', role: 'director' }];
  assert.ok(can(director, TEAM_APPLICATIONS.project, TEAM_APPLICATIONS.roles));
  assert.ok(can(OWNER, TEAM_APPLICATIONS.project, TEAM_APPLICATIONS.roles));
  assert.ok(!can([{ project: 'mun', role: 'lead' }], TEAM_APPLICATIONS.project, TEAM_APPLICATIONS.roles));
  assert.deepEqual(paths(director), []);
  assert.equal(homePath(director), null);
  assert.equal(describeMemberships(director), 'Turon team director');
});

test('homePath lands each admin on a page they can open', () => {
  assert.equal(homePath([{ project: 'vibe', role: 'desk' }]), '/vibe/check-in');
  assert.equal(homePath([{ project: 'debate', role: 'judge' }]), '/judging');
  assert.equal(homePath(OWNER), TODAY_PATH);
  assert.equal(homePath(OWNER, 'mun'), '/dashboard');
  assert.equal(homePath(OWNER, 'research'), '/research/applications');
  assert.equal(homePath([]), null);
});

test('legacy roles: allow lists and the single MUN role', () => {
  assert.ok(canLegacy([{ project: 'mun', role: 'lead' }], ['sg']));
  assert.ok(canLegacy([{ project: 'mun', role: 'desk' }], ['registration']));
  assert.ok(canLegacy([{ project: 'debate', role: 'judge' }], ['judge']));
  assert.ok(!canLegacy([{ project: 'vibe', role: 'lead' }], ['sg', 'academics', 'logistics']));
  assert.ok(canLegacy(OWNER, ['academics']));
  assert.equal(legacyRole(OWNER), 'sg');
  assert.equal(legacyRole([{ project: 'mun', role: 'lead' }]), 'sg');
  assert.equal(legacyRole([{ project: 'mun', role: 'desk' }]), 'registration');
  assert.equal(legacyRole([{ project: 'debate', role: 'judge' }]), 'judge');
  assert.equal(legacyRole([{ project: 'vibe', role: 'lead' }]), null);
});

test('Today: owners and admins of 2+ projects; single-project roles go to their page', () => {
  assert.ok(showsToday(OWNER));
  assert.ok(showsToday([{ project: 'mun', role: 'academics' }, { project: 'debate', role: 'judge' }]));
  assert.ok(!showsToday([{ project: 'debate', role: 'judge' }]));
  assert.ok(!showsToday([{ project: 'mun', role: 'lead' }]));
  assert.equal(homePath([{ project: 'mun', role: 'academics' }, { project: 'debate', role: 'judge' }]), TODAY_PATH);
  assert.equal(homePath([{ project: 'mun', role: 'lead' }]), '/dashboard');
  assert.equal(homePath([{ project: 'mun', role: 'desk' }]), '/check-in');
});

test('each page has one home: Telegram and website text only in the Turon section', () => {
  const inProjects = PROJECTS.flatMap(p => p.groups).flatMap(g => g.tabs.map(t => t.path));
  for (const p of ['/telegram', '/content', '/debate-site', '/vibe-site', '/accounts', '/activity']) {
    assert.ok(!inProjects.includes(p), p);
  }
  assert.deepEqual(SHARED.map(g => g.label), ['Telegram', 'Website text', 'People and access', 'Activity log']);
});

test('menus stay small: at most 7 groups per project, MUN starts on Overview', () => {
  for (const p of PROJECTS) assert.ok(p.groups.length <= 7, p.id);
  assert.deepEqual(PROJECTS[0].groups[0].tabs.map(t => t.path), ['/dashboard', '/analytics', '/seasons']);
  // Nothing TuronMUN-only in the shared section or another project's menu.
  for (const p of PROJECTS.slice(1)) assert.ok(!p.groups.some(g => g.tabs.some(t => t.path === '/seasons')), p.id);
  assert.ok(!SHARED.some(g => g.tabs.some(t => t.path === '/seasons')));
  assert.equal(visibleGroups(SHARED, [{ project: 'debate', role: 'lead' }]).map(g => g.id).join(), 'people');
  assert.equal(visibleGroups(SHARED, [{ project: 'debate', role: 'judge' }]).length, 0);
});
