import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Problems = Record<string, string>;

const ProblemsContext = createContext<Problems>({});
const keyOf = (el: Element) => (el as HTMLInputElement).type === 'radio' ? (el as HTMLInputElement).name : el.id;

/** What the browser itself would refuse, in our words. */
function nativeProblem(el: Control): string | null {
  if (el.disabled || !el.willValidate) return null;
  const v = el.validity;
  if (v.valueMissing) {
    if (el.type === 'checkbox') return 'Please tick this box.';
    return el.type === 'radio' || el.tagName === 'SELECT' ? 'Please choose an option.' : 'Please fill this in.';
  }
  if (el.type === 'email' && v.typeMismatch) return 'Please check this email address.';
  if (el.type === 'url' && v.typeMismatch) return 'Please paste the whole link, starting with https://.';
  if (v.badInput || v.rangeUnderflow || v.rangeOverflow) return el.type === 'date' ? 'Please check this date.' : 'Please check this number.';
  const min = (el as HTMLInputElement).minLength;
  if (min > 0 && el.value && el.value.length < min) return `Use at least ${min} characters.`;
  return el.tagName !== 'SELECT' && el.required && !el.value.trim() && el.type !== 'checkbox' && el.type !== 'radio' ? 'Please fill this in.' : null;
}

/**
 * A form that says everything that is wrong at once, beside the fields, and moves to the first one,
 * instead of the browser's bubbles or one line at the bottom. It reads the fields' own rules
 * (`required`, `type`, `minLength`); `check` adds the rest, by field id. Every field with a rule
 * needs an id (radios: a name) and a `<FieldProblem of="that id" />` after it.
 */
export function CheckedForm({ onSubmit, check, children, className = '', ...rest }: Omit<React.FormHTMLAttributes<HTMLFormElement>, 'onSubmit'> & {
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  check?: () => Record<string, string | null | undefined | false>;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [problems, setProblems] = useState<Problems>({});

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const own = check?.() ?? {};
    const found: Problems = {};
    let first: HTMLElement | null = null;
    for (const el of Array.from(e.currentTarget.elements) as Control[]) {
      const key = keyOf(el);
      if (!key || found[key] || !('validity' in el)) continue;
      const problem = nativeProblem(el) || own[key];
      if (!problem) continue;
      found[key] = problem;
      first ??= el;
    }
    setProblems(found);
    if (first) {
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    onSubmit(e);
  };

  // The problem goes as soon as the person starts to fix it.
  const clear = (e: React.FormEvent<HTMLFormElement>) => {
    const key = keyOf(e.target as Element);
    if (key && problems[key]) setProblems(({ [key]: _gone, ...others }) => others);
  };

  useLayoutEffect(() => {
    for (const el of Array.from(ref.current?.elements ?? []) as HTMLElement[]) {
      const key = keyOf(el);
      if (!key) continue;
      const mark = `${key}-problem`;
      const others = (el.getAttribute('aria-describedby') ?? '').split(' ').filter(x => x && x !== mark);
      if (problems[key]) {
        el.setAttribute('aria-invalid', 'true');
        el.setAttribute('aria-describedby', [...others, mark].join(' '));
      } else if (el.getAttribute('aria-invalid')) {
        el.removeAttribute('aria-invalid');
        if (others.length) el.setAttribute('aria-describedby', others.join(' ')); else el.removeAttribute('aria-describedby');
      }
    }
  }, [problems]);

  return (
    <form {...rest} ref={ref} noValidate onSubmit={submit} onChange={clear} className={`checked-form ${className}`}>
      <ProblemsContext.Provider value={problems}>{children}</ProblemsContext.Provider>
    </form>
  );
}

/** The problem with one field, right under it. */
export function FieldProblem({ of }: { of: string }) {
  const problem = useContext(ProblemsContext)[of];
  return problem ? <span id={`${of}-problem`} className="mt-1 block text-sm font-medium text-red-700">{problem}</span> : null;
}
