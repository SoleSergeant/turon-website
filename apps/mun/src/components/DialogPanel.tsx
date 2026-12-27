import React, { useEffect, useRef } from 'react';

// The windows open now, the newest last: only that one answers Escape and Tab.
const open: symbol[] = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The box of a window over the page. Mount it only while the window is open: it takes the focus,
 * keeps Tab inside, closes with Escape, and gives the focus back to the button that opened it.
 * `label` is the window's name for screen readers. A field with autoFocus keeps the focus.
 */
export default function DialogPanel({ label, onClose, children, className = '', ...rest }: React.HTMLAttributes<HTMLDivElement> & {
  label: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Read on the first render, before anything in here takes the focus.
  const opener = useRef(document.activeElement as HTMLElement | null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const me = Symbol(label);
    open.push(me);
    const panel = ref.current!;
    const before = opener.current;
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      // An "Are you sure?" box on top handles its own keys.
      if (open[open.length - 1] !== me || document.querySelector('[role="alertdialog"]')) return;
      // Leaving a text field is what saves a note, so leave it before closing.
      if (e.key === 'Escape') { (document.activeElement as HTMLElement | null)?.blur(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(x => x.getClientRects().length > 0);
      if (!items.length) { e.preventDefault(); return; }
      const at = document.activeElement as HTMLElement;
      const first = items[0], last = items[items.length - 1];
      if (!panel.contains(at)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (at === first || at === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, while it is open
  }, []);

  return (
    <div {...rest} ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`outline-none ${className}`}>
      {children}
    </div>
  );
}
