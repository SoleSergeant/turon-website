import React, { useRef, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { CustomButton } from '../ui/custom-button';
import GuardianConsent from '@/components/GuardianConsent';
import { CONSENT_PROBLEM, consentMissing } from '@/lib/consent';
import { HUB_URL } from '@/lib/domains';

interface AdditionalInfoStepProps {
  formData: { feeAgreement: string; finalConfirmation: boolean; agreeToTerms: boolean; guardianConsent: boolean; dateOfBirth: string };
  handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  calculateFee: () => { originalFee: number; discount: number; finalFee: number };
  handleSubmit: (e: React.FormEvent) => void;
  prevStep: () => void;
  isSubmitting?: boolean;
}

const Problem = ({ id, text }: { id: string; text?: string }) =>
  text ? <p id={id} className="mt-1 text-sm font-medium text-red-700">{text}</p> : null;

/** Last page: the fee, the confirmations and Submit. Says beside each question what is still missing. */
const AdditionalInfoStep: React.FC<AdditionalInfoStepProps> = ({ formData, handleChange, calculateFee, handleSubmit, prevStep, isSubmitting = false }) => {
  const fee = calculateFee();
  const [tried, setTried] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  const problems: Record<string, string> = {
    ...(formData.feeAgreement === 'Yes' ? {} : { feeAgreement: formData.feeAgreement === 'No' ? 'We can only take applications from people who can pay the fee if accepted. Write to us if the fee is a problem.' : 'Please answer this question.' }),
    ...(formData.finalConfirmation ? {} : { finalConfirmation: 'Please confirm this to send your application.' }),
    ...(formData.agreeToTerms ? {} : { agreeToTerms: 'Please confirm this to send your application.' }),
    ...(consentMissing(formData.guardianConsent, formData.dateOfBirth) ? { guardianConsent: CONSENT_PROBLEM } : {}),
  };
  const shown: Record<string, string> = tried ? problems : {};

  const send = (e: React.FormEvent) => {
    const first = Object.keys(problems)[0];
    if (!first) { handleSubmit(e); return; }
    e.preventDefault();
    setTried(true);
    card.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const box = (name: 'finalConfirmation' | 'agreeToTerms', label: React.ReactNode) => (
    <div>
      <label className="flex cursor-pointer items-start gap-3 py-1 text-sm text-neutral-700">
        <input type="checkbox" name={name} checked={formData[name]} onChange={handleChange} aria-required="true"
          aria-invalid={!!shown[name]} aria-describedby={shown[name] ? `${name}-problem` : undefined} className="mt-0.5 h-5 w-5 shrink-0" />
        <span>{label} *</span>
      </label>
      <div className="ml-8"><Problem id={`${name}-problem`} text={shown[name]} /></div>
    </div>
  );

  return (
    <div ref={card} className="rounded-xl border border-neutral-200 bg-white p-5 shadow-elegant sm:p-8">
      <h2 className="mb-6 font-display text-2xl font-semibold">Page 5: Fee and confirmation</h2>

      <fieldset aria-describedby={shown.feeAgreement ? 'feeAgreement-problem' : undefined}>
        <legend className="font-medium text-neutral-900">
          The delegate fee is {fee.originalFee.toLocaleString()} UZS
          {fee.discount > 0 && <>, or <strong>{fee.finalFee.toLocaleString()} UZS</strong> after your discount</>}
          . You pay it only if you are accepted. Is that all right? *
        </legend>
        <div className="mt-2">
          {([['Yes', 'Yes - I am aware and ready to pay upon acceptance'], ['No', 'No - I am not ready to pay']] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-neutral-700">
              <input type="radio" name="feeAgreement" value={value} checked={formData.feeAgreement === value} onChange={handleChange} className="h-5 w-5" />
              {label}
            </label>
          ))}
        </div>
        <Problem id="feeAgreement-problem" text={shown.feeAgreement} />
      </fieldset>

      <div className="mt-6 space-y-3 border-t border-neutral-200 pt-6">
        {box('finalConfirmation', 'I confirm that all information above is accurate and I am committed to participating if selected.')}
        {box('agreeToTerms', <>I agree to the <a href={`${HUB_URL}/privacy`} target="_blank" rel="noopener noreferrer" className="font-medium text-diplomatic-700 underline underline-offset-2">Privacy Policy</a>.</>)}
        <GuardianConsent
          dateOfBirth={formData.dateOfBirth} checked={formData.guardianConsent} problem={shown.guardianConsent}
          onChange={checked => handleChange({ target: { name: 'guardianConsent', type: 'checkbox', checked } } as unknown as React.ChangeEvent<HTMLInputElement>)}
        />
      </div>

      <div className="mt-8 flex justify-between">
        <CustomButton variant="outline" size="lg" type="button" onClick={prevStep} disabled={isSubmitting}><ArrowLeft aria-hidden /> Back</CustomButton>
        <CustomButton variant="primary" size="lg" type="button" onClick={send} disabled={isSubmitting}>
          {isSubmitting ? <><Loader2 className="animate-spin" /> Submitting…</> : 'Submit application'}
        </CustomButton>
      </div>
    </div>
  );
};

export default AdditionalInfoStep;
