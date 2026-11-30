/**
 * Committee preferences on the delegate form: up to three different committees,
 * but never more than there are. With 2 committees only two are asked for; with none
 * the form can't go on (committees are added in Admin → Committees first).
 */
export const PREF_FIELDS = ['committee_preference1', 'committee_preference2', 'committee_preference3'] as const;

export const neededPreferences = (committeeCount: number) => Math.max(0, Math.min(3, committeeCount));

/** 1-based position of a preference field, or 0 for any other field name. */
export const prefPosition = (name: string) => PREF_FIELDS.indexOf(name as typeof PREF_FIELDS[number]) + 1;

/** Is this preference field required, given how many committees exist? */
export const prefRequired = (name: string, committeeCount: number) => {
  const pos = prefPosition(name);
  return pos > 0 && pos <= neededPreferences(committeeCount);
};

const filled = (v: unknown) => typeof v === 'string' && v.trim() !== '' && v !== 'Not Selected';

/** Problem with the chosen preferences, or null. */
export function preferencesProblem(form: Record<string, unknown>, committeeCount: number): string | null {
  if (committeeCount === 0) return 'Committees have not been announced yet. Please check back soon.';
  const need = neededPreferences(committeeCount);
  for (let i = 0; i < need; i++) {
    if (!filled(form[PREF_FIELDS[i]])) {
      return need === 1 ? 'Please choose a committee.' : `Please choose ${need} different committees.`;
    }
  }
  return null;
}
