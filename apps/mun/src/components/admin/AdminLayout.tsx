import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAdminRole } from '@/hooks/useAdminRole';
import { adminPath } from '@/lib/adminPath';
import { getCurrentSeason } from '@/lib/season';
import { ConfirmHost } from '@/components/admin/ConfirmDialog';
import TeamAdminLayout from '@/components/team/TeamAdminLayout';
import { useSubdomain } from '@/hooks/use-subdomain';
import AppTabBar from '@/components/admin/AppTabBar';
import { disablePush } from '@/lib/push';
import ViewAsDialog from '@/components/admin/ViewAsDialog';
import { confirmLeave } from '@/hooks/useUnsavedChanges';
import {
  LEVEL_LABELS, PROJECT_KEY, PROJECT_LABELS, SHARED, TEAM_APPLICATIONS_PATH, TODAY_PATH, describeMemberships, homePath, locate, readProject,
  showsToday, visibleGroups, visibleProjects, type NavGroup, type ProjectId,
} from '@/lib/adminNav';
import { PREVIEW_BLOCKED_EVENT, stopPreview } from '@/lib/adminPreview';
import { projectCounts, total } from '@/lib/adminToday';
import { cachedToday, loadToday, menuCounts, onTodayInvalidated, type TodayData } from '@/lib/adminTodayData';
import {
  Award, Calendar, ChevronDown, Eye, Gavel, Globe, Home, LogOut, Mail, Menu, Mic, Monitor, Moon, QrCode, ScrollText, Send,
  Settings, Shield, Smartphone, Sun, Sunrise, Swords, Users, X,
  type LucideIcon,
} from 'lucide-react';
import { useScrollEdges } from '@/hooks/useScrollEdges';
import { useWide } from '@/hooks/usePhone';
import '@/styles/admin-theme.css';
import '@/styles/admin-dark.css';

// ── Theme: follows the computer until someone picks one (kept per browser) ──
const THEME_KEY = 'admin-theme';
const initialDark = () => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) return saved === 'dark';
  } catch { /* storage blocked: follow the system */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
};

const ICONS: Record<string, LucideIcon> = {
  home: Home, users: Users, globe: Globe, calendar: Calendar, qr: QrCode, award: Award, mail: Mail,
  mic: Mic, send: Send, swords: Swords, gavel: Gavel, scroll: ScrollText, monitor: Monitor, settings: Settings, shield: Shield,
};


/** The Turon hub mark: ring, three projects, gold centre. */
const HubMark = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0 text-panel-700">
    <circle cx="14" cy="14" r="10" fill="none" stroke="currentColor" strokeWidth="3" />
    <circle cx="14" cy="14" r="4" fill="#F6A81C" />
    <circle cx="14" cy="4" r="2.5" fill="currentColor" />
    <circle cx="5.5" cy="19" r="2.5" fill="currentColor" />
    <circle cx="22.5" cy="19" r="2.5" fill="currentColor" />
  </svg>
);

const Count = ({ n, strong }: { n: number; strong?: boolean }) => (n > 0 ? (
  <span className={`ml-auto rounded-full px-2 text-xs font-semibold tabular-nums ${strong ? 'bg-panel-600 text-white' : 'bg-panel-100 text-panel-800'}`}>
    {n > 99 ? '99+' : n}<span className="sr-only"> waiting</span>
  </span>
) : null);

/** React 18 has no `inert` prop yet; the attribute works. */
const inert = (on: boolean) => (on ? { inert: '' } : {}) as Record<string, string>;

interface AdminLayoutProps {
  children: React.ReactNode;
  title: string;
}

const FullAdminLayout: React.FC<AdminLayoutProps> = ({ children, title }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [viewAsOpen, setViewAsOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const tabRow = useScrollEdges<HTMLElement>(location.pathname);
  const wide = useWide();
  const menuOpen = sidebarOpen && !wide;
  const closeMenu = useRef<HTMLButtonElement>(null);
  const { memberships, realMemberships, preview, isRealOwner, fullName, loading: roleLoading } = useAdminRole();
  const displayName = fullName || 'Admin';
  const isRealAdminSubdomain = window.location.hostname.startsWith('admin.');
  const [seasonName, setSeasonName] = useState<string | null>(null);
  const [today, setToday] = useState<TodayData | null>(() => cachedToday(memberships));
  const [refresh, setRefresh] = useState(0);
  const [dark, setDarkState] = useState(initialDark);
  const setDark = (next: (d: boolean) => boolean) => setDarkState(d => {
    const v = next(d);
    try { localStorage.setItem(THEME_KEY, v ? 'dark' : 'light'); } catch { /* not remembered */ }
    return v;
  });

  // On <html> so dialogs and toasts rendered outside the layout follow it too.
  // Never removed between pages, so moving around doesn't flash the other theme.
  useLayoutEffect(() => {
    document.documentElement.classList.add('admin-theme');
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    getCurrentSeason().then(season => setSeasonName(season?.name ?? null));
  }, []);

  // The phone menu: focus goes into it and back to the button that opened it; Escape closes it.
  // While it is open the page behind is inert, and while it is closed the menu is.
  useEffect(() => {
    if (!menuOpen) return;
    const before = document.activeElement as HTMLElement | null;
    closeMenu.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setSidebarOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); setTimeout(() => before?.focus({ preventScroll: true })); };
  }, [menuOpen]);

  // Sent here from a page this admin can't open, or an address that doesn't exist: say so once.
  const notice = (location.state as { notice?: string } | null)?.notice;
  useEffect(() => {
    if (!notice) return;
    toast({ title: notice });
    navigate(location.pathname + location.search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per notice
  }, [notice]);

  // Menu counts: shared with the Today page, refreshed after writes and on focus.
  useEffect(() => onTodayInvalidated(() => setRefresh(n => n + 1)), []);
  useEffect(() => {
    if (!memberships.length) return;
    let live = true;
    loadToday(memberships).then(d => { if (live) setToday(d); }).catch(() => {});
    return () => { live = false; };
  }, [memberships, location.pathname, refresh]);

  // A preview stopped a write: say so once, whatever the page does with the error.
  useEffect(() => {
    let last = 0;
    const onBlocked = () => {
      if (Date.now() - last < 1500) return;
      last = Date.now();
      toast({ title: 'Preview: not saved', description: 'You are viewing the admin as another level. Exit the preview to make changes.' });
    };
    window.addEventListener(PREVIEW_BLOCKED_EVENT, onBlocked);
    return () => window.removeEventListener(PREVIEW_BLOCKED_EVENT, onBlocked);
  }, [toast]);

  // While the role is still loading, render no menu so a restricted role
  // never sees a flash of pages it can't open.
  const ready = !roleLoading && memberships.length > 0;
  const projects = ready ? visibleProjects(memberships) : [];
  const hasToday = ready && showsToday(memberships);
  const onToday = location.pathname === TODAY_PATH;
  // Opened from Today, in no project: the menu stays as it is on Today.
  const noProject = onToday || location.pathname === TEAM_APPLICATIONS_PATH;
  const here = locate(location.pathname, readProject());
  const projectId: ProjectId = projects.some(p => p.id === here?.project) ? here!.project
    : projects.some(p => p.id === readProject()) ? readProject() : projects[0]?.id ?? 'mun';
  const project = projects.find(p => p.id === projectId);
  const shared = ready ? visibleGroups(SHARED, memberships) : [];
  const group = here ? [...(project?.groups ?? []), ...shared].find(g => g.id === here.group.id) : undefined;
  const counts = menuCounts(today);
  const perProject = today ? projectCounts(today.items) : {};
  const waiting = today ? total(today.items) : 0;

  useEffect(() => {
    if (noProject) return;
    try { sessionStorage.setItem(PROJECT_KEY, projectId); } catch { /* private mode: falls back to TuronMUN */ }
  }, [projectId, noProject]);

  // Ask before leaving a page with unsaved edits (new-tab clicks open normally).
  const go = async (e: React.MouseEvent | null, path: string, nextProject?: ProjectId) => {
    if (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
    }
    if (!(await confirmLeave())) return;
    if (nextProject) { try { sessionStorage.setItem(PROJECT_KEY, nextProject); } catch { /* ignore */ } }
    setSidebarOpen(false);
    navigate(adminPath(path));
  };

  // A tapped notification while the app is open: the worker asks the app to move (admin-sw.js).
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'open' && typeof e.data.path === 'string' && /^\/(?!\/)/.test(e.data.path)) goRef.current(null, e.data.path);
    };
    sw.addEventListener('message', onMessage);
    return () => sw.removeEventListener('message', onMessage);
  }, []);

  const switchProject = (id: ProjectId) => {
    const p = projects.find(x => x.id === id);
    if (p) go(null, p.groups[0].tabs[0].path, id);
  };

  const exitPreview = async () => {
    if (!(await confirmLeave())) return;
    stopPreview();
    window.location.assign(adminPath(homePath(realMemberships) ?? TODAY_PATH));
  };

  const handleLogout = async () => {
    if (!(await confirmLeave())) return;
    try {
      stopPreview();
      // This phone stops getting notifications; needs the session, so before signing out.
      await disablePush();
      await supabase.auth.signOut();
      toast({
        title: "Logged Out",
        description: "You have been successfully logged out",
      });
      navigate(isRealAdminSubdomain ? '/' : '/?subdomain=admin');
    } catch (error) {
      console.error('Logout error:', error);
      toast({
        title: "Logout Failed",
        description: "An error occurred during logout",
        variant: "destructive",
      });
    }
  };

  const itemCls = (active: boolean) => `flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active
    ? 'bg-panel-100 text-panel-800'
    : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'}`;

  const navLink = (g: NavGroup) => {
    const Icon = ICONS[g.icon] ?? Home;
    const active = group?.id === g.id;
    const count = g.badge ? counts[g.badge] ?? 0 : 0;
    return (
      <li key={g.id}>
        <Link
          to={adminPath(g.tabs[0].path)}
          onClick={e => go(e, g.tabs[0].path)}
          aria-current={active ? 'page' : undefined}
          className={itemCls(active)}
        >
          <Icon size={18} aria-hidden="true" className={active ? 'text-panel-600' : 'text-gray-500'} />
          <span>{g.label}</span>
          <Count n={count} />
        </Link>
      </li>
    );
  };

  const sectionLabel = (text: string) => (
    <div className="mb-1.5 mt-5 px-3 text-[11px] font-semibold uppercase tracking-wider text-gray-600">{text}</div>
  );

  const tabs = !noProject && group && group.tabs.length > 1 ? group.tabs : [];
  const heading = onToday ? 'Today' : noProject ? title : group?.label ?? title;
  const subtitle = noProject ? null
    : group && shared.includes(group) ? 'Turon'
    : project ? `${project.label}${seasonName && projectId === 'mun' ? ` · ${seasonName}` : ''}` : null;

  return (
    <div className="flex h-dvh flex-col admin-canvas pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <a href="#admin-main" className="skip-link">Skip to content</a>
      {preview && (
        <div role="status" className="z-40 flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#fde68a] px-4 py-2 text-sm text-[#422006]">
          <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">Viewing as {PROJECT_LABELS[preview.project]} · {LEVEL_LABELS[preview.role]}.</strong>{' '}
            Read-only: saving, decisions and sending are off.
          </span>
          <button type="button" onClick={() => setViewAsOpen(true)} className="font-semibold underline underline-offset-2">Change</button>
          <button type="button" onClick={exitPreview} className="rounded-md bg-[#422006] px-3 py-1 font-semibold text-[#fef3c7]">Exit preview</button>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {/* Mobile sidebar backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black bg-opacity-50 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          ></div>
        )}

        {/* Sidebar */}
        <aside
          {...inert(!wide && !sidebarOpen)}
          className={`fixed inset-y-0 left-0 z-30 flex w-72 max-w-[85vw] transform flex-col border-r pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] lg:w-64 border-gray-200 text-gray-700 shadow-xl transition-transform duration-300 ease-in-out admin-chrome lg:static lg:inset-0 lg:translate-x-0 lg:shadow-none ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex shrink-0 items-center justify-between px-5 py-4">
            <div className="flex items-center gap-2.5">
              <HubMark />
              <span className="text-[17px] font-bold tracking-tight text-gray-900">turon <span className="font-medium text-gray-600">admin</span></span>
            </div>
            <button
              ref={closeMenu}
              onClick={() => setSidebarOpen(false)}
              aria-label="Close menu"
              className="p-2 text-gray-500 transition-colors hover:text-gray-800 lg:hidden"
            >
              <X size={20} />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Admin menu">
            {hasToday && (
              <Link
                to={adminPath(TODAY_PATH)}
                onClick={e => go(e, TODAY_PATH)}
                aria-current={onToday ? 'page' : undefined}
                className={itemCls(onToday)}
              >
                <Sunrise size={18} aria-hidden="true" className={onToday ? 'text-panel-600' : 'text-gray-500'} />
                <span>Today</span>
                <Count n={waiting} strong />
              </Link>
            )}

            {noProject ? (
              <>
                {sectionLabel('Projects')}
                <ul className="space-y-0.5">
                  {projects.map(p => (
                    <li key={p.id}>
                      <Link to={adminPath(p.groups[0].tabs[0].path)} onClick={e => go(e, p.groups[0].tabs[0].path, p.id)} className={itemCls(false)}>
                        <span className={`mx-[5px] h-2 w-2 shrink-0 rounded-full project-dot-${p.id}`} aria-hidden="true" />
                        <span>{p.label}</span>
                        <Count n={perProject[p.id] ?? 0} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                {projects.length > 1 ? (
                  <div className="relative mb-2 mt-4">
                    <label htmlFor="admin-project" className="sr-only">Project</label>
                    <span className={`pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full project-dot-${projectId}`} aria-hidden="true" />
                    <select
                      id="admin-project"
                      value={projectId}
                      onChange={e => switchProject(e.target.value as ProjectId)}
                      className="min-h-10 w-full cursor-pointer appearance-none rounded-lg border border-gray-300 bg-white py-2 pl-8 pr-9 text-sm font-semibold text-gray-900 hover:border-gray-400"
                    >
                      {projects.map(p => (
                        <option key={p.id} value={p.id}>{p.label}{perProject[p.id] ? ` (${perProject[p.id]})` : ''}</option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
                  </div>
                ) : project && (
                  <div className="mb-2 mt-4 flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-gray-900">
                    <span className={`h-2.5 w-2.5 rounded-full project-dot-${project.id}`} aria-hidden="true" />
                    {project.label}
                  </div>
                )}
                <ul className="space-y-0.5">
                  {(project?.groups ?? []).map(navLink)}
                </ul>
              </>
            )}

            {shared.length > 0 && (
              <>
                {sectionLabel('Turon')}
                <ul className="space-y-0.5">{shared.map(navLink)}</ul>
              </>
            )}

            <ul className="mt-4 space-y-0.5 border-t border-gray-200 pt-3">
              <li>
                <Link to={adminPath('/app')} onClick={e => go(e, '/app')} aria-current={location.pathname === '/app' ? 'page' : undefined} className={itemCls(location.pathname === '/app')}>
                  <Smartphone size={18} aria-hidden="true" className="text-gray-500" />
                  <span>App and notifications</span>
                </Link>
              </li>
              <li>
                <a href="/" target="_blank" rel="noopener noreferrer" className={itemCls(false)}>
                  <Globe size={18} aria-hidden="true" className="text-gray-500" />
                  <span>View website</span>
                </a>
              </li>
            </ul>
          </nav>

          {/* Who's signed in */}
          <div className="shrink-0 border-t border-gray-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-panel-100 text-xs font-semibold text-panel-700" aria-hidden="true">
                {(displayName?.charAt(0) || 'A').toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-900">{displayName}</p>
                <p className="truncate text-xs text-gray-600">
                  {preview ? `Previewing: ${PROJECT_LABELS[preview.project]} ${LEVEL_LABELS[preview.role].toLowerCase()}` : describeMemberships(realMemberships)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDark(d => !d)}
                aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={dark ? 'Light theme' : 'Dark theme'}
                className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
              >
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
            {/* Here, not at the end of the menu, so it never scrolls out of view. */}
            <div className="mt-2 flex gap-2">
              {isRealOwner && !preview && (
                <button
                  type="button"
                  onClick={() => setViewAsOpen(true)}
                  className="flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View as another level
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className={`flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-2 text-xs font-medium text-gray-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700 ${isRealOwner && !preview ? '' : 'flex-1'}`}
              >
                {!(isRealOwner && !preview) && <LogOut className="h-3.5 w-3.5" aria-hidden="true" />} Log out
              </button>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <div {...inert(menuOpen)} className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Header: the menu item's name, and its pages as tabs */}
          <header className="z-10 border-b border-gray-200 admin-chrome">
            <div className={`flex items-center px-4 ${tabs.length ? 'pb-2 pt-4' : 'py-4'}`}>
              {/* A narrow window on a computer (mouse); phones and tablets have the bottom bar's "More". */}
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
                className="-ml-2 mr-2 hidden h-11 w-11 shrink-0 items-center justify-center text-gray-700 hover:text-panel-600 [@media(pointer:fine)_and_(max-width:1023px)]:flex"
              >
                <Menu size={24} />
              </button>
              <div className="min-w-0">
                {subtitle && <p className="truncate text-xs text-gray-600">{subtitle}</p>}
                <h1 className="truncate text-xl font-semibold text-gray-900">{heading}</h1>
              </div>
            </div>
            {tabs.length > 0 && (
              <nav ref={tabRow} className="scroll-edges flex gap-1 overflow-x-auto px-4" aria-label={`${group!.label} pages`}>
                {tabs.map(t => {
                  const active = location.pathname === t.path;
                  return (
                    <Link
                      key={t.path}
                      to={adminPath(t.path)}
                      onClick={e => go(e, t.path)}
                      aria-current={active ? 'page' : undefined}
                      className={`shrink-0 whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-sm transition-colors ${active
                          ? 'border-panel-600 font-medium text-gray-900'
                          : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-800'
                        }`}
                    >
                      {t.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </header>

          <Helmet>
            <title>{`${heading} · Turon Admin`}</title>
            <meta name="robots" content="noindex" />
          </Helmet>
          {/* relative: labels hidden with sr-only are positioned, and would otherwise stretch the page past the panel.
              scroll-pb: a field that gets the focus stops above the save bar some forms keep at the bottom. */}
          <main id="admin-main" tabIndex={-1} className="relative flex-1 scroll-pb-28 overflow-y-auto p-4 outline-none sm:p-6">
            {children}
          </main>
          {ready && <AppTabBar memberships={memberships} pathname={location.pathname} items={today?.items ?? []} go={go} onMore={() => setSidebarOpen(true)} />}
        </div>
      </div>
      {/* Mounted only while open, so its inputs never sit hidden in other pages' forms. */}
      {isRealOwner && viewAsOpen && <ViewAsDialog open onClose={() => setViewAsOpen(false)} />}
      <ConfirmHost />
    </div>
  );
};

/**
 * team.turon.one/admin reuses the application and team pages with its own
 * small shell (TeamAdminLayout); everywhere else it's the full admin panel.
 */
const AdminLayout: React.FC<AdminLayoutProps> = props =>
  useSubdomain() === 'team' ? <TeamAdminLayout {...props} /> : <FullAdminLayout {...props} />;

export default AdminLayout;
