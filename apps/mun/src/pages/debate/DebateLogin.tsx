import { plainError } from '@/lib/plainError';
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, MailCheck, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useContent } from '@/content/store';
import DebateLayout, { inputCls, primaryButton, focusRing, headingCls } from './DebateLayout';
import { useDebatePath } from './paths';

import { safeNext } from '@/lib/safeUrl';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import GoogleIcon from '@/components/GoogleIcon';
type Mode = 'signin' | 'signup' | 'reset';

/** Sign in / create account for Turon Debate (same accounts as the MUN site). */
export default function DebateLogin() {
  const d = useContent('debate');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const path = useDebatePath();
  const redirect = safeNext(params.get('redirect'), path('/register'));
  const { user, login, signup, signInWithGoogle, resetPassword } = useAuth();

  const [mode, setMode] = useState<Mode>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (user) navigate(redirect, { replace: true });
  }, [user, redirect, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const res = await login(email.trim(), password);
        if (!res.success) throw new Error(res.error?.message || 'Could not sign in');
        navigate(redirect, { replace: true });
      } else if (mode === 'signup') {
        const res = await signup(email.trim(), password, fullName.trim(), redirect);
        if (!res.success) throw new Error(res.error?.message || 'Could not create the account');
        // If email confirmation is on, there's no session yet.
        setNotice(`We sent a confirmation link to ${email.trim()}. Open it to finish creating your account, and it will bring you back to registration.`);
      } else {
        const res = await resetPassword(email.trim());
        if (!res.success) throw new Error(res.error?.message || 'Could not send the reset email');
        setNotice(`If ${email.trim()} has an account, a password reset link is on its way.`);
      }
    } catch (err: any) {
      setError(plainError(err.message));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError(null);
    const res = await signInWithGoogle(redirect);
    if (!res.success) setError(res.error?.message || 'Google sign-in failed');
  };

  const titles: Record<Mode, string> = { signin: 'Sign in', signup: 'Create your account', reset: 'Reset your password' };

  return (
    <DebateLayout title={titles[mode]}>
      <div className="container mx-auto flex max-w-md flex-col px-4 py-10 sm:py-16">
        <h1 className={`${headingCls} text-3xl text-debate-blue text-center`}>{titles[mode]}</h1>
        <p className="mt-2 text-center text-sm text-slate-600">
          {mode === 'reset' ? 'Enter your email and we’ll send you a link.' : `${/\/certificates/.test(redirect) ? 'To see your certificates' : `To register for ${d.name}`}. Already have a TuronMUN account? Use it here.`}
        </p>

        {notice ? (
          <div role="status" className="mt-8 rounded-xl border border-green-200 bg-green-50 p-5 text-center">
            <MailCheck className="mx-auto h-8 w-8 text-green-600" />
            <p className="mt-3 text-sm text-green-800">{notice}</p>
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-debate-blue/5 sm:p-7">
            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  onClick={google}
                  className={`flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 font-medium text-slate-800 transition hover:bg-slate-50 ${focusRing}`}
                >
                  <GoogleIcon />
                  Continue with Google
                </button>
                <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
                  <span className="h-px flex-1 bg-slate-200" /> or with email <span className="h-px flex-1 bg-slate-200" />
                </div>
              </>
            )}

            <CheckedForm key={mode} onSubmit={submit} className="space-y-4">
              {mode === 'signup' && (
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Full name</span>
                  <input id="signin-name" required value={fullName} onChange={e => setFullName(e.target.value)} className={inputCls} autoComplete="name" />
                  <FieldProblem of="signin-name" />
                </label>
              )}
              <label className="block text-sm">
                <span className="mb-1 block text-slate-600">Email</span>
                <input id="signin-email" required type="email" value={email} onChange={e => setEmail(e.target.value)} className={inputCls} autoComplete="email" />
                <FieldProblem of="signin-email" />
              </label>
              {mode !== 'reset' && (
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Password</span>
                  <div className="relative">
                    <input
                      id="signin-password"
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className={`${inputCls} pr-11`}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      minLength={mode === 'signup' ? 8 : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className={`absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-500 hover:text-slate-900 ${focusRing}`}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {mode === 'signup' && <span className="mt-1 block text-xs text-slate-500">At least 8 characters.</span>}
            <FieldProblem of="signin-password" />
                </label>
              )}

              <div aria-live="polite">{error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}</div>

              <button
                type="submit"
                disabled={busy}
                className={`${primaryButton} w-full px-4 py-3`}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
              </button>
            </CheckedForm>

            <div className="mt-5 space-y-2 text-center text-sm text-slate-600">
              {mode === 'signin' && (
                <>
                  <p>New here? <button type="button" onClick={() => setMode('signup')} className={`rounded font-medium text-debate-maroon hover:underline ${focusRing}`}>Create an account</button></p>
                  <p><button type="button" onClick={() => setMode('reset')} className={`rounded hover:underline ${focusRing}`}>Forgot your password?</button></p>
                </>
              )}
              {mode !== 'signin' && (
                <p>Already have an account? <button type="button" onClick={() => setMode('signin')} className={`rounded font-medium text-debate-maroon hover:underline ${focusRing}`}>Sign in</button></p>
              )}
            </div>
          </div>
        )}
      </div>
    </DebateLayout>
  );
}
