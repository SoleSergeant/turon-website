import type { TeamMember } from '@/lib/teamPhoto';

/**
 * The groups on team.turon.one, in page order. team_members.team holds the
 * key; is_past moves anyone to "Contributed". Any other team value (older
 * rows) shows after these, under its own name.
 */
export interface TeamGroup {
  key: string;
  note: string;
  /** Dot and photo ring. */
  accent: string;
  /** Text in the group's colour on white (4.5:1 or more). */
  ink: string;
  /** Ring on the navy hero. */
  onDark: string;
}

export const TEAM_GROUPS: TeamGroup[] = [
  { key: 'Leadership', note: 'The President and Directors work across every project.', accent: '#F6A81C', ink: '#8A5A00', onDark: '#F6A81C' },
  { key: 'TuronMUN', note: 'Model UN conferences in Fergana since 2024.', accent: '#F6A81C', ink: '#8A5A00', onDark: '#F6A81C' },
  { key: 'Turon Debate', note: 'Debate tournaments since November 2026.', accent: '#800032', ink: '#800032', onDark: '#D6336C' },
  { key: 'Vibe Turon', note: 'An AI-aided hackathon, planned for March 2027.', accent: '#6741D9', ink: '#6741D9', onDark: '#9F86FF' },
  { key: 'Volunteers', note: 'They help at every Turon event, whichever project it is.', accent: '#013399', ink: '#013399', onDark: '#C9D6F5' },
];

export const TEAM_GROUP_KEYS = TEAM_GROUPS.map(g => g.key);

const OTHER: Omit<TeamGroup, 'key'> = { note: '', accent: '#8C9BBA', ink: '#42557E', onDark: '#C9D6F5' };

export const groupOf = (key: string): TeamGroup => TEAM_GROUPS.find(g => g.key === key) ?? { key, ...OTHER };

/** Current members by group, in page order (empty groups left out). Order inside a group: sort_order, then name. */
export function groupMembers(members: TeamMember[]): { group: TeamGroup; people: TeamMember[] }[] {
  const current = members.filter(m => !m.is_past);
  const keys = [...TEAM_GROUP_KEYS, ...Array.from(new Set(current.map(m => m.team))).filter(k => !TEAM_GROUP_KEYS.includes(k))];
  return keys
    .map(key => ({ group: groupOf(key), people: current.filter(m => m.team === key) }))
    .filter(g => g.people.length > 0);
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
