import { errorMessage } from '@/lib/program';
import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, MailCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import type { ApplyTheme } from './theme';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import GoogleIcon from '@/components/GoogleIcon';

type Mode = 'signin' | 'signup' | 'reset';

/**
 * Sign in / create an account, inside the apply page (same accounts as the
 * TuronMUN and Turon Debate sites). Google and email links come back to
 * `returnTo` through /auth/callback?next=…
 */
export default function ProgramSignIn({ t, returnTo, intro, title = 'Sign in to apply', existingOnly = false }: { t: ApplyTheme; returnTo: string; intro?: string; title?: string; /** Staff pages: no "Create an account". */ existingOnly?: boolean }) {
  const { login, signup, signInWithGoogle, resetPassword } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const res = await login(email.trim(), password);
        if (!res.success) throw new Error(res.error?.message || 'Could not sign in');
        // useAuth in the page picks up the new session and shows the form.
      } else if (mode === 'signup') {
        const res = await signup(email.trim(), password, fullName.trim(), returnTo);
        if (!res.success) throw new Error(res.error?.message || 'Could not create the account');
        setNotice(`We sent a confirmation link to ${email.trim()}. Open it and it will bring you back here.`);
      } else {
        const res = await resetPassword(email.trim());
        if (!res.success) throw new Error(res.error?.message || 'Could not send the reset email');
        setNotice(`If ${email.trim()} has an account, a reset link is on its way.`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError(null);
    const res = await signInWithGoogle(returnTo);
    if (!res.success) setError(res.error?.message || 'Google sign-in failed');
  };

  const titles: Record<Mode, string> = { signin: title, signup: 'Create your account', reset: 'Reset your password' };

  if (notice) {
    return (
      <div role="status" className={`${t.card} text-center`}>
        <MailCheck className={`mx-auto h-8 w-8 ${t.accentText}`} />
        <p className={`mt-3 text-sm ${t.body}`}>{notice}</p>
        <button type="button" onClick={() => { setNotice(null); setMode('signin'); }} className={`mt-4 text-sm font-semibold ${t.link}`}>Back to sign in</button>
      </div>
    );
  }

  return (
    <div className={t.card}>
      <h2 className={`${t.heading} text-xl`}>{titles[mode]}</h2>
      <p className={`mt-1 text-sm ${t.muted}`}>
        {mode === 'reset' ? 'Enter your email and we will send you a link.' : intro ?? 'One account works for every Turon site.'}
      </p>

      {mode !== 'reset' && (
        <>
          <button type="button" onClick={google} className={`${t.secondary} mt-5 w-full`}>
            <GoogleIcon /> Continue with Google
          </button>
          <div className={`my-5 flex items-center gap-3 text-xs ${t.muted}`}>
            <span className={`h-px flex-1 ${t.rule}`} /> or with email <span className={`h-px flex-1 ${t.rule}`} />
          </div>
        </>
      )}

      <CheckedForm key={mode} onSubmit={submit} className={`space-y-4 ${mode === 'reset' ? 'mt-5' : ''}`}>
        {mode === 'signup' && (
          <label className="block text-sm">
            <span className={t.label}>Full name</span>
            <input id="signin-name" required value={fullName} onChange={e => setFullName(e.target.value)} className={t.input} autoComplete="name" />
            <FieldProblem of="signin-name" />
          </label>
        )}
        <label className="block text-sm">
          <span className={t.label}>Email</span>
          <input id="signin-email" required type="email" value={email} onChange={e => setEmail(e.target.value)} className={t.input} autoComplete="email" />
          <FieldProblem of="signin-email" />
        </label>
        {mode !== 'reset' && (
          <label className="block text-sm">
            <span className={t.label}>Password</span>
            <span className="relative block">
              <input
                id="signin-password"
                required
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                className={`${t.input} pr-11`}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={mode === 'signup' ? 8 : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className={`absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg ${t.muted} ${t.focus}`}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
            {mode === 'signup' && <span className={`mt-1 block text-xs ${t.muted}`}>At least 8 characters.</span>}
            <FieldProblem of="signin-password" />
          </label>
        )}

        <div aria-live="polite">{error && <p role="alert" className={t.error}>{error}</p>}</div>

        <button type="submit" disabled={busy} className={`${t.primary} w-full`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        </button>
      </CheckedForm>

      <div className={`mt-5 space-y-2 text-center text-sm ${t.muted}`}>
        {mode === 'signin' ? (
          <>
            {!existingOnly && <p>New here? <button type="button" onClick={() => setMode('signup')} className={`font-semibold ${t.link}`}>Create an account</button></p>}
            <p><button type="button" onClick={() => setMode('reset')} className={`${t.link} font-medium`}>Forgot your password?</button></p>
          </>
        ) : (
          <p>Already have an account? <button type="button" onClick={() => setMode('signin')} className={`font-semibold ${t.link}`}>Sign in</button></p>
        )}
      </div>
    </div>
  );
}
