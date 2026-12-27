import React from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useAdminRole } from '@/hooks/useAdminRole';
import { can, TEAM_APPLICATIONS } from '@/lib/adminNav';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { TEAM_THEME } from '@/components/program/theme';
import { TeamBrand, TeamHead } from './TeamShell';
import TwoStepGate from '@/components/admin/TwoStepGate';
import { LoadFailedPage } from '@/components/LoadFailed';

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
const Allowed = ({ children, directors }: { children: React.ReactNode; directors: boolean }) => {
  const { isRealOwner, realMemberships, loading, failed } = useAdminRole();
  const { user, logout } = useAuth();
  if (loading) return <Spinner />;
  if (failed) return <LoadFailedPage />;
  const director = can(realMemberships, TEAM_APPLICATIONS.project, TEAM_APPLICATIONS.roles);
  if (isRealOwner || (directors && director)) return <TwoStepGate>{children}</TwoStepGate>;
  // A Director on an owners' page (form, team list): back to the applications.
  if (director) return <Navigate to="/admin" replace />;
  return (
    <Frame>
      <div className={TEAM_THEME.card}>
        <h1 className={`${TEAM_THEME.heading} text-2xl`}>This page is for Turon owners and directors</h1>
        <p className={`mt-2 ${TEAM_THEME.muted}`}>You're signed in as <span className="break-all font-medium text-[#0D1E4A]">{user?.email}</span>, which doesn't have access. Sign in with the account that does, or ask an owner to add you.</p>
        <button type="button" onClick={() => logout()} className={`${TEAM_THEME.secondary} mt-5`}>
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </Frame>
  );
};

/** team.turon.one/admin: owners, and Directors on the pages marked `directors` (applications). Not signed in → the sign-in form, back to the same page. */
export default function TeamAdminGate({ children, returnTo, directors = false }: { children: React.ReactNode; returnTo: string; directors?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) {
    return (
      <Frame>
        <h1 className={`${TEAM_THEME.heading} mb-4 text-3xl`}>Team admin</h1>
        <ProgramSignIn t={TEAM_THEME} returnTo={returnTo} title="Sign in" intro="For Turon owners and directors." existingOnly />
      </Frame>
    );
  }
  return <Allowed key={user.id} directors={directors}>{children}</Allowed>;
}
