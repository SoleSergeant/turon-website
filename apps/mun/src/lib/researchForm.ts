/** The Research School's application: its steps and what must be filled in. Pure (tests/researchForm.test.ts). */
import type { Question } from '@/lib/program';
import { visibleQuestions } from './programRules.ts';

export const GRADES = ['7 or below', '8', '9', '10', '11', 'Finished school'];
export const SCHOOL_GRADES = ['8', '9', '10', '11'];
export const REGIONS = ['Fergana', 'Andijan', 'Namangan', 'Another region'];
export const MIN_WORDS = 20;

export interface ResearchDraft {
  name: string; grade: string; school: string; region: string;
  answers: Record<string, string>;
}
export const EMPTY_DRAFT: ResearchDraft = { name: '', grade: '', school: '', region: '', answers: {} };

export type StepId = 'about' | 'write' | 'choose' | 'check';
export const STEP_TITLES: Record<StepId, string> = { about: 'About you', write: 'Your answers', choose: 'Time and internet', check: 'Check and send' };

/** Written questions first, then the ones with choices, wherever a lead put them in the round. */
export const stepQuestions = (questions: Question[], step: StepId, answers: Record<string, string>) =>
  visibleQuestions(questions, answers).filter(q => (step === 'write' ? q.type !== 'choice' : step === 'choose' ? q.type === 'choice' : false));

export function stepsOf(questions: Question[], answers: Record<string, string>): StepId[] {
  const has = (s: StepId) => stepQuestions(questions, s, answers).length > 0;
  return ['about', ...(has('write') ? ['write' as const] : []), ...(has('choose') ? ['choose' as const] : []), 'check'];
}

export const wordCount = (text: string | undefined) => (text ?? '').trim().split(/\s+/).filter(Boolean).length;

/** Problems on one step, by field ('name', 'grade', …, or the question's id). */
export function stepProblems(step: StepId, d: ResearchDraft, questions: Question[]): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 'about') {
    if (d.name.trim().length < 2) e.name = 'Write your name.';
    if (!d.grade) e.grade = 'Choose your grade.';
    else if (!SCHOOL_GRADES.includes(d.grade)) e.grade = 'The School is for grades 8–11.';
    if (!d.school.trim()) e.school = 'Write your school.';
    if (!d.region) e.region = 'Choose your region.';
  }
  for (const q of stepQuestions(questions, step, d.answers)) {
    const v = (d.answers[q.id] ?? '').trim();
    if (!v) { if (q.required) e[q.id] = q.type === 'choice' ? 'Choose one.' : `Write a few sentences${q.type === 'long' ? `, at least ${MIN_WORDS} words` : ''}.`; }
    else if (q.type === 'long' && q.required && wordCount(v) < MIN_WORDS) e[q.id] = `Tell us a little more, at least ${MIN_WORDS} words.`;
  }
  return e;
}
/** The first step with a problem, or null when everything is ready to send. */
export const firstProblem = (d: ResearchDraft, questions: Question[]): StepId | null =>
  stepsOf(questions, d.answers).find(s => Object.keys(stepProblems(s, d, questions)).length > 0) ?? null;

// ── After an acceptance ───────────────────────────────────────────────
export interface ResearchPlace {
  committed_at: string | null; adult_at: string | null; group_opened_at: string | null;
  parent_code: string; parent_agreed_at: string | null; parent_withdrawn_at: string | null;
  group_url: string | null; confirm_by: string | null;
}
/** What is still to do before week 1. The group step counts only once there is a link. */
export function thingsToDo(p: ResearchPlace): ('commit' | 'parent' | 'group')[] {
  return [
    ...(p.committed_at ? [] : ['commit' as const]),
    ...(p.adult_at || p.parent_agreed_at ? [] : ['parent' as const]),
    ...(p.group_url && !p.group_opened_at ? ['group' as const] : []),
  ];
}
