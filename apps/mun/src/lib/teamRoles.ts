import type { Question } from './program';

/**
 * The open roles on team.turon.one/roles (text agreed with the President on
 * 2026-12-02). Each role has a slug: /roles#<slug> opens it and
 * /apply?role=<slug> picks it on the join form. `formOption` is the option
 * text in the form's role question (team.turon.one/admin/form); if an Owner
 * renames that option, `preselectRole` still matches on the role's name, and
 * if nothing matches the form just starts with no role picked.
 */

export type RoleGroup = 'president' | 'director' | 'lead';

export interface TeamRole {
  slug: string;
  group: RoleGroup;
  /** Full name, e.g. "Media Associate". */
  name: string;
  /** Kind of role, shown above the title. */
  kicker: string;
  /** Short title in the panel header. */
  title: string;
  /** One line under the title. */
  pitch: string;
  tasks: string[];
  hours: string;
  period: string;
  /** Long form of the time, with the busy weeks. */
  time: string;
  reportsTo: string;
  lookingFor: string;
  /** Header colour in the panel. */
  band: 'blue' | 'gold' | 'maroon';
  /** The option text on the join form. */
  formOption: string;
  /** Older anchors on /roles that should still open this role. */
  oldAnchors?: string[];
}

export const TEAM_ROLES: TeamRole[] = [
  {
    slug: 'president-associate',
    group: 'president',
    name: 'President Associate',
    kicker: 'Works with the President',
    title: 'President Associate',
    pitch: "The President's right hand in Fergana.",
    tasks: [
      'Take responsibility for everything in Fergana when the President is away.',
      'Work closely with the Project Leads.',
      'Keep the projects on schedule.',
      'Report to the President.',
    ],
    hours: '6–8 h a week',
    period: 'Full year 2027',
    time: '6–8 hours a week, more when the President is away',
    reportsTo: 'The President',
    lookingFor: 'Someone based in Fergana, organised and reliable, and confident making decisions while the President is away.',
    band: 'gold',
    formOption: 'President Associate',
  },
  {
    slug: 'media-associate',
    group: 'director',
    name: 'Media Associate',
    kicker: 'Director Associate',
    title: 'Media',
    pitch: 'Run media in Fergana for every project.',
    tasks: [
      'Run media in Fergana for every project.',
      'Supervise the media team.',
      'Make sure media deadlines are met.',
      'Work closely with the Media Director and report back to them.',
    ],
    hours: '4–6 h a week',
    period: 'Full year 2027',
    time: '4–6 hours a week, more before events',
    reportsTo: 'The Media Director',
    lookingFor: 'Someone based in Fergana who has run social media or design work before and can lead a small team to deadlines.',
    band: 'blue',
    formOption: 'Director Associate, Media',
    oldAnchors: ['media'],
  },
  {
    slug: 'academics-associate',
    group: 'director',
    name: 'Academics Associate',
    kicker: 'Director Associate',
    title: 'Academics',
    pitch: 'Study guides, debate motions, and preparing chairs and judges.',
    tasks: [
      'Work under the Director of Academics.',
      'Help write study guides for TuronMUN committees and choose debate motions.',
      'Help prepare chairs, judges and participants.',
      'Check academic content for accuracy.',
    ],
    hours: '3–5 h a week',
    period: 'Full year 2027',
    time: '3–5 hours a week, more before events',
    reportsTo: 'The Director of Academics',
    lookingFor: 'Strong research and writing. MUN or debate experience helps.',
    band: 'blue',
    formOption: 'Director Associate, Academics',
    oldAnchors: ['academics'],
  },
  {
    slug: 'operations-associate',
    group: 'director',
    name: 'Operations Associate',
    kicker: 'Director Associate',
    title: 'Operations',
    pitch: 'Venues, schedules, supplies and volunteers for every event.',
    tasks: [
      'Plan the logistics of every event.',
      'Handle venues, schedules and supplies.',
      'Coordinate the volunteers.',
      'Work closely with the Operations Director and the finance and logistics team.',
    ],
    hours: '4–6 h a week',
    period: 'Full year 2027',
    time: '4–6 hours a week, more in event weeks',
    reportsTo: 'The Operations Director',
    lookingFor: 'Someone based in Fergana who is good with plans, numbers and details, and calm on event day.',
    band: 'blue',
    formOption: 'Director Associate, Operations',
    oldAnchors: ['operations'],
  },
  {
    slug: 'turonmun-lead',
    group: 'lead',
    name: 'TuronMUN Project Lead',
    kicker: 'Project Lead',
    title: 'TuronMUN',
    pitch: 'Model UN. 8 conferences and 700+ delegates since 2024.',
    tasks: [
      'Run TuronMUN as its own project, from planning to event day.',
      'Set the timeline for the conference.',
      'Lead the TuronMUN team and make sure event day runs smoothly.',
      'Work with the Associates and report back to the Directors.',
    ],
    hours: '6–8 h a week',
    period: 'Spring and summer 2027',
    time: '6–8 hours a week during the season',
    reportsTo: 'The Directors',
    lookingFor: 'MUN experience as a delegate, chair or organiser, and the ability to lead a team through a full season.',
    band: 'gold',
    formOption: 'Project Lead, TuronMUN',
  },
  {
    slug: 'debate-lead',
    group: 'lead',
    name: 'Turon Debate Project Lead',
    kicker: 'Project Lead',
    title: 'Turon Debate',
    pitch: 'Running since November 2026, one tournament every month.',
    tasks: [
      'Run Turon Debate as its own project, from planning to event day.',
      'Set the timeline for the tournament.',
      'Lead the Turon Debate team and make sure event day runs smoothly.',
      'Work with the Associates and report back to the Directors.',
    ],
    hours: '4–6 h a week',
    period: 'All year, one tournament a month',
    time: '4–6 hours a week, more in tournament week',
    reportsTo: 'The Directors',
    lookingFor: 'Debate experience, and someone who can keep a steady monthly rhythm.',
    band: 'maroon',
    formOption: 'Project Lead, Turon Debate',
    oldAnchors: ['turon-debate-lead'],
  },
];

/** The role a /roles hash or ?role= value names (new slug or an old anchor), or null. */
export function findRole(slug: string | null | undefined): TeamRole | null {
  const s = (slug ?? '').replace(/^#/, '').trim().toLowerCase();
  if (!s) return null;
  return TEAM_ROLES.find(r => r.slug === s || r.oldAnchors?.includes(s)) ?? null;
}

/** Link to the join form with this role picked. */
export const applyHref = (role?: TeamRole | null) => (role ? `/apply?role=${role.slug}` : '/apply');

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');

/**
 * Answers to start the join form with: the role's option picked in the first
 * one-choice question that has it. Matches the option text exactly (ignoring
 * case, punctuation and word order), so "Project Lead, TuronMUN" and
 * "TuronMUN Project Lead" both match. Returns {} when nothing matches.
 */
export function preselectRole(questions: Question[], slug: string | null | undefined): Record<string, string> {
  const role = findRole(slug);
  if (!role) return {};
  const wanted = new Set([words(role.formOption), words(role.name)]);
  for (const q of questions) {
    if (q.type !== 'choice' || q.show_if) continue;
    const hit = (q.options ?? []).find(o => wanted.has(words(o)));
    if (hit) return { [q.id]: hit };
  }
  return {};
}
