import React from 'react';
import { Link } from 'react-router-dom';
import { Loader2, LogOut } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { TEAM_THEME } from '@/components/program/theme';
import { TeamBrand, TeamFooter, TeamHead, TeamSkip, teamFocus, teamFocusDark } from './TeamShell';

/** Page frame for the member pages: blue bar, white page, footer. */
export function MemberFrame({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  const { user, logout } = useAuth();
  return (
    <div className="flex min-h-screen flex-col bg-[#F3F6FB] font-sans text-[#0D1E4A] antialiased">
      <TeamSkip />
      <TeamHead title={title} description="Your record on the Turon team." />
      <header className="bg-[#013399]">
        <div className={`mx-auto flex h-16 w-full items-center justify-between gap-3 px-4 sm:px-6 ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>
          <TeamBrand dark />
          {user && (
            <button type="button" onClick={() => logout()} className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm font-medium text-[#D5DFF7] hover:text-white ${teamFocusDark}`}>
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
          )}
        </div>
      </header>
      <main id="content" tabIndex={-1} className="flex-1 outline-none">{children}</main>
      <TeamFooter />
    </div>
  );
}

export const MemberSpinner = () => (
  <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-[#013399]" aria-label="Loading" /></div>
);

/** Signed in → the page; not signed in → the sign-in form, coming back to `returnTo`. */
export function MemberSignIn({ returnTo, children }: { returnTo: string; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <MemberFrame title="Dashboard · Turon Team"><MemberSpinner /></MemberFrame>;
  if (user) return <>{children}</>;
  return (
    <MemberFrame title="Dashboard · Turon Team">
      <div className="mx-auto max-w-xl px-4 py-10">
        <h1 className={`${TEAM_THEME.heading} mb-2 text-3xl`}>Team dashboard</h1>
        <p className="mb-6 text-[#42557E]">For people on the Turon team: your service record and a letter confirming your time on the team.</p>
        <ProgramSignIn t={TEAM_THEME} returnTo={returnTo} title="Sign in" intro="Use the email the team has on file for you." />
        <p className="mt-6 text-sm text-[#42557E]">Not on the team yet? <Link to="/apply" className={`rounded font-semibold text-[#013399] underline underline-offset-2 ${teamFocus}`}>Apply to join</Link>.</p>
      </div>
    </MemberFrame>
  );
}
