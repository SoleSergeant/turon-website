/** Which required answers are missing, and what to say beside each field. */
export type RequiredField = { name: string; label: string; type?: string; minLength?: number };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function fieldProblem(field: RequiredField, value: unknown): string | null {
  if (typeof value === 'boolean') return null;
  const text = value === undefined || value === null ? '' : String(value).trim();
  if (text === '' || text === 'Not Selected') return field.type === 'select' ? 'Please choose an option.' : 'Please fill this in.';
  if (field.type === 'email' && !EMAIL.test(text)) return 'Please check this email address.';
  if (field.minLength && text.length < field.minLength) return `Please write at least ${field.minLength} characters (now ${text.length}).`;
  return null;
}

/** { fieldName: problem } for every field that needs attention, in the order given. */
export function fieldProblems(fields: RequiredField[], values: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const p = fieldProblem(f, values[f.name]);
    if (p) out[f.name] = p;
  }
  return out;
}
