import React from 'react';

type Decision = 'approved' | 'waitlisted' | 'rejected';
const CHOICES: { value: Decision; label: string; on: string }[] = [
  { value: 'approved', label: 'Accept', on: 'bg-green-700 text-white' },
  { value: 'waitlisted', label: 'Waitlist', on: 'bg-orange-700 text-white' },
  { value: 'rejected', label: 'Reject', on: 'bg-red-700 text-white' },
];

/** Accept / Waitlist / Reject within thumb reach at the bottom of an opened application (phones). */
export default function DecisionBar({ status, busy, onDecide }: { status: string; busy?: boolean; onDecide: (s: Decision) => void }) {
  return (
    <div role="group" aria-label="Decision" className="grid w-full grid-cols-3 overflow-hidden rounded-lg border border-gray-300">
      {CHOICES.map((c, i) => (
        <button key={c.value} type="button" disabled={busy} aria-pressed={status === c.value}
          onClick={() => { if (status !== c.value) onDecide(c.value); }}
          className={`min-h-[48px] text-sm font-semibold disabled:opacity-60 ${i ? 'border-l border-gray-300' : ''} ${status === c.value ? c.on : 'bg-white text-gray-800 active:bg-gray-100'}`}>
          {c.label}
        </button>
      ))}
    </div>
  );
}
