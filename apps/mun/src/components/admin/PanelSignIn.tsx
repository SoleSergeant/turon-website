import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Eye, EyeOff } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { TeamMark } from '@/components/team/TeamShell';
import ForgotPasswordLink from './ForgotPasswordLink';
import { plainError } from '@/lib/plainError';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import GoogleIcon from '@/components/GoogleIcon';

interface PanelSignInProps {
  /** Which site this is: decides the reset link. */
  subdomain: 'admin' | 'chair';
  title: string;
  intro: string;
  /** Browser tab title. */
  tabTitle: string;
  /** May an account with this admin_users role come in? */
  allows: (role: string) => boolean;
  /** Where to go after signing in. */
  home: () => string;
  /** The page Google sign-in comes back to. */
  googleNext: string;
  /** Said when the account exists but has no access here. */
  denied: string;
}

const field = 'w-full rounded-lg border border-[#B9C5DD] bg-white px-3.5 py-2.5 text-base text-[#0D1E4A] focus:border-[#013399] focus:outline-none focus:ring-2 focus:ring-[#013399]/25 disabled:opacity-60';
const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#013399] focus-visible:ring-offset-2';

/** Sign-in for admin.turon.one and chair.turon.one: the Turon mark, the form, errors in the form. */
export default function PanelSignIn({ subdomain, title, intro, tabTitle, allows, home, googleNext, denied }: PanelSignInProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { signInWithGoogle } = useAuth();

  const mayEnter = async (address: string | undefined) => {
    const { data, error: readError } = await supabase.from('admin_users').select('role')
      .eq('email', (address || '').toLowerCase()).eq('is_active', true).maybeSingle();
    if (readError) throw new Error("We couldn't check your access just now. Try again in a moment.");
    return !!data && allows(String(data.role ?? '').toLowerCase());
  };

  // Already signed in (also after Google): go in, or say why not.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user || cancelled) return;
      let ok: boolean;
      try { ok = await mayEnter(session.user.email); }
      catch (err) { if (!cancelled) setError((err as Error).message); return; }
      if (cancelled) return;
      if (ok) navigate(home(), { replace: true });
      else setError(`You're signed in as ${session.user.email}. ${denied}`);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      if (await mayEnter(data.user?.email)) { navigate(home()); return; }
      await supabase.auth.signOut();
      setError(denied);
    } catch (err) {
      setError(err instanceof Error && err.message ? plainError(err.message) : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError(null);
    const result = await signInWithGoogle(googleNext);
    if (!result.success) setError(result.error?.message || 'Google sign-in failed. Please try again.');
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F3F6FB] px-4 py-10 text-[#0D1E4A]">
      <Helmet><title>{tabTitle}</title><meta name="robots" content="noindex" /></Helmet>
      <div className="w-full max-w-sm">
        <p className="flex items-center gap-2.5 text-[#013399]">
          <TeamMark className="h-9 w-9" /><span className="text-xl font-extrabold tracking-tight">turon</span>
        </p>
        <h1 className="mt-6 text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-[#42557E]">{intro}</p>

        <CheckedForm onSubmit={signIn} className="mt-6 space-y-4">
          <div>
            <label htmlFor="panel-email" className="mb-1 block text-sm font-medium">Email</label>
            <input id="panel-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={field} disabled={busy} />
            <FieldProblem of="panel-email" />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="panel-password" className="block text-sm font-medium">Password</label>
              <ForgotPasswordLink email={email} subdomain={subdomain} />
            </div>
            <div className="relative">
              <input id="panel-password" type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={`${field} pr-12`} disabled={busy} />
              <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'} className={`absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-[#42557E] ${ring}`}>
                {show ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
              </button>
            </div>
            <FieldProblem of="panel-password" />
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 [overflow-wrap:anywhere]">{error}</p>}
          <button type="submit" disabled={busy} className={`min-h-[46px] w-full rounded-lg bg-[#013399] px-4 font-semibold text-white transition-colors hover:bg-[#0E41A5] disabled:opacity-60 ${ring}`}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </CheckedForm>

        <button type="button" onClick={google} disabled={busy} className={`mt-3 flex min-h-[46px] w-full items-center justify-center gap-3 rounded-lg border border-[#B9C5DD] bg-white px-4 font-medium transition-colors hover:bg-[#EAF0FA] disabled:opacity-60 ${ring}`}>
          <GoogleIcon />
          Continue with Google
        </button>
      </div>
    </main>
  );
}
