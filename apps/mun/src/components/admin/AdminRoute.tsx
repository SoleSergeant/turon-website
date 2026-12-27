import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminRole, AdminRole } from '@/hooks/useAdminRole';
import { useAuth } from '@/hooks/useAuth';
import { CHAIR_URL, TEAM_URL } from '@/lib/domains';
import { can as canWith, canLegacy, homePath, showsToday, TEAM_APPLICATIONS, type Access, type Level } from '@/lib/adminNav';
import { adminPath } from '@/lib/adminPath';
import TwoStepGate from './TwoStepGate';
import { LoadFailedPage } from '@/components/LoadFailed';

interface AdminRouteProps {
  children: React.ReactNode;
  /** Who may open the page, as in docs/ADMIN_V2_SPEC.md section 1 (owners always pass). */
  project?: Access['project'];
  roles?: Level[];
  /**
   * Old style: a list of MUN roles ('sg' = MUN lead, 'registration' = desk,
   * 'judge' = debate judge). Defaults to sg + academics + logistics.
   */
  allow?: AdminRole[];
}

/** In the panel's own colours: the dark theme only when it is on. */
const Loading = () => (
  <div className={`flex min-h-screen items-center justify-center ${document.documentElement.classList.contains('dark') ? 'bg-[#0e1217]' : 'bg-[#e9ecf0]'}`}>
    <div role="status" aria-label="Loading" className="h-8 w-8 animate-spin rounded-full border-4 border-panel-500 border-t-transparent" />
  </div>
);

/** Signed in, but with nothing to open in this panel (chairs, for one). */
const NoAccess = ({ email }: { email: string }) => {
  const { logout } = useAuth();
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4 text-[#0D1E4A]">
      <div className="w-full max-w-md rounded-xl border border-[#D5DDED] bg-white p-6">
        <h1 className="text-xl font-semibold">This account has no admin access</h1>
        <p className="mt-2 text-[#42557E]">You're signed in as <span className="break-all font-medium text-[#0D1E4A]">{email}</span>. Ask an owner to add it, or sign in with the account that has access.</p>
        <p className="mt-2 text-[#42557E]">Committee chairs work on the <a href={CHAIR_URL} className="font-medium text-[#013399] underline underline-offset-2">chair site</a>.</p>
        <button type="button" onClick={() => logout()} className="mt-5 min-h-[44px] rounded-lg bg-[#013399] px-4 font-semibold text-white hover:bg-[#0E41A5]">Sign out</button>
      </div>
    </main>
  );
};

/**
 * Gate for admin-panel pages.
 *   - allowed                 → the page
 *   - an admin, not allowed   → their first page (by the menu), with a line saying why
 *   - signed in, no access    → a page that says so
 *   - not an admin            → the admin sign-in
 */
const AdminRoute: React.FC<AdminRouteProps> = ({ children, project, roles, allow }) => {
  const { memberships, can, loading, failed, email } = useAdminRole();
  const { pathname } = useLocation();

  if (loading) return <Loading />;

  if (failed) return <LoadFailedPage />;

  const allowed = project && roles
    ? can(project, roles)
    : canLegacy(memberships, allow ?? ['sg', 'academics', 'logistics']);
  if (allowed) return <TwoStepGate>{children}</TwoStepGate>;

  return <SendHome memberships={memberships} pathname={pathname} email={email} notice="Your access doesn't include that page, so here is your start page." />;
};

/** An address the panel doesn't have. */
export const UnknownAdminPage: React.FC = () => {
  const { memberships, loading, failed, email } = useAdminRole();
  const { pathname } = useLocation();
  if (loading) return <Loading />;
  if (failed) return <LoadFailedPage />;
  return <SendHome memberships={memberships} pathname={pathname} email={email} notice="That page doesn't exist, so here is your start page." />;
};

const ToTeamAdmin = () => {
  useEffect(() => { window.location.replace(`${TEAM_URL}/admin`); }, []);
  return null;
};

/** A page this admin can't open: their home (Today, or their first page), else the sign-in. */
const SendHome = ({ memberships, pathname, email, notice }: {
  memberships: ReturnType<typeof useAdminRole>['memberships']; pathname: string; email: string | null; notice?: string;
}) => {
  const home = homePath(memberships);
  if (home && home !== pathname) return <Navigate to={adminPath(home)} replace state={notice ? { notice } : undefined} />;

  // A Director has no page in this panel: their one page is on the team site.
  if (canWith(memberships, TEAM_APPLICATIONS.project, TEAM_APPLICATIONS.roles)) return <ToTeamAdmin />;

  if (email) return <NoAccess email={email} />;

  const isAdminSub = window.location.hostname.startsWith('admin.');
  const hasSubdomainParam = new URLSearchParams(window.location.search).get('subdomain') === 'admin';
  return <Navigate to={isAdminSub ? '/' : hasSubdomainParam ? '/?subdomain=admin' : '/admin'} replace />;
};

/**
 * Admin → Today. Owners and admins of two or more projects get the page;
 * everyone else goes straight to their first page (sign-in lands here).
 */
export const TodayRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { memberships, loading, failed, email } = useAdminRole();
  const { pathname } = useLocation();
  if (loading) return <Loading />;
  if (failed) return <LoadFailedPage />;
  if (showsToday(memberships)) return <TwoStepGate>{children}</TwoStepGate>;
  return <SendHome memberships={memberships} pathname={pathname} email={email} />;
};

export default AdminRoute;
