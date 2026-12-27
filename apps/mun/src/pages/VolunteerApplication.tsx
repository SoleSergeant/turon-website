import { sendProblem } from '@/lib/sendProblem';
import { tashkentDateTime } from '@/lib/tashkentTime';
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, ChevronRight, ChevronLeft, CheckCircle, Send, AlertCircle, Clock, Save, Wallet } from 'lucide-react';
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
import { extraAnswers } from '@/lib/applicationNotes';
import { CONSENT_PROBLEM, consentMissing, consentNote } from '@/lib/consent';
import { useContent, useFill, rich } from '@/content/store';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { confirmAction } from '@/components/admin/ConfirmDialog';

const TOTAL_STEPS = 3;
const STEP_SUBTITLES: Record<number, string> = {
  1: 'Tell us a bit about yourself',
  2: 'Tell us why you want to volunteer',
};

const EMPTY_FORM: Record<string, any> = {
  fullName: '',
  dateOfBirth: '',
  location: '',
  telegramOrPhone: '',
  schoolName: '',
  whatYouBring: '',
  anythingElse: '',
  commitToDeposit: '', // '' | 'yes' | 'no'
};

export default function VolunteerApplication() {
  const regText = useContent('registration');
  const fill = useFill();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings: formSettings, loading: formLoading, failed: formFailed, refresh: reloadForm, isEffectivelyClosed, closedReason, deadlineSoon } = useFormSettings('volunteer');

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState<Record<string, any>>(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [alreadyApplied, setAlreadyApplied] = useState(false);

  const depositAmount = formSettings?.fee_amount ?? 40000;

  const { restoredAt, clearDraft } = useFormAutosave(
    'volunteer', user?.id, formData, setFormData, step, setStep,
  );

  // Pre-fill name + check for existing volunteer application
  useEffect(() => {
    if (!user) return;
    setFormData(prev => ({
      ...prev,
      fullName: prev.fullName || user.user_metadata?.full_name || user.user_metadata?.name || '',
    }));
    // This season only: last season's application must not block a new one.
    getCurrentSeason().then(season => inSeason(supabase.from('volunteer_applications')
      .select('id')
      .eq('user_id', user.id), season)
      .limit(1))
      .then(({ data }: { data: any[] | null }) => {
        if (data && data.length > 0) setAlreadyApplied(true);
      });
  }, [user]);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  // ── Helpers ──────────────────────────────────────────────────────────
  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }));
  };

  // Each page checks its own answers (DynamicFormStep).
  const [tried, setTried] = useState(false);
  const nextStep = () => setStep(s => Math.min(s + 1, TOTAL_STEPS));
  const prevStep = () => setStep(s => Math.max(s - 1, 1));

  // ── Submit ───────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const noAnswer = formData.commitToDeposit !== 'yes' && formData.commitToDeposit !== 'no';
    if (noAnswer || consentMissing(!!formData.guardianConsent, formData.dateOfBirth)) {
      setTried(true);
      document.querySelector<HTMLElement>(`[name="${noAnswer ? 'commitToDeposit' : 'guardianConsent'}"]`)?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      // Collect any dynamic-question answers that aren't part of the fixed
      // S6 fieldset into `notes` so admins can see them.
      const HARDCODED_KEYS = new Set([
        'fullName', 'dateOfBirth', 'location', 'telegramOrPhone',
        'schoolName', 'whatYouBring', 'anythingElse', 'commitToDeposit',
      ]);
      const dynamicLines = extraAnswers(formSettings?.form_questions, formData, HARDCODED_KEYS);

      const payload = {
        user_id: user?.id ?? null,
        email: user?.email ?? '',
        full_name: formData.fullName.trim(),
        date_of_birth: formData.dateOfBirth,
        location: formData.location.trim(),
        telegram_or_phone: formData.telegramOrPhone.trim(),
        school_name: formData.schoolName.trim() || null,
        what_you_bring: formData.whatYouBring.trim(),
        anything_else: formData.anythingElse.trim() || null,
        commit_to_deposit: formData.commitToDeposit === 'yes',
        notes: [...dynamicLines, consentNote(!!formData.guardianConsent, formData.dateOfBirth)].join('\n'),
        status: 'pending',
        payment_status: 'pending',
      };

      const { error } = await supabase.from('volunteer_applications').insert(payload);
      if (error) throw error;

      clearDraft();
      setSubmitted(true);
      toast({ title: 'Application sent', description: 'Your volunteer application has been received. We will be in touch soon.' });
    } catch (err: any) {
      toast({ title: 'Not sent yet', description: sendProblem(err), variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Early-return screens ─────────────────────────────────────────────
  if (alreadyApplied) {
    return (
      <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
        <Navbar />
        <main className="flex-grow pt-20 flex items-center justify-center px-4">
          <div className="text-center max-w-md">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-diplomatic-900 mb-3">You have already applied</h1>
            <p className="text-neutral-600 mb-6">You have already submitted a volunteer application. Each person may only apply once per season.</p>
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
            <h1 className="text-2xl font-bold text-diplomatic-900 mb-3">Volunteer applications are not open</h1>
            <p className="text-neutral-600 mb-6">{closedReason ?? 'Volunteer applications are not currently open.'}</p>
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
            <p className="text-neutral-600 mb-2">Thank you for applying to volunteer at TuronMUN.</p>
            <p className="text-neutral-500 text-sm">We will review your application and reach out via Telegram or email.</p>
            <Link to="/" className="mt-6 inline-flex min-h-[44px] items-center font-semibold text-diplomatic-700 underline underline-offset-4">Back to the TuronMUN page</Link>
          </motion.div>
        </main>
        <Footer />
      </div>
    );
  }

  // Use admin-configured step labels when available, otherwise sensible defaults.
  const stepLabels = stepLabelsFor('volunteer', formSettings?.step_labels);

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
          <div className="text-center mb-6 mt-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-100 text-rose-700 text-sm font-semibold mb-4">
              <Heart className="w-4 h-4" />
              Volunteer Application
            </div>
            <h1 className="text-3xl md:text-4xl font-display font-bold text-diplomatic-900 mb-2">
              Volunteer at TuronMUN
            </h1>
            <p className="text-neutral-500 text-sm">{fill(regText.volunteer_form_subtitle)}</p>
          </div>

          {/* Deposit notice — surfaced up-front, like the S6 Google Form intro */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 flex items-start gap-3">
            <Wallet className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-amber-900">
              <strong>Participation fee:</strong> Selected volunteers pay a <strong>{depositAmount.toLocaleString()} UZS</strong> participation
              fee, which covers food, certificates and other event materials.
            </div>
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
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
            >
              {step <= 2 && (
                <DynamicFormStep
                  stepTitle={`Step ${step}: ${stepLabels[step - 1]}`}
                  stepSubtitle={STEP_SUBTITLES[step]}
                  questions={questionsForStep('volunteer', formSettings?.form_questions, step)}
                  formData={formData}
                  handleChange={handleChange}
                  nextStep={nextStep}
                  prevStep={prevStep}
                  isFirst={step === 1}
                />
              )}

              {/* ── Step 3: Commitment & Review (always hardcoded) ────── */}
              {step === 3 && (
                <div className="bg-white rounded-2xl shadow-sm border border-neutral-100 p-6 md:p-8 space-y-6">
                  <h2 className="text-xl font-bold text-diplomatic-900 mb-4">Commitment & Review</h2>

                  <div className="bg-diplomatic-50 rounded-xl p-4 space-y-2 text-sm">
                    {[
                      ['Name', formData.fullName],
                      ['Birthday', formData.dateOfBirth],
                      ['Location', formData.location],
                      ['Telegram / Phone', formData.telegramOrPhone],
                      ['School', formData.schoolName],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-4">
                        <span className="text-neutral-500 flex-shrink-0">{label}</span>
                        <span className="text-diplomatic-900 font-medium text-right">{value || '—'}</span>
                      </div>
                    ))}
                  </div>

                  <fieldset aria-describedby={tried && !formData.commitToDeposit ? 'commit-problem' : undefined}>
                    <legend className="text-sm font-medium text-diplomatic-800 mb-3">
                      Are you ready to commit to all requirements, including paying
                      the <strong>{depositAmount.toLocaleString()} UZS</strong> participation fee
                      which covers food, certificates and other event materials, if selected? *
                    </legend>
                    <div className="grid grid-cols-2 gap-3">
                      {(['yes', 'no'] as const).map(opt => {
                        const selected = formData.commitToDeposit === opt;
                        return (
                          <label
                            key={opt}
                            className={`flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all ${
                              selected
                                ? 'border-diplomatic-600 bg-diplomatic-50 ring-2 ring-diplomatic-200'
                                : 'border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="commitToDeposit"
                              value={opt}
                              checked={selected}
                              onChange={handleChange}
                              className="w-5 h-5 text-diplomatic-700 focus:ring-diplomatic-400"
                            />
                            <span className="text-sm font-medium capitalize text-diplomatic-900">{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                    {tried && !formData.commitToDeposit && <p id="commit-problem" className="mt-2 text-sm font-medium text-red-700">Please answer this question.</p>}
                  </fieldset>
                  <GuardianConsent dateOfBirth={formData.dateOfBirth} checked={!!formData.guardianConsent} onChange={v => setFormData(prev => ({ ...prev, guardianConsent: v }))} problem={tried && consentMissing(!!formData.guardianConsent, formData.dateOfBirth) ? CONSENT_PROBLEM : null} />
                </div>
              )}
            </motion.div>

          {step === 3 && (
            <div className="flex justify-between items-center mt-6">
              <button
                type="button"
                onClick={prevStep}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-neutral-200 text-neutral-600 font-medium text-sm hover:bg-neutral-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gold-400 hover:bg-gold-300 text-diplomatic-900 font-semibold text-sm transition-colors disabled:opacity-60"
                >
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
