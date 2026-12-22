import React from 'react';
import { ChevronRight } from 'lucide-react';

/** One applicant in a list on phones (tables take over from 768px). Tap opens the answers. */
export default function ApplicantCard({ name, lines, status, tone, extra, onOpen }: {
  name: string; lines: (string | null | undefined)[]; status: string; tone: string; extra?: React.ReactNode; onOpen: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left active:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-panel-500">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-gray-900">{name}</span>
          {lines.filter(Boolean).map((l, i) => <span key={i} className="block truncate text-sm text-gray-600">{l}</span>)}
          {extra && <span className="mt-1 flex flex-wrap gap-1.5">{extra}</span>}
        </span>
        <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold capitalize ${tone}`}>{status}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
      </button>
    </li>
  );
}
