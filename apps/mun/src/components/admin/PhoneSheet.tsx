import { useBackCloses } from '@/hooks/useBackCloses';
import React, { useEffect, useRef } from 'react';
import { ChevronLeft } from 'lucide-react';
import DialogPanel from '@/components/DialogPanel';

/** One record over the whole screen on a phone: back, its content, actions at the bottom. */
export default function PhoneSheet({ title, children, footer, onClose }: {
  title: string; children: React.ReactNode; footer?: React.ReactNode; onClose: () => void;
}) {
  // On an iPhone, tapping a button doesn't leave the text field; leaving it is what saves a note.
  const close = () => { (document.activeElement as HTMLElement | null)?.blur(); onClose(); };
  useBackCloses(onClose);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The window took the focus first; the person's name is the better place to start.
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <DialogPanel label={title} onClose={onClose} className="admin-canvas fixed inset-0 z-40 flex flex-col pt-[env(safe-area-inset-top)]">
      <div className="admin-chrome flex items-center border-b border-gray-200 px-2">
        <button type="button" onClick={close} className="inline-flex min-h-[48px] items-center gap-1 px-2 text-sm font-medium text-gray-700">
          <ChevronLeft className="h-5 w-5" aria-hidden="true" /> Back
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold text-gray-900 focus:outline-none">{title}</h2>
        {children}
      </div>
      {footer && <div className="admin-chrome border-t border-gray-200 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">{footer}</div>}
    </DialogPanel>
  );
}
