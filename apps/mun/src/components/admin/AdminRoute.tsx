import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminRole, AdminRole } from '@/hooks/useAdminRole';
import { canLegacy, homePath, readProject, type Access, type Level } from '@/lib/adminNav';
import { adminPath } from '@/lib/adminPath';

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
  const { memberships, can, loading } = useAdminRole();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="loader w-8 h-8 border-4 border-panel-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const allowed = project && roles
    ? can(project, roles)
    : canLegacy(memberships, allow ?? ['sg', 'academics', 'logistics']);
  if (allowed) return <>{children}</>;

  const home = homePath(memberships, readProject());
  if (home && home !== pathname) return <Navigate to={adminPath(home)} replace />;

  const isAdminSub = window.location.hostname.startsWith('admin.');
  const hasSubdomainParam = new URLSearchParams(window.location.search).get('subdomain') === 'admin';
  return <Navigate to={isAdminSub ? '/' : hasSubdomainParam ? '/?subdomain=admin' : '/admin'} replace />;
};

export default AdminRoute;
