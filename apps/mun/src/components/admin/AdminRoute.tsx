import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminRole, AdminRole } from '@/hooks/useAdminRole';
import { TEAM_URL } from '@/lib/domains';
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

/**
 * Gate for admin-panel pages.
 *   - allowed                 → the page
 *   - an admin, not allowed   → their first page (by the menu)
 *   - not an admin            → the admin sign-in
 */
const AdminRoute: React.FC<AdminRouteProps> = ({ children, project, roles, allow }) => {
  const { memberships, can, loading, failed } = useAdminRole();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="loader w-8 h-8 border-4 border-panel-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (failed) return <LoadFailedPage />;

  const allowed = project && roles
    ? can(project, roles)
    : canLegacy(memberships, allow ?? ['sg', 'academics', 'logistics']);
  if (allowed) return <TwoStepGate>{children}</TwoStepGate>;

  return <SendHome memberships={memberships} pathname={pathname} />;
};

const ToTeamAdmin = () => {
  useEffect(() => { window.location.replace(`${TEAM_URL}/admin`); }, []);
  return null;
};

/** A page this admin can't open: their home (Today, or their first page), else the sign-in. */
const SendHome = ({ memberships, pathname }: { memberships: ReturnType<typeof useAdminRole>['memberships']; pathname: string }) => {
  const home = homePath(memberships);
  if (home && home !== pathname) return <Navigate to={adminPath(home)} replace />;

  // A Director has no page in this panel: their one page is on the team site.
  if (canWith(memberships, TEAM_APPLICATIONS.project, TEAM_APPLICATIONS.roles)) return <ToTeamAdmin />;

  const isAdminSub = window.location.hostname.startsWith('admin.');
  const hasSubdomainParam = new URLSearchParams(window.location.search).get('subdomain') === 'admin';
  return <Navigate to={isAdminSub ? '/' : hasSubdomainParam ? '/?subdomain=admin' : '/admin'} replace />;
};

/**
 * Admin → Today. Owners and admins of two or more projects get the page;
 * everyone else goes straight to their first page (sign-in lands here).
 */
export const TodayRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { memberships, loading, failed } = useAdminRole();
  const { pathname } = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="loader w-8 h-8 border-4 border-panel-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (failed) return <LoadFailedPage />;
  if (showsToday(memberships)) return <TwoStepGate>{children}</TwoStepGate>;
  return <SendHome memberships={memberships} pathname={pathname} />;
};

export default AdminRoute;
