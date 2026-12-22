import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAdminRole, refreshAdminRole } from '@/hooks/useAdminRole';
import { twoStepScreen, type TwoStepScreen } from '@/lib/twoStep';

const LATER_KEY = 'turon-two-step-later';
const later = () => { try { return sessionStorage.getItem(LATER_KEY) === '1'; } catch { return false; } };

// Asked once per page load; a full reload asks Supabase again.
let passedFor: string | null = null;
supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') passedFor = null; });

const Shell = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <main className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4 py-10 text-[#0D1E4A]">
    <div className="w-full max-w-md rounded-2xl bg-white p-6 ring-1 ring-[#D5DEEE] sm:p-8">
      <ShieldCheck className="h-8 w-8 text-[#013399]" aria-hidden />
      <h1 className="mt-3 text-2xl font-bold">{title}</h1>
      {children}
    </div>
  </main>
);

const CodeForm = ({ factorId, onDone, label }: { factorId: string; onDone: () => void; label: string }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
    setBusy(false);
    if (!verifyError) { onDone(); return; }
    setError(/invalid|expired/i.test(verifyError.message) ? 'That code is wrong or has expired. Wait for the next one and try again.' : verifyError.message);
    setCode('');
    input.current?.focus();
  };

  return (
    <form onSubmit={submit} className="mt-5">
      <label htmlFor="two-step-code" className="mb-1 block text-sm font-medium">6-digit code</label>
      <input
        ref={input} id="two-step-code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7}
        value={code} onChange={e => setCode(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'two-step-error' : undefined}
        className="w-40 rounded-lg border border-[#B9C5DD] px-3.5 py-2.5 text-xl tracking-[0.2em] tabular-nums focus:border-[#013399] focus:outline-none focus:ring-2 focus:ring-[#013399]/25"
      />
      {error && <p id="two-step-error" role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="mt-4 min-h-[46px] w-full rounded-lg bg-[#013399] px-4 font-semibold text-white hover:bg-[#0E41A5] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#013399] focus-visible:ring-offset-2">
        {busy ? 'Checking…' : label}
      </button>
    </form>
  );
};

const quiet = 'mt-3 min-h-[44px] w-full rounded-lg px-4 font-medium text-[#013399] hover:bg-[#EAF0FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#013399]';

const Setup = ({ onDone, onLater }: { onDone: () => void; onLater: () => void }) => {
  const [factor, setFactor] = useState<{ id: string; secret: string; svg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      // A set-up that was started and never finished would block a new one.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Turon Admin' });
      if (enrollError) throw enrollError;
      const { default: QRCode } = await import('qrcode');
      const svg = await QRCode.toString(data.totp.uri, { type: 'svg', margin: 0, color: { dark: '#0D1E4A', light: '#ffffff' } });
      setFactor({ id: data.id, secret: data.totp.secret, svg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the set-up. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!factor) {
    return (
      <Shell title="Protect your account with your phone">
        <p className="mt-2 text-[#42557E]">Your account can open applicants' personal details. With two-step sign-in, a stolen password isn't enough: signing in also needs a code from an app on your phone. It takes about a minute.</p>
        <p className="mt-3 text-[#42557E]">You need an authenticator app, such as Google Authenticator or the Passwords app on iPhone.</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <button type="button" onClick={start} disabled={busy} className="mt-5 min-h-[46px] w-full rounded-lg bg-[#013399] px-4 font-semibold text-white hover:bg-[#0E41A5] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#013399] focus-visible:ring-offset-2">{busy ? 'Starting…' : 'Set it up'}</button>
        <button type="button" onClick={onLater} className={quiet}>Not now</button>
      </Shell>
    );
  }
  return (
    <Shell title="Scan this with your app">
      <p className="mt-2 text-[#42557E]">In the app, add an account and scan the code. Then type the 6 digits it shows.</p>
      {/* Drawn here from the set-up address; nothing is sent to a QR service. */}
      <div className="mt-4 h-44 w-44 [&_svg]:h-full [&_svg]:w-full" role="img" aria-label="QR code for your authenticator app" dangerouslySetInnerHTML={{ __html: factor.svg }} />
      <p className="mt-3 text-sm text-[#42557E]">On this phone already? Type this key into the app: <code className="select-all font-mono text-[#0D1E4A] [overflow-wrap:anywhere]">{factor.secret}</code></p>
      <CodeForm factorId={factor.id} onDone={onDone} label="Turn on two-step sign-in" />
      <button type="button" onClick={onLater} className={quiet}>Cancel</button>
    </Shell>
  );
};

/**
 * Two-step sign-in for the admin panels. Anyone who has it on must enter the
 * code (the database refuses admin access without it, 086_security_hardening);
 * owners and leads who don't are offered the set-up once per browser session.
 */
export default function TwoStepGate({ children }: { children: React.ReactNode }) {
  const { email, realMemberships, loading } = useAdminRole();
  const [screen, setScreen] = useState<TwoStepScreen | 'loading'>(email && passedFor === email ? 'pass' : 'loading');
  const [factorId, setFactorId] = useState('');

  const check = useCallback(async () => {
    const [{ data: factors }, { data: level }] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    const factor = factors?.totp.find(f => f.status === 'verified');
    setFactorId(factor?.id ?? '');
    const next = twoStepScreen({ hasFactor: !!factor, passed: level?.currentLevel === 'aal2', memberships: realMemberships, later: later() });
    if (next === 'pass') passedFor = email;
    setScreen(next);
  }, [email, realMemberships]);

  useEffect(() => {
    if (loading) return;
    if (!email || realMemberships.length === 0 || passedFor === email) { setScreen('pass'); return; }
    // If Supabase can't be asked, go on: the database still refuses what it should.
    check().catch(() => setScreen('pass'));
  }, [loading, email, realMemberships, check]);

  const done = () => { passedFor = email; refreshAdminRole(); setScreen('pass'); };

  if (screen === 'loading') {
    return <div className="flex min-h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-panel-500 border-t-transparent" role="status" aria-label="Loading" /></div>;
  }
  if (screen === 'code') {
    return (
      <Shell title="Enter your code">
        <p className="mt-2 text-[#42557E]">Open the authenticator app on your phone and type the code for Turon Admin.</p>
        <CodeForm factorId={factorId} onDone={done} label="Continue" />
        <button type="button" onClick={() => supabase.auth.signOut().then(() => window.location.assign('/'))} className={quiet}>Use another account</button>
      </Shell>
    );
  }
  if (screen === 'setup') {
    return <Setup onDone={done} onLater={() => { try { sessionStorage.setItem(LATER_KEY, '1'); } catch { /* private mode */ } passedFor = email; setScreen('pass'); }} />;
  }
  return <>{children}</>;
}
