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

/** At most this many questions in a round (the database checks it too). */
export const MAX_QUESTIONS = 60;

const trimmedOptions = (q: Question) => (q.options ?? []).map(o => o.trim()).filter(Boolean);

/** One-choice questions before position `index` that a question there can depend on. */
export function choiceQuestionsBefore(questions: Question[], index: number): Question[] {
  return questions.slice(0, index).filter(q => q.type === 'choice' && trimmedOptions(q).length > 0);
}

/** Problems with a questions list before saving, or null. */
export function questionProblem(questions: Question[]): string | null {
  if (questions.length > MAX_QUESTIONS) return `At most ${MAX_QUESTIONS} questions.`;
  const seen = new Set<string>();
  for (const [i, q] of questions.entries()) {
    if (!q.label.trim()) return `Question ${i + 1} needs a question.`;
    if (seen.has(q.id)) return `Question ${i + 1} has a duplicate id.`;
    seen.add(q.id);
    if (q.type === 'choice' && trimmedOptions(q).length < 2) return `Question ${i + 1} needs at least two choices.`;
    if (q.show_if) {
      const target = questions.find(x => x.id === q.show_if!.question);
      const at = target ? questions.indexOf(target) : -1;
      if (!target || at >= i || target.type !== 'choice') return `Question ${i + 1} is asked only after an answer to a question that isn't above it any more. Choose who sees it again.`;
      const opts = trimmedOptions(target);
      const values = q.show_if.values.map(v => v.trim()).filter(Boolean);
      if (!values.length) return `Question ${i + 1}: pick at least one answer under "Who sees this", or choose Everyone.`;
      const gone = values.find(v => !opts.includes(v));
      if (gone) return `Question ${i + 1} is asked only after "${gone}", which isn't a choice in question ${at + 1} any more.`;
    }
  }
  return null;
}

/** Questions this applicant is asked, given their answers so far (in form order). */
export function visibleQuestions(questions: Question[], answers: Record<string, string>): Question[] {
  const shown = new Set<string>();
  return questions.filter(q => {
    const c = q.show_if;
    const ok = !c || (shown.has(c.question) && c.values.includes((answers[c.question] ?? '').trim()));
    if (ok) shown.add(q.id);
    return ok;
  });
}

/** Only the answers to questions this applicant is asked (what is saved). */
export function visibleAnswers(questions: Question[], answers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const q of visibleQuestions(questions, answers)) if (answers[q.id] !== undefined) out[q.id] = answers[q.id];
  return out;
}

/**
 * The options of question `id` were edited from `before` to `after`. When the
 * count is the same, an option that changed in place was renamed, so the
 * "Who sees this" choices that named it follow the new name.
 */
export function followRenamedOptions(questions: Question[], id: string, before: string[], after: string[]): Question[] {
  if (before.length !== after.length) return questions;
  const renamed = new Map<string, string>();
  before.forEach((o, i) => { const a = o.trim(), b = after[i].trim(); if (a && b && a !== b) renamed.set(a, b); });
  if (!renamed.size) return questions;
  return questions.map(q => (q.show_if?.question === id
    ? { ...q, show_if: { ...q.show_if, values: q.show_if.values.map(v => renamed.get(v) ?? v) } }
    : q));
}

/** Tidies questions before they are saved: trims text, drops empty choices and fields a type doesn't use. */
export function cleanQuestions(questions: Question[]): Question[] {
  return questions.map(q => {
    const out: Question = { id: q.id, label: q.label.trim(), type: q.type, required: !!q.required };
    if (q.help?.trim()) out.help = q.help.trim();
    if (q.type === 'choice') out.options = trimmedOptions(q);
    if (q.show_if) out.show_if = { question: q.show_if.question, values: [...new Set(q.show_if.values.map(v => v.trim()).filter(Boolean))] };
    return out;
  });
}

/** Labels of required questions left empty (only those this applicant is asked). */
export function missingAnswers(questions: Question[], answers: Record<string, string>): string[] {
  return visibleQuestions(questions, answers).filter(q => q.required && !(answers[q.id] ?? '').trim()).map(q => q.label);
}

// Uzbekistan is UTC+5 all year.
const TASHKENT_OFFSET = 5 * 3_600_000;

/** ISO → value for <input type="datetime-local">, in Tashkent time whatever the computer is set to. */
export function toTashkentInput(iso: string | null | undefined): string {
  const t = iso ? new Date(iso).getTime() : NaN;
  return isNaN(t) ? '' : new Date(t + TASHKENT_OFFSET).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value, read as Tashkent time → ISO, or null when empty. */
export function fromTashkentInput(value: string): string | null {
  const t = value ? new Date(`${value.slice(0, 16)}:00Z`).getTime() : NaN;
  return isNaN(t) ? null : new Date(t - TASHKENT_OFFSET).toISOString();
}

export const formatWhen = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' }) : '';

/**
 * Answers matched to the round's questions this applicant was asked (role
 * questions for other roles are left out), then any answers to questions no
 * longer listed. `all` is the round's full list when `questions` is a subset.
 */
export function matchAnswers(questions: Question[], answers: Record<string, string>, all: Question[] = questions): { label: string; value: string }[] {
  const known = new Set(all.map(q => q.id));
  const asked = new Set(visibleQuestions(all, answers).map(q => q.id));
  return [
    ...questions.filter(q => asked.has(q.id) || answers[q.id]).map(q => ({ label: q.label, value: answers[q.id] ?? '' })),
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
