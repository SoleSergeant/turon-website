import { useEffect, useRef, useState } from 'react';

/** Answers typed so far, kept in this browser. One draft per form and per account. */
export const draftKey = (form: string, userId: string) => `turon:draft:${form}:${userId}`;

export function readDraft<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
export function writeDraft(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}
export function dropDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* storage blocked */ }
}

/** Saves `value` half a second after it changes, while `on`. Returns a function that deletes the draft. */
export function useDraft(key: string | null, value: unknown, on = true) {
  const done = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const text = JSON.stringify(value);
  const first = useRef(text);
  useEffect(() => {
    // Nothing typed yet: nothing to keep.
    if (!key || !on || done.current || text === first.current) return;
    timer.current = setTimeout(() => writeDraft(key, JSON.parse(text)), 500);
    return () => clearTimeout(timer.current);
  }, [key, on, text]);
  return () => { done.current = true; clearTimeout(timer.current); if (key) dropDraft(key); };
}

interface SavedDraft<T> {
  formData: T;
  step: number;
  savedAt: number;
}

/**
 * Persists a TuronMUN application form to localStorage as the applicant types,
 * and restores it on the next visit. The draft belongs to the signed-in account,
 * so the next person on a shared computer never sees it.
 *
 * Returns the time of the restored draft (or null) and clearDraft(): call that
 * after a successful submission so the next application starts fresh.
 */
export function useFormAutosave<T extends Record<string, any>>(
  form: string,
  userId: string | undefined,
  formData: T,
  setFormData: (next: T) => void,
  step: number,
  setStep: (next: number) => void,
) {
  const [restoredAt, setRestoredAt] = useState<Date | null>(null);
  const storageKey = userId ? draftKey(form, userId) : null;
  const ready = useRef(false);

  // ── Restore once we know who this is ────────────────────────────────
  useEffect(() => {
    ready.current = false;
    if (!storageKey) return;
    const saved = readDraft<SavedDraft<T>>(storageKey);
    if (saved?.formData && typeof saved.formData === 'object') {
      setFormData({ ...formData, ...saved.formData });
      if (typeof saved.step === 'number' && saved.step >= 1) setStep(saved.step);
      if (saved.savedAt) setRestoredAt(new Date(saved.savedAt));
    }
    // Only allow writes after the restore, so a saved draft is never replaced by an empty form.
    ready.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // ── Debounced write on change ───────────────────────────────────────
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const sent = useRef(false);
  useEffect(() => {
    if (!ready.current || !storageKey || sent.current) return;
    timer.current = setTimeout(() => writeDraft(storageKey, { formData, step, savedAt: Date.now() }), 500);
    return () => clearTimeout(timer.current);
  }, [formData, step, storageKey]);

  const clearDraft = () => {
    sent.current = true; // no late save after sending
    clearTimeout(timer.current);
    if (storageKey) dropDraft(storageKey);
    setRestoredAt(null);
  };

  return { restoredAt, clearDraft };
}
