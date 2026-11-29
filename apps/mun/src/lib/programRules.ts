/**
 * Pure helpers for Vibe Turon / Turon Research applications (no Supabase
 * here, so tests/program.test.ts can import it).
 */
import type { ProgramApplication, ProgramRound, ProgramStatus, Question } from './program';

export type RoundState = 'none' | 'unscheduled' | 'upcoming' | 'open' | 'closed';

/** A round is open when now is between opens_at and closes_at (both set). */
export function roundState(round: Pick<ProgramRound, 'opens_at' | 'closes_at'> | null, now = Date.now()): RoundState {
  if (!round) return 'none';
  const opens = round.opens_at ? Date.parse(round.opens_at) : NaN;
  const closes = round.closes_at ? Date.parse(round.closes_at) : NaN;
  if (isNaN(opens) || isNaN(closes)) return 'unscheduled';
  if (now < opens) return 'upcoming';
  if (now > closes) return 'closed';
  return 'open';
}

export const STATUS_LABELS: Record<ProgramStatus, string> = {
  pending: 'Pending', accepted: 'Accepted', waitlisted: 'Waitlisted', rejected: 'Rejected',
};

/** What the applicant sees. */
export const APPLICANT_STATUS: Record<ProgramStatus, { title: string; text: string }> = {
  pending: { title: 'Under review', text: 'We have your application. You can still change it until applications close.' },
  accepted: { title: 'Accepted', text: 'You have a place. We will send the details by email.' },
  waitlisted: { title: 'On the waiting list', text: 'All places are taken for now. We will email you if one opens.' },
  rejected: { title: 'Not accepted this time', text: 'Thank you for applying. We hope to see you next time.' },
};

/** Join codes: 6 characters, no look-alikes; accept lower case, spaces and dashes. */
export const normaliseCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export const newQuestionId = () => `q_${Math.random().toString(36).slice(2, 8)}`;

/** Problems with a questions list before saving, or null. */
export function questionProblem(questions: Question[]): string | null {
  const seen = new Set<string>();
  for (const [i, q] of questions.entries()) {
    if (!q.label.trim()) return `Question ${i + 1} needs a question.`;
    if (seen.has(q.id)) return `Question ${i + 1} has a duplicate id.`;
    seen.add(q.id);
    if (q.type === 'choice' && (q.options ?? []).filter(o => o.trim()).length < 2) return `Question ${i + 1} needs at least two choices.`;
  }
  return null;
}

/** Tidies questions before they are saved: trims text, drops empty choices and fields a type doesn't use. */
export function cleanQuestions(questions: Question[]): Question[] {
  return questions.map(q => {
    const out: Question = { id: q.id, label: q.label.trim(), type: q.type, required: !!q.required };
    if (q.help?.trim()) out.help = q.help.trim();
    if (q.type === 'choice') out.options = (q.options ?? []).map(o => o.trim()).filter(Boolean);
    return out;
  });
}

/** Labels of required questions left empty. */
export function missingAnswers(questions: Question[], answers: Record<string, string>): string[] {
  return questions.filter(q => q.required && !(answers[q.id] ?? '').trim()).map(q => q.label);
}

/** ISO → value for <input type="datetime-local"> in the browser's time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO, or null when empty. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export const formatWhen = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

/** Answers matched to the round's questions, then any answers to questions no longer listed. */
export function matchAnswers(questions: Question[], answers: Record<string, string>): { label: string; value: string }[] {
  const known = new Set(questions.map(q => q.id));
  return [
    ...questions.map(q => ({ label: q.label, value: answers[q.id] ?? '' })),
    ...Object.entries(answers).filter(([k]) => !known.has(k)).map(([k, v]) => ({ label: k, value: String(v ?? '') })),
  ];
}

/** One CSV row per person: team, status and contact details, then every answer. */
export function applicationsCsvRows(apps: ProgramApplication[], questions: Question[], teams: boolean) {
  const header = [
    ...(teams ? ['Team', 'Captain'] : []),
    'Name', 'Email', 'Phone', 'Telegram', 'School', 'Grade', 'City', 'Status', 'Applied',
    ...questions.map(q => q.label), 'Note',
  ];
  const rows = apps.flatMap(a => (a.program_members?.length ? a.program_members : [null]).map(m => [
    ...(teams ? [a.team_name ?? '', m?.is_captain ? 'yes' : ''] : []),
    m?.full_name ?? '', m?.email ?? '', m?.phone ?? '', m?.telegram ?? '', m?.school ?? '', m?.grade ?? '', m?.city ?? '',
    STATUS_LABELS[a.status] ?? a.status, new Date(a.created_at).toLocaleString('en-GB'),
    ...questions.map(q => a.answers?.[q.id] ?? ''), a.admin_notes ?? '',
  ]));
  return [header, ...rows];
}
