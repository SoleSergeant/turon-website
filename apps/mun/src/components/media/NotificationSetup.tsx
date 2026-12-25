import { plainError } from '@/lib/plainError';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { isIos } from '@/lib/adminApp';
import { disableMediaPush, enableMediaPush, mediaPushOn, mediaPushSupported } from '@/lib/mediaPush';
import { Problem, touch, ui } from './MediaUi';

const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/**
 * Turning notifications on. An iPhone allows them only for a site on the Home Screen, so there
 * the steps come first. `compact` (Tasks page): a short reminder, gone once they are on.
 */
export default function NotificationSetup({ compact }: { compact?: boolean }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const steps = isIos(navigator.userAgent, navigator.maxTouchPoints) && !installed();
  const can = mediaPushSupported();
  useEffect(() => { if (can) mediaPushOn().then(setOn).catch(() => setOn(false)); }, [can]);

  const change = async (want: boolean) => {
    setBusy(true); setError('');
    try { if (want) await enableMediaPush(); else await disableMediaPush(); setOn(want); } catch (e) { setError(plainError((e as Error).message || '') || 'Something went wrong. Try again.'); }
    setBusy(false);
  };

  if (compact) {
    if (!(steps || (can && on === false))) return null;
    return <Link to="/tasks/alerts" className="rounded-xl bg-[#FFF1D2] px-3.5 py-3 text-[15px] leading-relaxed"><strong>Notifications are off on this {touch() ? 'phone' : 'computer'}.</strong> <span className="text-[#013399] underline underline-offset-2">Turn them on</span></Link>;
  }
  return (
    <section className="rounded-2xl border border-[#D5DEEE] bg-white p-5">
      <h2 className="font-bold text-[#013399]">Notifications on this device</h2>
      {steps ? (
        <>
          <p className="mt-2 leading-relaxed">An iPhone shows them only when this page is on your Home Screen (iOS 16.4 or newer).</p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed">
            <li>Open <strong>team.turon.one/tasks</strong> in Safari.</li>
            <li>Tap the Share button, then <strong>Add to Home Screen</strong>.</li>
            <li>Open <strong>Turon Tasks</strong> from the Home Screen and sign in once more.</li>
            <li>Open Alerts and tap <strong>Turn on notifications</strong>.</li>
          </ol>
        </>
      ) : !can ? <p className="mt-2">This browser can’t show notifications.</p>
        : on === null ? <p className={`mt-2 ${ui.muted}`}>Checking…</p>
        : on ? <><p className="mt-2">They’re on.</p><button type="button" disabled={busy} onClick={() => change(false)} className={ui.text}>Turn off</button></>
        : <><p className="mt-2 leading-relaxed">You get one when something needs you: a new task, a review, or a deadline tomorrow.</p><button type="button" disabled={busy} onClick={() => change(true)} className={`${ui.primary} mt-4`}>{busy ? 'Turning on…' : 'Turn on notifications'}</button></>}
      {error && <div className="mt-3"><Problem>{error}</Problem></div>}
    </section>
  );
}
