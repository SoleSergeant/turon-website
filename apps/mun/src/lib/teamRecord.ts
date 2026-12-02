/**
 * The team member's service record (team.turon.one/dashboard) and the public
 * letter check (team.turon.one/verify/CODE). Data comes from
 * my_service_record() / verify_team_letter() (migration 082). Dates are kept
 * to the month: 'YYYY-MM-01'. Pure helpers (tested); the calls are in teamRecordApi.ts.
 */
export interface ServiceEntry {
  role: string;
  team: string;
  started_on: string | null;
  ended_on: string | null;
}

export interface TeamRecord {
  id?: string;
  name: string;
  role: string | null;
  team: string;
  is_past: boolean;
  is_visible?: boolean;
  joined_on: string | null;
  left_on: string | null;
  photo_url?: string | null;
  photo_x?: number;
  photo_y?: number;
  photo_zoom?: number;
  verify_code: string;
  history: ServiceEntry[];
  president: string | null;
}

/** One line of the record: a role over a period. `current` = still held. */
export interface ServiceLine extends ServiceEntry {
  current: boolean;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const parse = (d: string | null | undefined) => {
  const m = d ? /^(\d{4})-(\d{2})/.exec(d) : null;
  return m ? { y: Number(m[1]), m: Number(m[2]) } : null;
};

/** '2025-03-01' → 'March 2025'. */
export const formatMonth = (d: string | null | undefined) => {
  const p = parse(d);
  return p && p.m >= 1 && p.m <= 12 ? `${MONTHS[p.m - 1]} ${p.y}` : '';
};

/** '2025-03' (from <input type="month">) ↔ '2025-03-01' (database). */
export const monthToDate = (v: string) => (/^\d{4}-\d{2}$/.test(v) ? `${v}-01` : null);
export const dateToMonth = (d: string | null | undefined) => (d && /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : '');

const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const earlier = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

/**
 * Earlier roles in the order they were held: by start month, then end month.
 * A role with only an end month sorts by that; roles with no dates go last.
 */
export function sortEntries<T extends Pick<ServiceEntry, 'started_on' | 'ended_on'>>(entries: T[]): T[] {
  const key = (e: T) => e.started_on || e.ended_on || '';
  return [...entries].sort((a, b) => {
    const ka = key(a), kb = key(b);
    if (!ka || !kb) return ka ? -1 : kb ? 1 : 0;
    return ka.localeCompare(kb) || (a.ended_on || '9999').localeCompare(b.ended_on || '9999');
  });
}

/** Earlier roles first, then the role held now (or last, for former members). */
export function serviceLines(r: Pick<TeamRecord, 'role' | 'team' | 'is_past' | 'joined_on' | 'left_on' | 'history'>): ServiceLine[] {
  const history = sortEntries(r.history || []);
  const lastEnd = history.reduce<string | null>((acc, h) => later(acc, h.ended_on), null);
  const current: ServiceLine = {
    role: r.role?.trim() || (r.team === 'Volunteers' ? 'Volunteer' : 'Team member'),
    team: r.team,
    started_on: history.length ? lastEnd ?? r.joined_on : r.joined_on,
    ended_on: r.is_past ? r.left_on : null,
    current: !r.is_past,
  };
  return [...history.map(h => ({ ...h, current: false })), current];
}

/**
 * The whole time on the team: from the earliest month on the record (the join
 * date or any earlier role's start, whichever is first) to now, or for former
 * members to the latest month on the record (leave date or a role's end).
 */
export function serviceSpan(r: Pick<TeamRecord, 'is_past' | 'joined_on' | 'left_on' | 'history'>): { from: string | null; to: string | null; current: boolean } {
  const history = r.history || [];
  const from = history.reduce<string | null>((acc, h) => earlier(acc, h.started_on ?? h.ended_on), r.joined_on);
  const to = r.is_past ? history.reduce<string | null>((acc, h) => later(acc, h.ended_on), r.left_on) : null;
  return { from, to, current: !r.is_past };
}

/** When they joined: the earliest month on the record. */
export const memberSince = (r: Pick<TeamRecord, 'is_past' | 'joined_on' | 'left_on' | 'history'>) => serviceSpan(r).from;

/** Length of the whole span, e.g. '1 year 3 months' ('' when there are no dates). */
export function serviceLength(r: Pick<TeamRecord, 'is_past' | 'joined_on' | 'left_on' | 'history'>, today = new Date()): string {
  const s = serviceSpan(r);
  if (!s.from || (!s.current && !s.to)) return '';
  return formatLength(monthsBetween(s.from, s.to, today));
}

/** 'March 2025 – now', 'March 2025 – June 2026', 'Until June 2026', or '' (no dates). */
export function period(l: Pick<ServiceLine, 'started_on' | 'ended_on' | 'current'>): string {
  const from = formatMonth(l.started_on);
  const to = l.current ? 'now' : formatMonth(l.ended_on);
  if (from && to) return `${from} – ${to}`;
  if (from) return `From ${from}`;
  if (to && !l.current) return `Until ${to}`;
  return '';
}

/** Whole months from `from` to `to` (or `today`), counting both ends' months as begun. */
export function monthsBetween(from: string | null, to: string | null, today = new Date()): number | null {
  const a = parse(from);
  const b = parse(to) ?? { y: today.getFullYear(), m: today.getMonth() + 1 };
  if (!a) return null;
  const n = (b.y - a.y) * 12 + (b.m - a.m);
  return n >= 0 ? n : null;
}

/** 15 → '1 year 3 months'; 0 → 'less than a month'. */
export function formatLength(months: number | null): string {
  if (months === null) return '';
  if (months < 1) return 'less than a month';
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ');
}

/** How a role reads in a sentence: 'Director', 'Head of Media, TuronMUN'. */
export const rolePhrase = (l: Pick<ServiceEntry, 'role' | 'team'>) =>
  ['Leadership', 'Volunteers'].includes(l.team) ? l.role : `${l.role}, ${l.team}`;

/** The public address of a letter check. */
export const verifyPath = (code: string) => `/verify/${encodeURIComponent(code)}`;
