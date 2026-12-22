import React from 'react';
import { Check } from 'lucide-react';
import { CustomButton } from '@/components/ui/custom-button';
import { useContent } from '@/content/store';

interface ConfirmationStepProps {
  fee: { originalFee: number; discount: number; finalFee: number };
}

const uzs = (n: number) => `${n.toLocaleString()} UZS`;

/** After sending: what we have, what happens next, what it costs. Nothing here promises an email. */
const ConfirmationStep: React.FC<ConfirmationStepProps> = ({ fee }) => {
  const general = useContent('general');
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-elegant sm:p-8">
      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
        <Check className="h-6 w-6 text-green-700" aria-hidden />
      </div>
      <h2 className="mb-2 font-display text-2xl font-semibold">We have your application</h2>
      <p className="text-neutral-700">There is nothing to pay now. You can check your application on your dashboard at any time.</p>

      <h3 className="mb-3 mt-8 text-lg font-semibold">What happens next</h3>
      <ol className="list-decimal space-y-2 pl-5 text-neutral-700">
        <li>The team reads your application.</li>
        <li>Your result appears on your dashboard, and we write to you by email or Telegram.</li>
        <li>If you are accepted, you pay the fee and we confirm your committee and country.</li>
      </ol>

      <h3 className="mb-3 mt-8 text-lg font-semibold">Your fee, if you are accepted</h3>
      <dl className="max-w-sm space-y-1 text-neutral-700">
        {fee.discount > 0 && (
          <>
            <div className="flex justify-between"><dt>Delegate fee</dt><dd className="tabular-nums">{uzs(fee.originalFee)}</dd></div>
            <div className="flex justify-between"><dt>Your discount</dt><dd className="tabular-nums">−{uzs(fee.discount)}</dd></div>
          </>
        )}
        <div className="flex justify-between border-t border-neutral-200 pt-2 font-bold text-diplomatic-900"><dt>To pay</dt><dd className="tabular-nums">{uzs(fee.finalFee)}</dd></div>
      </dl>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <CustomButton variant="primary" size="lg" to="/dashboard">Go to my dashboard</CustomButton>
        <CustomButton variant="outline" size="lg" to={general.telegram_url} external>Follow us on Telegram</CustomButton>
      </div>
    </div>
  );
};

export default ConfirmationStep;
