import React, { useRef, useState } from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import { useCommittees } from '@/hooks/useCommittees';
import { fieldProblems } from '@/lib/requiredFields';
import type { FormQuestion } from '@/hooks/useFormSettings';
import LoadFailed from '@/components/LoadFailed';
import { neededPreferences } from '@/lib/committeePrefs';

interface DynamicFormStepProps {
  stepTitle: string;
  stepSubtitle?: string;
  questions: FormQuestion[];       // all questions for this step (visible + hidden)
  formData: Record<string, any>;
  handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  nextStep: () => void;
  prevStep: () => void;
  isFirst?: boolean;
}

const fieldCls = (problem?: string) =>
  `w-full rounded-lg border px-4 py-3 text-base focus:border-transparent focus:outline-none focus:ring-2 focus:ring-diplomatic-300 ${problem ? 'border-red-600' : 'border-neutral-300'}`;

/** One question: label, control, help text and the problem beside it. */
const FormField: React.FC<{
  q: FormQuestion;
  value: string;
  problem?: string;
  handleChange: DynamicFormStepProps['handleChange'];
  committees: ReturnType<typeof useCommittees>;
  exclude: string[];
}> = ({ q, value, problem, handleChange, committees, exclude }) => {
  const isCommittee = q.widget === 'committee_select';
  const described = [q.helpText ? `${q.name}-help` : '', problem ? `${q.name}-problem` : ''].filter(Boolean).join(' ') || undefined;
  const shared = {
    id: q.name, name: q.name, value, onChange: handleChange, required: q.required,
    'aria-invalid': !!problem, 'aria-describedby': described,
  };
  const options = isCommittee
    ? committees.committees.filter(c => c.name === value || !exclude.includes(c.name)).map(c => c.name)
    : q.options ?? [];
  return (
    <div>
      <label htmlFor={q.name} className="mb-1 block text-sm font-medium text-neutral-700">
        {q.label}
        {q.required ? <span className="text-red-600"> *</span> : <span className="ml-1 text-xs font-normal text-neutral-500">(Optional)</span>}
      </label>
      {isCommittee && committees.loading ? (
        <div className="h-12 animate-pulse rounded-lg bg-neutral-100" />
      ) : isCommittee || q.type === 'select' ? (
        <select {...shared} className={fieldCls(problem)}>
          <option value="">{q.placeholder ?? `Select ${q.label.toLowerCase()}`}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : q.type === 'textarea' ? (
        <textarea {...shared} rows={5} placeholder={q.placeholder ?? ''} className={fieldCls(problem)} />
      ) : (
        <input
          {...shared} type={q.type} readOnly={q.readonly} placeholder={q.placeholder ?? ''}
          className={`${fieldCls(problem)} ${q.readonly ? 'bg-neutral-50 text-neutral-600' : ''}`}
        />
      )}
      {q.helpText && <p id={`${q.name}-help`} className="mt-1 text-sm text-neutral-600">{q.helpText}</p>}
      {problem && <p id={`${q.name}-problem`} className="mt-1 text-sm font-medium text-red-700">{problem}</p>}
    </div>
  );
};

/**
 * One page of an application form. "Next Step" always works: when something is
 * missing it stays on the page, says so beside each field and moves to the first one.
 */
const DynamicFormStep: React.FC<DynamicFormStepProps> = ({
  stepTitle, stepSubtitle, questions, formData, handleChange, nextStep, prevStep, isFirst = false,
}) => {
  const committees = useCommittees();
  const committeeCount = committees.committees.length;
  const [tried, setTried] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  const asked = questions
    .filter(q => q.visible && q.widget !== 'photo_upload' && q.type !== 'file') // photos are not part of the application
    .sort((a, b) => a.order - b.order);
  const committeeQs = asked.filter(q => q.widget === 'committee_select');
  // Never ask for more preferences than there are committees (see lib/committeePrefs.ts).
  const visible = asked.filter(q => q.widget !== 'committee_select' || committees.loading || committees.failed || committeeQs.indexOf(q) < neededPreferences(committeeCount));
  const chosen = committeeQs.map(q => formData[q.name]).filter(Boolean);
  const noCommittees = committeeQs.length > 0 && !committees.loading && !committees.failed && committeeCount === 0;

  const problems = fieldProblems(visible.filter(q => q.required), formData);
  const shown = tried ? problems : {};
  const count = Object.keys(shown).length;

  const next = () => {
    const first = Object.keys(problems)[0];
    if (!first) { nextStep(); return; }
    setTried(true);
    card.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  return (
    <div ref={card} className="rounded-xl border border-neutral-200 bg-white p-5 shadow-elegant sm:p-8">
      <h2 className="mb-2 font-display text-2xl font-semibold">{stepTitle}</h2>
      {stepSubtitle && <p className="mb-6 text-neutral-600">{stepSubtitle}</p>}

      {committeeQs.length > 0 && committees.failed && <LoadFailed what="the committees" onRetry={committees.refresh} className="mb-6" />}
      {noCommittees && (
        <p role="alert" className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Committees have not been announced yet. Please check back soon.
        </p>
      )}
      <div className="space-y-6">
        {visible.map(q => (
          <FormField
            key={q.id} q={q} value={formData[q.name] ?? ''} problem={shown[q.name]} handleChange={handleChange}
            committees={committees} exclude={chosen.filter(v => v !== formData[q.name])}
          />
        ))}
      </div>

      <p aria-live="polite" className="mt-6 text-sm font-medium text-red-700 empty:hidden">
        {count > 0 ? `${count} ${count === 1 ? 'answer still needs' : 'answers still need'} your attention.` : ''}
      </p>
      <div className="mt-6 flex justify-between">
        {!isFirst ? (
          <button type="button" onClick={prevStep}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50">
            <ArrowLeft size={16} /> Back
          </button>
        ) : <div />}
        <button type="button" onClick={next} disabled={noCommittees || (committeeQs.length > 0 && (committees.loading || committees.failed))}
          className="btn-primary min-h-[44px]">
          Next Step <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
};

export default DynamicFormStep;
