import React, { useLayoutEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ExternalLink, LogOut } from 'lucide-react';
import { useAdminRole } from '@/hooks/useAdminRole';
import { useAuth } from '@/hooks/useAuth';
import { ConfirmHost } from '@/components/admin/ConfirmDialog';
import { TeamMark, teamFocus } from './TeamShell';
import { useScrollEdges } from '@/hooks/useScrollEdges';
import '@/styles/admin-theme.css';

const TABS = [
  { to: '/admin', label: 'Applications', end: true, owners: false },
  { to: '/admin/form', label: 'Form and dates', end: false, owners: true },
  { to: '/admin/people', label: 'Team list', end: false, owners: true },
];

/**
 * The shell of team.turon.one/admin. The pages inside are the shared admin
 * pages (applications, round settings, team list); AdminLayout hands them
 * this shell on the team host instead of the full admin panel.
 */
const TeamAdminLayout: React.FC<{ children: React.ReactNode; title: string }> = ({ children, title }) => {
  const { user, logout } = useAuth();
  const { isRealOwner } = useAdminRole();
  const tabRow = useScrollEdges<HTMLElement>(useLocation().pathname);
  const tabs = TABS.filter(t => isRealOwner || !t.owners); // Directors: applications only

  // Same light surfaces as the admin panel; this shell has no dark mode.
  useLayoutEffect(() => {
    document.documentElement.classList.add('admin-theme');
    document.documentElement.classList.remove('dark');
  }, []);

  return (
    <div className="admin-canvas min-h-screen font-sans text-gray-900">
      <Helmet><title>{`${title} · Turon Team admin`}</title><meta name="robots" content="noindex" /></Helmet>
      <a href="#team-admin-main" className="skip-link">Skip to content</a>
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/admin" className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-md text-[#013399] ${teamFocus}`}>
            <TeamMark />
            <span className="font-semibold">Turon team <span className="font-normal text-gray-500">· admin</span></span>
          </Link>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
            <Link to="/" className={`inline-flex min-h-[44px] items-center gap-1 rounded hover:text-gray-900 ${teamFocus}`}>
              Team page <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
            {user?.email && <span className="hidden break-all md:inline">{user.email}</span>}
            <button type="button" onClick={() => logout()} className={`inline-flex min-h-[44px] items-center gap-1 rounded font-medium hover:text-gray-900 ${teamFocus}`}>
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
          </div>
        </div>
        <nav ref={tabRow} aria-label="Team admin" className="scroll-edges mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
          {tabs.map(t => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) => `shrink-0 border-b-2 px-3 py-3 text-sm font-medium ${teamFocus} ${isActive ? 'border-[#F6A81C] text-[#013399]' : 'border-transparent text-gray-600 hover:text-gray-900'}`}
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main id="team-admin-main" tabIndex={-1} className="relative mx-auto max-w-6xl outline-none px-4 py-6 sm:px-6">
        <h1 className="sr-only">{title}</h1>
        {children}
      </main>
      <ConfirmHost />
    </div>
  );
};

export default TeamAdminLayout;
