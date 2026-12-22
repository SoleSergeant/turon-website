import React from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useAdminRole } from '@/hooks/useAdminRole';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { TEAM_THEME } from '@/components/program/theme';
import { TeamBrand, TeamHead } from './TeamShell';
import TwoStepGate from '@/components/admin/TwoStepGate';

const Spinner = () => (
  <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB]">
    <Loader2 className="h-7 w-7 animate-spin text-[#013399]" aria-label="Loading" />
  </div>
);

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-screen bg-[#F3F6FB] font-sans text-[#0D1E4A]">
    <TeamHead title="Admin · Turon Team" description="Turon Team admin." />
    <header className="bg-[#013399]">
      <div className="mx-auto flex h-16 max-w-xl items-center px-4"><TeamBrand dark /></div>
    </header>
    <main className="mx-auto max-w-xl px-4 py-10">{children}</main>
  </div>
);

/** Checked after sign-in (keyed by user, so a fresh sign-in re-reads the access). */
const OwnerOnly = ({ children }: { children: React.ReactNode }) => {
  const { isRealOwner, loading } = useAdminRole();
  const { user, logout } = useAuth();
  if (loading) return <Spinner />;
  if (isRealOwner) return <TwoStepGate>{children}</TwoStepGate>;
  return (
    <Frame>
      <div className={TEAM_THEME.card}>
        <h1 className={`${TEAM_THEME.heading} text-2xl`}>This page is for Turon owners</h1>
        <p className={`mt-2 ${TEAM_THEME.muted}`}>You're signed in as <span className="break-all font-medium text-[#0D1E4A]">{user?.email}</span>, which isn't an owner account. Sign in with the owner account to manage the team and its applications.</p>
        <button type="button" onClick={() => logout()} className={`${TEAM_THEME.secondary} mt-5`}>
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </Frame>
  );
};

/** team.turon.one/admin: Owners only. Not signed in → the sign-in form, back to the same page. */
export default function TeamAdminGate({ children, returnTo }: { children: React.ReactNode; returnTo: string }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) {
    return (
      <Frame>
        <h1 className={`${TEAM_THEME.heading} mb-4 text-3xl`}>Team admin</h1>
        <ProgramSignIn t={TEAM_THEME} returnTo={returnTo} title="Sign in" intro="Use the owner account." existingOnly />
      </Frame>
    );
  }
  return <OwnerOnly key={user.id}>{children}</OwnerOnly>;
}
