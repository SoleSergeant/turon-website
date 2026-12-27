import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

interface Props {
  /** What didn't load, as in "Couldn't load the delegates." */
  what?: string;
  /** Loads it again; without it the page is reloaded. */
  onRetry?: () => void;
  className?: string;
}

/**
 * Shown instead of a list, form or page that didn't load. A failure must never
 * look like "nothing here yet" or "you have no access": those are answers, this isn't.
 */
export default function LoadFailed({ what = 'this page', onRetry, className = '' }: Props) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return (
    <div role="alert" className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-gray-200 bg-white p-5 text-left ${className}`}>
      <WifiOff className="h-5 w-5 shrink-0 text-gray-500" aria-hidden="true" />
      <div className="min-w-[12rem] flex-1">
        <p className="font-semibold text-gray-900">Couldn't load {what}</p>
        <p className="mt-0.5 text-sm text-gray-600">{offline ? 'There is no internet connection right now.' : 'Something went wrong on our side or with your connection. Nothing was changed.'}</p>
      </div>
      <button type="button" onClick={() => (onRetry ? onRetry() : window.location.reload())}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50">
        <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
      </button>
    </div>
  );
}

/** The same on a page of its own, for a sign-in or access check that couldn't be made. */
export function LoadFailedPage({ what, onRetry }: Pick<Props, 'what' | 'onRetry'>) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4">
      <LoadFailed what={what} onRetry={onRetry} className="w-full max-w-lg" />
    </main>
  );
}
