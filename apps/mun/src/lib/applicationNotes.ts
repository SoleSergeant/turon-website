/**
 * TuronMUN and volunteer applications keep answers without a column of their own in `notes`,
 * one "Question: answer" per line. An answer of several lines continues on indented lines.
 * Shared with the Android app (no browser code here).
 */
export interface NoteRow { label: string; value: string }

export function noteLine(label: string, value: unknown): string {
  const text = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : Array.isArray(value) ? value.join(', ') : String(value ?? '');
  // The label ends at the first colon, so it can't contain one.
  return `${label.replace(/\s*:\s*/g, ' - ').replace(/\s+/g, ' ').trim()}: ${text.trim().replace(/\s*\n\s*/g, '\n  ')}`;
}

export function parseNotes(notes: string | null | undefined): NoteRow[] {
  const rows: NoteRow[] = [];
  for (const raw of (notes ?? '').split('\n')) {
    if (!raw.trim()) continue;
    const last = rows[rows.length - 1];
    const m = /^\s/.test(raw) && last ? null : raw.trim().match(/^([^:]+):\s*(.*)$/);
    if (m) rows.push({ label: m[1].trim(), value: m[2].trim() });
    else if (last) last.value = `${last.value}\n${raw.trim()}`.trim();
  }
  return rows;
}

/** Lines for the answers to questions an admin added (or any the form has no column for). */
export function extraAnswers(
  questions: { name: string; label: string; visible: boolean; type?: string; order?: number; step?: number }[] | undefined,
  answers: Record<string, unknown>,
  known: Iterable<string>,
): string[] {
  const skip = new Set(known);
  return (questions ?? [])
    .filter(q => q.visible && q.type !== 'file' && !skip.has(q.name))
    .sort((a, b) => (a.step ?? 0) - (b.step ?? 0) || (a.order ?? 0) - (b.order ?? 0))
    .filter(q => { const v = answers[q.name]; return v != null && String(v).trim() !== ''; })
    .map(q => noteLine(q.label, answers[q.name]));
}
