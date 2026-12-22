/**
 * Parent or guardian consent (privacy policy: under 16). Forms that ask for a
 * date of birth only show the question to people under 16; the others ask
 * everyone to confirm one of the two.
 */
export const CONSENT_AGE = 16;

/** Full years between a YYYY-MM-DD birthday and today, or null when it isn't a usable date. */
export function ageOn(dateOfBirth: string | null | undefined, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateOfBirth ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const before = today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d);
  const age = today.getFullYear() - y - (before ? 1 : 0);
  return age >= 0 && age < 120 ? age : null;
}

export type ConsentQuestion = 'none' | 'guardian' | 'either';

/** What to ask: nothing (16 or older), a guardian's yes (under 16), or "either" when the age isn't known. */
export function consentQuestion(dateOfBirth?: string | null, today = new Date()): ConsentQuestion {
  const age = ageOn(dateOfBirth, today);
  if (age === null) return 'either';
  return age < CONSENT_AGE ? 'guardian' : 'none';
}

export const consentMissing = (agreed: boolean, dateOfBirth?: string | null, today = new Date()) =>
  !agreed && consentQuestion(dateOfBirth, today) !== 'none';

export const CONSENT_PROBLEM = 'Please confirm the age and parent or guardian question.';

/** Line kept with the application, so the team can see it was asked. */
export function consentNote(agreed: boolean, dateOfBirth?: string | null, today = new Date()): string {
  const q = consentQuestion(dateOfBirth, today);
  if (q === 'none') return `Parent or guardian consent: not needed (${CONSENT_AGE} or older)`;
  if (!agreed) return 'Parent or guardian consent: not confirmed';
  return q === 'guardian' ? 'Parent or guardian consent: confirmed by the applicant' : `Parent or guardian consent: confirmed (${CONSENT_AGE} or older, or a guardian agreed)`;
}
