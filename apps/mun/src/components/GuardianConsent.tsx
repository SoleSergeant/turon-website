import { useId } from 'react';
import { consentQuestion } from '@/lib/consent';
import { HUB_URL } from '@/lib/domains';
import { FieldProblem } from '@/components/CheckedForm';

/**
 * Age / parent or guardian question. With a date of birth it appears only for
 * people under 16; without one it asks everyone. Nothing renders when it isn't needed.
 */
export default function GuardianConsent({ dateOfBirth, checked, onChange, problem, className = 'text-sm text-neutral-700', linkClass = 'font-medium text-diplomatic-700 underline underline-offset-2' }: {
  dateOfBirth?: string | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Shown beside the box after a try to send without it. */
  problem?: string | null;
  className?: string;
  linkClass?: string;
}) {
  const id = useId();
  const q = consentQuestion(dateOfBirth);
  if (q === 'none') return null;
  return (
    <div className={className}>
      <label className="flex cursor-pointer items-start gap-3 py-1">
        <input
          id="guardian-consent"
          type="checkbox"
          name="guardianConsent"
          checked={checked}
          onChange={e => onChange(e.target.checked)}
          aria-required="true"
          aria-invalid={!!problem}
          aria-describedby={`${id}-note${problem ? ` ${id}-problem` : ''}`}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-neutral-400"
        />
        <span>
          {q === 'guardian'
            ? 'My parent or guardian knows I am applying and agrees that Turon can use the details in this form.'
            : 'I am 16 or older, or my parent or guardian knows I am applying and agrees that Turon can use the details in this form.'} *
        </span>
      </label>
      <p id={`${id}-note`} className="ml-8 text-xs opacity-80">
        {q === 'guardian' ? 'We ask because you are under 16. ' : ''}
        <a href={`${HUB_URL}/privacy`} target="_blank" rel="noopener noreferrer" className={linkClass}>How we use your details</a>
      </p>
      {problem && <p id={`${id}-problem`} className="ml-8 mt-1 text-sm font-medium text-red-700">{problem}</p>}
      <div className="ml-8"><FieldProblem of="guardian-consent" /></div>
    </div>
  );
}
