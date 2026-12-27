import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { tashkentDate } from '@/lib/tashkentTime';

// ── Types ──────────────────────────────────────────────────────────────────────
export interface CustomQuestion {
  id: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'checkbox';
  required: boolean;
  options?: string[];   // for type === 'select'
  step?: number;        // which step to inject the question into (optional)
}

export interface FormQuestion {
  id: string;
  step: number;          // 1-5 which step this belongs to
  order: number;         // display order within step
  name: string;          // formData field key
  label: string;
  type: 'text' | 'email' | 'tel' | 'date' | 'textarea' | 'select' | 'file';
  placeholder?: string | null;
  helpText?: string | null;
  required: boolean;
  visible: boolean;
  options?: string[];    // for select type
  system?: boolean;      // built-in questions (can hide/edit but not delete)
  readonly?: boolean;    // e.g. email field
  widget?: string;       // 'photo_upload' | 'committee_select'
  minLength?: number;    // shortest answer accepted (built-in questions only)
}

export const DEFAULT_STEP_LABELS = ['Personal Info', 'Experience', 'Committees', 'Essays', 'Details'];

const OWN_STEP_LABELS = {
  delegate: DEFAULT_STEP_LABELS,
  chair: ['Personal Info', 'Role & Committees', 'Experience', 'Review'],
  volunteer: ['Personal Info', 'Motivation', 'Commitment'],
};
/** A form's page names. Rows that still hold the delegate form's names (the column default) use the form's own. */
export const stepLabelsFor = (form: keyof typeof OWN_STEP_LABELS, saved?: string[] | null): string[] => {
  const own = OWN_STEP_LABELS[form];
  if (!saved?.length || saved.join() === DEFAULT_STEP_LABELS.join()) return own;
  return own.map((label, i) => saved[i] || label);
};

export interface FormSettings {
  id: string;
  form_type: 'delegate' | 'chair' | 'volunteer';
  is_open: boolean;
  closed_message: string;
  opens_at: string | null;         // ISO string or null — when applications open
  deadline: string | null;         // ISO string or null — when applications close
  max_capacity: number | null;
  fee_amount: number;
  ielts_discount: number;
  sat_discount: number;
  returning_discount: number;      // off the fee for past delegates (checked on the server)
  custom_questions: CustomQuestion[];
  step_labels: string[];           // editable labels for the 5 form steps
  form_questions: FormQuestion[];  // full configurable question list
  updated_at: string;
  updated_by: string | null;
}

const DEFAULTS: Omit<FormSettings, 'id' | 'updated_at' | 'updated_by'> = {
  form_type: 'delegate',
  is_open: false,
  closed_message: 'Applications are currently closed. Check our Telegram channel for updates.',
  opens_at: null,
  deadline: null,
  max_capacity: null,
  fee_amount: 90000,
  ielts_discount: 10000,
  sat_discount: 10000,
  returning_discount: 0,
  custom_questions: [],
  step_labels: [...DEFAULT_STEP_LABELS],
  form_questions: [],
};

// ── Hook ───────────────────────────────────────────────────────────────────────
export const useFormSettings = (formType: 'delegate' | 'chair' | 'volunteer') => {
  const [settings, setSettings] = useState<FormSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [approvedCount, setApprovedCount] = useState(0);

  const fetch = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      // This season's approved count for the form. Visitors can't read other
      // people's applications, so it comes from a counts-only RPC (043).
      const approvedCountQuery = supabase.rpc('form_approved_count', { p_form_type: formType })
        .then(({ data }: { data: number | null }) => ({ count: data ?? 0 }));

      const [{ data: settingsData, error }, { count }] = await Promise.all([
        supabase.from('form_settings')
          .select('*')
          .eq('form_type', formType)
          .single(),
        approvedCountQuery,
      ]);

      if (settingsData) setSettings(settingsData as unknown as FormSettings); // JSON columns typed by hand
      if (error) setFailed(true);
      setApprovedCount(count ?? 0);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [formType]);

  useEffect(() => { fetch(); }, [fetch]);

  // ── Derived: is the form effectively closed? ──────────────────────────────
  // Decided when the settings load, not on every render: a deadline that passes while somebody
  // is typing must not make the form disappear. The server refuses it on sending, with the reason.
  const isEffectivelyClosed = useMemo(() => {
    if (!settings) return true;
    if (!settings.is_open) return true;
    // Not open yet — opens at a future date
    if (settings.opens_at && new Date(settings.opens_at) > new Date()) return true;
    if (settings.deadline && new Date(settings.deadline) < new Date()) return true;
    if (settings.max_capacity !== null && approvedCount >= settings.max_capacity) return true;
    return false;
  }, [settings, approvedCount]);

  const closedReason = (() => {
    if (!settings) return settings === null ? null : settings?.closed_message;
    if (!settings.is_open) return settings.closed_message;
    if (settings.opens_at && new Date(settings.opens_at) > new Date())
      return `Applications open on ${tashkentDate(settings.opens_at)}.`;
    if (settings.deadline && new Date(settings.deadline) < new Date())
      return `The application deadline passed on ${tashkentDate(settings.deadline)}.`;
    if (settings.max_capacity !== null && approvedCount >= settings.max_capacity)
      return `All ${settings.max_capacity} spots have been filled.`;
    return null;
  })();

  // Open in the future → not open yet
  const notOpenYet = !!(settings?.opens_at && new Date(settings.opens_at) > new Date());

  // Deadline is within 48 h but not yet passed
  const deadlineSoon = !!(
    settings?.deadline &&
    !isEffectivelyClosed &&
    new Date(settings.deadline).getTime() - Date.now() < 48 * 60 * 60 * 1000
  );

  return { settings, loading, failed, isEffectivelyClosed, closedReason, deadlineSoon, notOpenYet, approvedCount, refresh: fetch };
};
