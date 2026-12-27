import { sendProblem } from '@/lib/sendProblem';
import { tashkentDateTime } from '@/lib/tashkentTime';
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, ChevronRight, ChevronLeft, CheckCircle, Send, AlertCircle, Clock, Save } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { stepLabelsFor, useFormSettings } from '@/hooks/useFormSettings';
import FormLoadState from '@/components/registration/FormLoadState';
import { useFormAutosave } from '@/hooks/useFormAutosave';
import DynamicFormStep from '@/components/registration/DynamicFormStep';
import GuardianConsent from '@/components/GuardianConsent';
import { questionsForStep } from '@/lib/defaultQuestions';
import { extraAnswers, noteLine } from '@/lib/applicationNotes';
import { CONSENT_PROBLEM, consentMissing, consentNote } from '@/lib/consent';
import { useContent, useFill, rich } from '@/content/store';

import { getCurrentSeason, inSeason } from '@/lib/season';
import { confirmAction } from '@/components/admin/ConfirmDialog';

// ── Fallback constants (used when DB form_questions are empty) ──────────────

const TOTAL_STEPS = 4;

const STEP_SUBTITLES: Record<number, string> = {
  1: 'Please provide your basic information',
  2: 'Select your preferred role and committees',
  3: 'Tell us about your experience and motivation',
};

const EMPTY_FORM: Record<string, any> = {
  fullName: '',
  email: '',
  telegramUsername: '',
  institution: '',
  countryAndCity: '',
  rolePreference: '',
  committeePreference1: '',
  committeePreference2: '',
  munExperienceYears: '',
  previousChairExperience: '',
  whyChair: '',
  agreeToTerms: false,
};

export default function ChairApplication() {
  const regText = useContent('registration');
  const fill = useFill();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings: formSettings, loading: formLoading, failed: formFailed, refresh: reloadForm, isEffectivelyClosed, closedReason, deadlineSoon } = useFormSettings('chair');

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState<Record<string, any>>(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [alreadyApplied, setAlreadyApplied] = useState(false);

  // Autosave the chair form (survives refresh / accidental close).
  const { restoredAt, clearDraft } = useFormAutosave(
    'chair', user?.id, formData, setFormData, step, setStep,
  );

  // Pre-fill name + email from signed-in user, check for existing chair app
  useEffect(() => {
    if (!user) return;
    setFormData(prev => ({
      ...prev,
      email: user.email ?? '',
      fullName: prev.fullName || user.user_metadata?.full_name || user.user_metadata?.name || '', // keep a corrected or restored name
    }));
    // This season only: last season's application must not block a new one.
    getCurrentSeason().then(season => inSeason(supabase.from('applications')
      .select('id, application_type')
      .eq('user_id', user.id), season)
      .limit(20))
      .then(({ data }: { data: any[] | null }) => {
        if (data?.some((a: any) => a.application_type === 'chair')) {
          setAlreadyApplied(true);
        }
      });
  }, [user]);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  // ── Change handlers ────────────────────────────────────────────────────────
  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }));
  };

  const set = (field: string, value: string | boolean) =>
    setFormData(prev => ({ ...prev, [field]: value }));

  // Each page checks its own answers (DynamicFormStep).
  const [tried, setTried] = useState(false);
  const nextStep = () => setStep(s => Math.min(s + 1, TOTAL_STEPS));
  const prevStep = () => setStep(s => Math.max(s - 1, 1));

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!formData.agreeToTerms || consentMissing(!!formData.guardianConsent)) {
      setTried(true);
      document.querySelector<HTMLElement>(`[name="${formData.agreeToTerms ? 'guardianConsent' : 'agreeToTerms'}"]`)?.focus();
      return;
    }
    setIsSubmitting(true);
    try {
      const basePayload: Record<string, any> = {
        user_id: user?.id ?? null,
        full_name: formData.fullName,
        email: formData.email,
        telegram_username: formData.telegramUsername,
        institution: formData.institution,
        country: formData.countryAndCity,
        phone: '',
        experience: formData.munExperienceYears,
        committee_preference1: formData.committeePreference1,
        committee_preference2: formData.committeePreference2,
        committee_preference3: '',
        motivation: formData.whyChair,
        has_ielts: false,
        has_sat: false,
        discount_eligibility: 'None',
        fee_agreement: true,
        final_confirmation: true,
        payment_amount: 0,
        // Explicit status values — the DB CHECK constraints reject NULL,
        // and the column defaults aren't reliably set in production.
        status: 'pending',
        payment_status: 'pending',
        notes: (() => {
          const hardcoded: Array<[string, string]> = [
            ['Role Preference', formData.rolePreference],
            ['Previous Chair Experience', formData.previousChairExperience || 'None'],
          ];
          const hardcodedLabels = new Set(hardcoded.map(([l]) => l.toLowerCase()));
          // Map every visible dynamic question's answer into notes (skip
          // fields already promoted to columns or hardcoded above) so the
          // admin modal can surface every response the applicant gave.
          const STRUCTURED_KEYS = new Set([
            'fullName', 'email', 'telegramUsername', 'institution',
            'countryAndCity', 'committeePreference1', 'committeePreference2',
            'munExperienceYears', 'whyChair', 'agreeToTerms',
            'rolePreference', 'previousChairExperience',
          ]);
          const dynamicLines = extraAnswers(
            formSettings?.form_questions?.filter(q => !hardcodedLabels.has(q.label.toLowerCase())), formData, STRUCTURED_KEYS);
          return [
            ...hardcoded.map(([l, v]) => noteLine(l, v)),
            ...dynamicLines,
            consentNote(!!formData.guardianConsent),
          ].join('\n');
        })(),
      };

      const { error } = await supabase.from('applications')
        .insert({ ...basePayload, application_type: 'chair' });

      if (error) throw error;

      // Wipe the saved draft so a fresh visit starts from scratch.
      clearDraft();
      setSubmitted(true);
      toast({ title: 'Application sent', description: 'Your chair application has been received. We will be in touch soon.' });
    } catch (err: any) {
      toast({ title: 'Not sent yet', description: sendProblem(err), variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Early-return screens ───────────────────────────────────────────────────
  if (alreadyApplied) {
    return (
      <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
        <Navbar />
        <main className="flex-grow pt-20 flex items-center justify-center px-4">
          <div className="text-center max-w-md">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-diplomatic-900 mb-3">You have already applied</h1>
            <p className="text-neutral-600 mb-6">You have already submitted a chair application. Each person may only apply once per season.</p>
            <Link to="/" className="inline-block bg-diplomatic-700 text-white px-6 py-3 rounded-lg font-medium hover:bg-diplomatic-800 transition-colors">
              Back to Home
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (formLoading || formFailed) return <FormLoadState failed={formFailed} onRetry={reloadForm} />;

  if (isEffectivelyClosed) {
    return (
      <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
        <Navbar />
        <main className="flex-grow pt-20 pb-12 flex items-center justify-center px-4">
          <div className="text-center max-w-lg">
            <div className="w-16 h-16 bg-diplomatic-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <AlertCircle className="w-8 h-8 text-diplomatic-600" />
            </div>
            <h1 className="text-2xl font-bold text-diplomatic-900 mb-3">Chair applications are not open</h1>
            <p className="text-neutral-600 mb-6">{closedReason ?? 'Chair applications are not currently open.'}</p>
            <Link to="/" className="inline-block bg-diplomatic-700 text-white px-6 py-3 rounded-lg font-medium hover:bg-diplomatic-800 transition-colors">
              Back to Home
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
        <Navbar />
        <main className="flex-grow pt-20 flex items-center justify-center px-4">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center max-w-md">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
            <h1 className="text-3xl font-bold text-diplomatic-900 mb-3">We have your application</h1>
            <p className="text-neutral-600 mb-2">Thank you for applying to be a chair/staff at TuronMUN.</p>
            <p className="text-neutral-500 text-sm">We will review your application and reach out via Telegram or email.</p>
            <Link to="/" className="mt-6 inline-flex min-h-[44px] items-center font-semibold text-diplomatic-700 underline underline-offset-4">Back to the TuronMUN page</Link>
          </motion.div>
        </main>
        <Footer />
      </div>
    );
  }

  // ── Shared CSS helpers ─────────────────────────────────────────────────────

  // ── Step labels (use DB labels if available, else sensible defaults) ────────
  const stepLabels = stepLabelsFor('chair', formSettings?.step_labels);

  return (
    <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
      <Navbar />
      {/* The notes stay inside <main>: above it they'd be hidden under the fixed header. */}
      <main className="flex-grow pt-16 pb-12">
      {deadlineSoon && formSettings?.deadline && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-center gap-2 text-amber-800 text-sm">
          <Clock size={15} />
          <span>Application deadline: <strong>{tashkentDateTime(formSettings.deadline)}</strong> (Tashkent time)</span>
        </div>
      )}
      {/* Draft restored banner */}
      {restoredAt && !submitted && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 flex items-center justify-center gap-3 text-emerald-800 text-sm">
          <Save size={15} />
          <span>Restored your saved draft from <strong>{tashkentDateTime(restoredAt)}</strong>. You can carry on where you left off.</span>
          <button
            onClick={async () => {
              if (!(await confirmAction('The answers saved in this browser will be deleted.', { title: 'Start over?', confirmLabel: 'Start over', danger: true }))) return;
              clearDraft();
              window.location.reload();
            }}
            className="ml-2 min-h-[44px] shrink-0 px-2 font-medium text-emerald-800 underline hover:text-emerald-950"
          >
            Start over
          </button>
        </div>
      )}
        <div className="container max-w-2xl mx-auto px-4">
          {/* Header */}
          <div className="text-center mb-8 mt-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-diplomatic-100 text-diplomatic-700 text-sm font-semibold mb-4">
              <Shield className="w-4 h-4" />
              Chair Application
            </div>
            <h1 className="text-3xl md:text-4xl font-display font-bold text-diplomatic-900 mb-2">
              Apply as Chair or Co-Chair
            </h1>
            <p className="text-neutral-500 text-sm">{fill(regText.chair_form_subtitle)}</p>
          </div>

          {/* Progress bar */}
          <div className="flex items-center gap-2 mb-8">
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <React.Fragment key={i}>
                <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${i + 1 <= step ? 'bg-diplomatic-700 text-white' : 'bg-neutral-100 text-neutral-400'}`}>
                  {i + 1 < step ? '✓' : i + 1}
                </div>
                {i < TOTAL_STEPS - 1 && (
                  <div className={`flex-1 h-1 rounded-full transition-colors ${i + 1 < step ? 'bg-diplomatic-700' : 'bg-neutral-100'}`} />
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Form card */}
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
            >
              {step <= 3 && (
                <DynamicFormStep
                  stepTitle={`Step ${step}: ${stepLabels[step - 1]}`}
                  stepSubtitle={STEP_SUBTITLES[step]}
                  questions={questionsForStep('chair', formSettings?.form_questions, step)}
                  formData={formData}
                  handleChange={handleChange}
                  nextStep={nextStep}
                  prevStep={prevStep}
                  isFirst={step === 1}
                />
              )}

              {/* ── Step 4: Review & Submit (always hardcoded) ─────────────── */}
              {step === 4 && (
                <div className="bg-white rounded-2xl shadow-sm border border-neutral-100 p-6 md:p-8 space-y-6">
                  <h2 className="text-xl font-bold text-diplomatic-900 mb-4">Review & Submit</h2>
                  <div className="bg-diplomatic-50 rounded-xl p-4 space-y-2 text-sm">
                    {[
                      ['Name', formData.fullName],
                      ['Email', formData.email],
                      ['Telegram', formData.telegramUsername],
                      ['Institution', formData.institution],
                      ['Location', formData.countryAndCity],
                      ['Role', formData.rolePreference],
                      ['Committee 1', formData.committeePreference1],
                      ['Committee 2', formData.committeePreference2],
                      ['Experience', formData.munExperienceYears],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-4">
                        <span className="text-neutral-500 flex-shrink-0">{label}</span>
                        <span className="text-diplomatic-900 font-medium text-right">{value || '—'}</span>
                      </div>
                    ))}
                  </div>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      name="agreeToTerms"
                      checked={!!formData.agreeToTerms}
                      onChange={handleChange}
                      aria-required="true" aria-invalid={tried && !formData.agreeToTerms}
                      aria-describedby={tried && !formData.agreeToTerms ? 'agree-problem' : undefined}
                      className="mt-0.5 h-5 w-5 shrink-0"
                    />
                    <span className="text-sm text-neutral-600">
                      I confirm that the information provided is accurate. I understand that TuronMUN may contact me via Telegram or email about my application.
                    </span>
                  </label>
                  {tried && !formData.agreeToTerms && <p id="agree-problem" className="text-sm font-medium text-red-700">Please confirm this to send your application.</p>}
                  <GuardianConsent checked={!!formData.guardianConsent} onChange={v => set('guardianConsent', v)} problem={tried && consentMissing(!!formData.guardianConsent) ? CONSENT_PROBLEM : null} />
                </div>
              )}
            </motion.div>

          {step === 4 && (
            <div className="flex justify-between items-center mt-6">
              <button
                type="button"
                onClick={prevStep}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-neutral-200 text-neutral-600 font-medium text-sm hover:bg-neutral-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>

                <button type="button" onClick={handleSubmit} disabled={isSubmitting}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gold-400 hover:bg-gold-300 text-diplomatic-900 font-semibold text-sm transition-colors disabled:opacity-60">
                  <Send className="w-4 h-4" />
                  {isSubmitting ? 'Submitting…' : 'Submit Application'}
                </button>
            </div>
          )}

          <p className="text-center text-xs text-neutral-600 mt-4">
            <Link to="/register" className="inline-block py-2 text-sm text-diplomatic-700 underline underline-offset-2">← Back to registration</Link>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
