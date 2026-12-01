import React from 'react';
import { Check, Send } from 'lucide-react';
import type { DelegateStatus } from '@/lib/delegateStatus';

/** Where the delegate is, what to do next, and the whole path as numbered steps. */
export default function DelegateStatusCard({ status, telegramUrl, children }: { status: DelegateStatus; telegramUrl?: string; children?: React.ReactNode }) {
  const now = status.steps.findIndex(s => s.state === 'current');
  return (
    <section aria-labelledby="status-title">
      <h2 id="status-title" className="max-w-xl text-[1.25rem] font-semibold leading-snug sm:text-[1.375rem]">{status.title}</h2>
      <p className="mt-2 max-w-xl leading-relaxed text-desk-ink2">{status.text}</p>

      {status.needsPayment && telegramUrl && (
        <a href={telegramUrl} target="_blank" rel="noreferrer" className="desk-btn-gold mt-5">
          <Send className="h-4 w-4" aria-hidden /> Message us on Telegram
        </a>
      )}

      {status.steps.length > 0 && (
        <ol className="mt-7 max-w-md" aria-label="Your path to the conference">
          {status.steps.map((step, i) => (
            <li key={step.name} aria-current={step.state === 'current' ? 'step' : undefined}
              className="relative flex items-center gap-3.5 py-2 pl-0">
              {i < status.steps.length - 1 && (
                <span className={`absolute left-[13px] top-[2.1rem] h-[calc(100%-1.5rem)] w-px ${step.state === 'done' ? 'bg-desk-navy' : 'bg-desk-line-strong'}`} aria-hidden />
              )}
              <span className={`relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
                step.state === 'done' ? 'bg-desk-navy text-white'
                  : step.state === 'current' ? 'bg-desk-gold text-desk-deep'
                    : 'border border-desk-line-strong bg-white text-desk-muted'}`}>
                {step.state === 'done' ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={step.state === 'todo' ? 'text-desk-muted' : 'font-medium'}>{step.name}</span>
              {i === now && <span className="text-sm text-desk-gold-ink">next</span>}
              <span className="sr-only">{step.state === 'done' ? '(done)' : ''}</span>
            </li>
          ))}
        </ol>
      )}
      {children}
    </section>
  );
}
