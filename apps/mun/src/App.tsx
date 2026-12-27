import { Toaster } from "@/components/ui/toaster";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Outlet, useLocation, Navigate } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSubdomain } from "./hooks/use-subdomain";
import { previewBase } from './lib/previewPath';
import { analyticsUrl } from './lib/analyticsUrl';
import { animatedPage } from './lib/animatedPage';

import '@/styles/mobile.css';

// Route guards stay eager — they're tiny and run before any page renders.
import AdminRoute, { TodayRoute, UnknownAdminPage } from "./components/admin/AdminRoute";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import { useAdminRole } from "./hooks/useAdminRole";
import type { Access, Level } from "./lib/adminNav";
import ChairRoute from "./components/chair/ChairRoute";

import ErrorBoundary from "./components/ErrorBoundary";
import { Seo } from "./components/seo";
import { ConfirmHost } from '@/components/admin/ConfirmDialog';

// ── Lazy-loaded pages ────────────────────────────────────────────────
// Splits each page into its own chunk so the marketing-site visitor
// doesn't download admin or dashboard code, and vice versa.
// Pages with framer-motion use animatedPage(), so the library comes only with them.
const Index = animatedPage(() => import("./pages/Index"));
const About = animatedPage(() => import("./pages/About"));
const Committees = animatedPage(() => import("./pages/Committees"));
const Registration = animatedPage(() => import("./pages/Registration"));
const Schedule = animatedPage(() => import("./pages/Schedule"));
const ResourcesPage = animatedPage(() => import("./pages/Resources"));
const Contact = animatedPage(() => import("./pages/Contact"));
const PastConferences = animatedPage(() => import("./pages/PastConferences"));
const EventUpdates = animatedPage(() => import("./pages/EventUpdates"));
const SeasonRoute = animatedPage(() => import("./pages/seasons/SeasonRoute"));
const Login = animatedPage(() => import("./pages/Login"));
const Signup = animatedPage(() => import("./pages/Signup"));
const ResetPassword = animatedPage(() => import("./pages/ResetPassword"));
const ResetPasswordChange = animatedPage(() => import("./pages/ResetPasswordChange"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const RegistrationSelection = animatedPage(() => import("./pages/RegistrationSelection"));
const ChairApplication = animatedPage(() => import("./pages/ChairApplication"));
const VolunteerApplication = animatedPage(() => import("./pages/VolunteerApplication"));
const NotFound = animatedPage(() => import("./pages/NotFound"));
const Awards = animatedPage(() => import("./pages/Awards"));
const Verify = animatedPage(() => import("./pages/Verify"));

// Admin pages — only ever loaded for the admin subdomain
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminCommittees = lazy(() => import("./pages/admin/AdminCommittees"));
const AdminSchedule = lazy(() => import("./pages/admin/AdminSchedule"));
const AdminResources = lazy(() => import("./pages/admin/AdminResources"));
const AdminMessages = lazy(() => import("./pages/admin/AdminMessages"));
const Delegates = lazy(() => import("./pages/admin/Delegates"));
const DebateDay = lazy(() => import("./pages/admin/DebateDay"));
const DebateCheckIn = lazy(() => import("./pages/admin/DebateCheckIn"));
const DebateHome = lazy(() => import("./pages/admin/DebateHome"));
const AdminTelegram = lazy(() => import("./pages/admin/Telegram"));
const Judging = lazy(() => import("./pages/admin/Judging"));
const JudgingPrint = lazy(() => import("./pages/admin/JudgingPrint"));
const Allocation = lazy(() => import("./pages/admin/Allocation"));
const ChairManagement = lazy(() => import("./pages/admin/ChairManagement"));
const AdminVolunteers = lazy(() => import("./pages/admin/AdminVolunteers"));
const AdminAnalytics = lazy(() => import("./pages/admin/Analytics"));
const AdminAwards = lazy(() => import("./pages/admin/AdminAwards"));
const AdminCertificates = lazy(() => import("./pages/admin/Certificates"));
const SiteContent = lazy(() => import("./pages/admin/SiteContent"));
const AdminEmails = lazy(() => import("./pages/admin/AdminEmails"));
const AdminTeam = lazy(() => import("./pages/admin/AdminTeam"));
const DebateRegistrations = lazy(() => import("./pages/admin/DebateRegistrations"));
const CheckIn = lazy(() => import("./pages/admin/CheckIn"));
const FormSettings = lazy(() => import("./pages/admin/FormSettings"));
const AdminAccounts = lazy(() => import("./pages/admin/AdminAccounts"));
const Seasons = lazy(() => import("./pages/admin/Seasons"));
const ActivityLog = lazy(() => import("./pages/admin/ActivityLog"));
const ProgramApplications = lazy(() => import("./pages/admin/ProgramApplications"));
const ProgramRoundSettings = lazy(() => import("./pages/admin/ProgramRound"));
const ProgramCheckIn = lazy(() => import("./pages/admin/ProgramCheckIn"));
const AdminPhoneApp = lazy(() => import("./pages/admin/PhoneApp"));
const AdminToday = lazy(() => import("./pages/admin/Today"));

// Delegate dashboard
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Overview = lazy(() => import("./pages/dashboard/Overview"));
const MyApplication = lazy(() => import("./pages/dashboard/MyApplication"));
const MyCommittee = lazy(() => import("./pages/dashboard/MyCommittee"));
const DashboardMessages = lazy(() => import("./pages/dashboard/Messages"));
const DashboardSettings = lazy(() => import("./pages/dashboard/Settings"));
const LiveSession = lazy(() => import("./pages/dashboard/LiveSession"));
const MyHistory = lazy(() => import("./pages/dashboard/MyHistory"));

// Chair dashboard
// Turon Debate (debat.turonmun.com)
const DebateLanding = animatedPage(() => import("./pages/debate/DebateLanding"));
const SiteNotFound = lazy(() => import("./components/SiteNotFound"));
const DebateLogin = animatedPage(() => import("./pages/debate/DebateLogin"));
const DebateRegister = animatedPage(() => import("./pages/debate/DebateRegister"));
const DebateCertificate = animatedPage(() => import("./pages/debate/DebateCertificate"));
const DebateCertificates = animatedPage(() => import("./pages/debate/DebateCertificates"));
// Vibe Turon (vibe.turon.one)
const VibeLanding = animatedPage(() => import("./pages/vibe/VibeLanding"));
const VibeApply = lazy(() => import("./pages/vibe/VibeApply"));
// Turon team (team.turon.one) and its admin (team.turon.one/admin)
const TeamHome = lazy(() => import("./pages/team/TeamHome"));
const TeamApply = lazy(() => import("./pages/team/TeamApply"));
const TeamRoles = lazy(() => import("./pages/team/TeamRoles"));
const TeamAdminGate = lazy(() => import("./components/team/TeamAdminGate"));
const TeamDashboard = lazy(() => import("./pages/team/TeamDashboard"));
const TeamLetter = lazy(() => import("./pages/team/TeamLetter"));
const TeamVerify = lazy(() => import("./pages/team/TeamVerify"));
// Media tasks (team.turon.one/tasks)
const MediaGate = lazy(() => import("./components/media/MediaGate"));
const MediaTasks = lazy(() => import("./pages/media/MediaTasks"));
const MediaTaskForm = lazy(() => import("./pages/media/MediaTaskForm"));
const MediaTaskPage = lazy(() => import("./pages/media/MediaTaskPage"));
const MediaSubmit = lazy(() => import("./pages/media/MediaSubmit"));
const MediaArchive = lazy(() => import("./pages/media/MediaArchive"));
const MediaAlerts = lazy(() => import("./pages/media/MediaAlerts"));
const MediaPeople = lazy(() => import("./pages/media/MediaPeople"));
const MediaDrive = lazy(() => import("./pages/media/MediaDrive"));
// Turon Research: the pages that need an account or a form (the rest of the site is static)
const ResearchApply = lazy(() => import("./pages/research/ResearchApply"));
const ResearchMe = lazy(() => import("./pages/research/ResearchMe"));
const ResearchParent = lazy(() => import("./pages/research/ResearchParent"));
const ResearchHelp = lazy(() => import("./pages/research/ResearchHelp"));
const ResearchWrite = lazy(() => import("./pages/research/ResearchWrite"));
const ResearchFiles = lazy(() => import("./pages/research/ResearchFiles"));
const ResearchPrint = lazy(() => import("./pages/research/ResearchPrint"));
const ResearchGroup = lazy(() => import("./pages/research/ResearchGroup"));
const ResearchGroups = lazy(() => import("./pages/admin/ResearchGroups"));
const ResearchWeeks = lazy(() => import("./pages/admin/ResearchWeeks"));
const ResearchHelpers = lazy(() => import("./pages/admin/ResearchHelpers"));

const ChairLogin = lazy(() => import("./pages/chair/ChairLogin"));
const ChairDashboardLayout = lazy(() => import("./pages/dashboard/ChairDashboard"));
const ChairOverview = animatedPage(() => import("./pages/dashboard/chair/Overview"));
const ChairAnnouncements = animatedPage(() => import("./pages/dashboard/chair/Announcements"));
const ChairPositionPapers = animatedPage(() => import("./pages/dashboard/chair/PositionPapers"));
const ChairAwards = animatedPage(() => import("./pages/dashboard/chair/Awards"));
const ChairSchedule = animatedPage(() => import("./pages/dashboard/chair/Schedule"));
const ChairDelegates = animatedPage(() => import("./pages/dashboard/chair/Delegates"));
const CommandCenter = lazy(() => import("./pages/dashboard/chair/CommandCenter"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 10 * 60 * 1000, // 10 minutes - data stays fresh longer
      gcTime: 15 * 60 * 1000, // 15 minutes - garbage collection time
      refetchOnMount: false, // Don't refetch on component mount if data is fresh
    },
  },
});

/** The MUN greeting. If its file won't load, the page opens without it. */
const SplashScreen = lazy(async () => {
  try {
    const [{ default: Splash }, { default: CalmMotion }] = await Promise.all([import('./components/ui/SplashScreen'), import('./components/CalmMotion')]);
    return { default: ({ onComplete }: { onComplete: () => void }) => <CalmMotion><Splash onComplete={onComplete} /></CalmMotion> };
  } catch {
    return { default: NoSplash };
  }
});
const NoSplash = ({ onComplete }: { onComplete: () => void }) => {
  useEffect(onComplete, [onComplete]);
  return null;
};

/** Turon Debate and Vibe Turon pages on the main host: light, no MUN splash. */
const isProjectPath = () => /^\/(debat|vibe|research)(\/|$)/.test(window.location.pathname);

// Lightweight fallback while a route chunk is being fetched. Navy on the
// public site so pages don't flash white; the admin, chair and Turon Debate
// pages are light.
const RouteFallback = () => {
  const subdomain = useSubdomain();
  // Only the TuronMUN home page opens dark; every other page is light.
  const dark = subdomain === 'none' && window.location.pathname === '/';
  return (
    <div className={`min-h-screen flex items-center justify-center ${dark ? 'bg-diplomatic-900' : 'bg-white'}`}>
      <div className={`w-8 h-8 border-4 border-t-transparent rounded-full animate-spin ${dark ? 'border-gold-400' : 'border-diplomatic-500'}`} />
    </div>
  );
};

// Shown instead of a blank page when something crashes. A reload fetches fresh
// files, which fixes the usual cause (a stale copy after a deploy). Offline, a
// page that wasn't opened before can't load: wait for the internet, then reload.
const CrashScreen = () => {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    if (!offline) return;
    const back = () => window.location.reload();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [offline]);
  const retry = () => (navigator.onLine ? window.location.reload() : setOffline(true));
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F6FB] px-4">
      <div role="alert" className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-xl">
        <h1 className="mb-2 text-xl font-semibold text-diplomatic-900">{offline ? "You're offline" : "This page didn't load properly"}</h1>
        <p className="mb-6 text-sm text-neutral-600">{offline ? 'This page needs the internet. It opens by itself when you are back online.' : 'Reloading usually fixes it.'}</p>
        <button
          onClick={retry}
          className="w-full rounded-lg bg-diplomatic-700 px-4 py-2.5 font-semibold text-white hover:bg-diplomatic-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-400"
        >
          {offline ? 'Try again' : 'Reload page'}
        </button>
      </div>
    </div>
  );
};

// Page titles for the public site. Pages that set their own <Seo> (home,
// team, seasons) override this, since theirs mounts later.
const PAGE_TITLES: Record<string, string> = {
  '/about': 'About', '/event-updates': 'Updates', '/committees': 'Committees',
  '/register': 'Register', '/register/delegate': 'Delegate application',
  '/register/chair': 'Chair application', '/register/volunteer': 'Volunteer application',
  '/login': 'Sign in', '/signup': 'Create an account', '/reset-password': 'Reset password',
  '/schedule': 'Schedule', '/resources': 'Resources', '/contact': 'Contact',
  '/past-conferences': 'Past conferences', '/awards': 'Awards', '/verify': 'Certificate',
  '/dashboard': 'My dashboard', '/chair-login': 'Chair sign in', '/chair-dashboard': 'Chair dashboard',
  '/dashboard/application': 'My application', '/dashboard/committee': 'My committee', '/dashboard/live': 'Live session',
  '/dashboard/messages': 'Messages', '/dashboard/history': 'My history', '/dashboard/settings': 'Settings',
};
// Search-result text for the public pages (the rest use the site default from
// Admin → Site content → Search & sharing). One sentence or two, about 150 characters.
const PAGE_DESCRIPTIONS: Record<string, string> = {
  '/about': 'How TuronMUN started at the Presidential School in Fergana in 2024, and what the student-run Model United Nations conference does today.',
  '/committees': 'The committees at TuronMUN and the topics each one debates: UNGA, ECOSOC, the Human Rights Council, the WTO and more.',
  '/register': 'Apply to TuronMUN as a delegate, chair or observer, and find out when applications for the next season open.',
  '/resources': 'Materials to help TuronMUN delegates prepare: country research, resolution templates and a diplomatic glossary.',
  '/contact': 'Contact the TuronMUN team in Fergana, Uzbekistan by email, phone or Instagram, or send a message through the form.',
  '/past-conferences': 'Every TuronMUN season since 2024: where it was held, how many delegates and committees, and photos from the day.',
  '/event-updates': 'News about the next TuronMUN season: dates, venue and applications.',
  '/schedule': 'The TuronMUN conference schedule: sessions, breaks and ceremonies, day by day.',
  '/awards': 'TuronMUN awards: the delegates recognised for their work in committee.',
};
const PageTitle = () => {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '') || '/';
  // Exact page first (dashboard sub-pages have their own), else the section.
  const title = PAGE_TITLES[path] ?? PAGE_TITLES[path.split('/').slice(0, 2).join('/')];
  return title ? <Seo title={title} description={PAGE_DESCRIPTIONS[path]} /> : null;
};

// Scroll to top on route change
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    // Scroll to top when pathname changes
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
};

// Vercel Web Analytics: which page views are counted, and under which address.
// Speed Insights uses the same rule: a private code in a path never leaves the browser.
const countPage = <T extends { url: string }>(event: T): T | null => {
  const url = analyticsUrl(event.url);
  return url ? { ...event, url } : null;
};

// Certificates sits in two menus: MUN lead/academics and Debate lead.
const CertificatesRoute = ({ children }: { children: ReactNode }) => {
  const { can, loading } = useAdminRole();
  if (loading) return <AdminRoute project="mun" roles={['lead', 'academics']}>{children}</AdminRoute>;
  return can('debate', ['lead'])
    ? <AdminRoute project="debate" roles={['lead']}>{children}</AdminRoute>
    : <AdminRoute project="mun" roles={['lead', 'academics']}>{children}</AdminRoute>;
};

// The team page moved to team.turon.one (2026-12): old links go there.
const TEAM_HOME = (import.meta.env.VITE_TEAM_URL as string | undefined)?.replace(/\/+$/, '') || 'https://team.turon.one';

// A path this app doesn't serve on this host (research.turon.one): load the static site.
const LeaveApp = ({ to }: { to: string }) => {
  useEffect(() => { window.location.replace(to); }, [to]);
  return null;
};

// Old admin address → new one, keeping the query (?stage=…, ?subdomain=…).
const KeepQueryRedirect = ({ to }: { to: string }) => {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
};

// Keep the legacy /mun?subdomain=admin|chair entry points. MUN and Team
// previews use router basenames, so their home links keep the public prefix.
const MunEntry = ({ children }: { children: ReactNode }) => {
  const { pathname, search } = useLocation();
  if (pathname === '/mun' || pathname === '/mun/') return <Navigate to={`/${search}`} replace />;
  return <>{children}</>;
};

const App = () => {
  // Splash greets a visitor once per browser session, not on every reload or link.
  const [showSplash, setShowSplash] = useState(() => {
    try { return !sessionStorage.getItem('turonmun:splash'); } catch { return true; }
  });
  const endSplash = useCallback(() => {
    setShowSplash(false);
    try { sessionStorage.setItem('turonmun:splash', '1'); } catch { /* private mode */ }
  }, []);
  const subdomain = useSubdomain();

  const renderRoutes = () => {
    if (subdomain === 'admin') {
      // Who may open each page: docs/ADMIN_V2_SPEC.md section 1, the same pairs as src/lib/adminNav.ts.
      const MUN_ACADEMIC = ['lead', 'academics'] as Level[];
      const gate = (project: Access['project'], roles: Level[], page: ReactNode) => <AdminRoute project={project} roles={roles}>{page}</AdminRoute>;
      const owner = (page: ReactNode) => gate('all', ['owner'], page);
      return (
        <Routes>
          <Route path="/" element={<AdminLogin />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/today" element={<TodayRoute><AdminToday /></TodayRoute>} />
          {/* Every level: installing the app and choosing notifications */}
          <Route path="/app" element={gate('any', ['lead', 'academics', 'logistics', 'desk', 'reviewer', 'judge'], <AdminPhoneApp />)} />
          <Route path="/dashboard" element={gate('mun', ['lead', 'academics', 'logistics'], <AdminDashboard />)} />
          <Route path="/committees" element={gate('mun', MUN_ACADEMIC, <AdminCommittees />)} />
          <Route path="/schedule" element={gate('mun', MUN_ACADEMIC, <AdminSchedule />)} />
          <Route path="/resources" element={gate('mun', MUN_ACADEMIC, <AdminResources />)} />
          <Route path="/applications" element={<KeepQueryRedirect to="/delegates" />} />
          <Route path="/messages" element={gate('mun', MUN_ACADEMIC, <AdminMessages />)} />
          <Route path="/telegram" element={owner(<AdminTelegram />)} />
          <Route path="/delegates" element={gate('mun', MUN_ACADEMIC, <Delegates />)} />
          <Route path="/allocation" element={gate('mun', MUN_ACADEMIC, <Allocation />)} />
          <Route path="/country-matrix" element={<Navigate to="/allocation?view=matrix" replace />} />
          <Route path="/chairs" element={gate('mun', MUN_ACADEMIC, <ChairManagement />)} />
          <Route path="/volunteers" element={gate('mun', ['lead', 'logistics'], <AdminVolunteers />)} />
          <Route path="/debate" element={gate('debate', ['lead', 'reviewer'], <DebateRegistrations />)} />
          <Route path="/debate-day" element={gate('debate', ['lead'], <DebateDay />)} />
          <Route path="/debate-home" element={gate('debate', ['lead', 'reviewer'], <DebateHome />)} />
          <Route path="/debate-site" element={owner(<SiteContent only="debate" />)} />
          <Route path="/judging" element={gate('debate', ['lead', 'judge', 'reviewer'], <Judging />)} />
          <Route path="/judging/print" element={gate('debate', ['lead', 'judge', 'reviewer'], <JudgingPrint />)} />
          <Route path="/analytics" element={gate('mun', MUN_ACADEMIC, <AdminAnalytics />)} />
          <Route path="/awards" element={gate('mun', MUN_ACADEMIC, <AdminAwards />)} />
          {/* Certificates is in both menus: MUN lead/academics, Debate lead. */}
          <Route path="/certificates" element={<CertificatesRoute><AdminCertificates /></CertificatesRoute>} />
          <Route path="/content" element={owner(<SiteContent />)} />
          <Route path="/homepage" element={<Navigate to="/content" replace />} />
          <Route path="/team" element={<LeaveApp to={`${TEAM_HOME}/admin/people`} />} />
          <Route path="/team/applications" element={gate('team', ['director'], <ProgramApplications project="team" />)} />
          <Route path="/media-tasks" element={<LeaveApp to={`${TEAM_HOME}/tasks`} />} />
          <Route path="/team/round" element={<LeaveApp to={`${TEAM_HOME}/admin/form`} />} />
          <Route path="/check-in" element={gate('mun', ['lead', 'academics', 'logistics', 'desk'], <CheckIn />)} />
          <Route path="/debate-check-in" element={gate('debate', ['lead', 'desk'], <DebateCheckIn />)} />
          <Route path="/reset-password-change" element={<ResetPasswordChange />} />
          <Route path="/forms" element={gate('mun', MUN_ACADEMIC, <FormSettings />)} />
          <Route path="/accounts" element={gate('any', ['lead'], <AdminAccounts />)} />
          <Route path="/seasons" element={owner(<Seasons />)} />
          <Route path="/activity" element={owner(<ActivityLog />)} />
          {/* Vibe Turon and Turon Research */}
          <Route path="/vibe/applications" element={gate('vibe', ['lead', 'reviewer'], <ProgramApplications project="vibe" />)} />
          <Route path="/vibe/round" element={gate('vibe', ['lead'], <ProgramRoundSettings project="vibe" />)} />
          <Route path="/vibe/check-in" element={gate('vibe', ['lead', 'desk'], <ProgramCheckIn project="vibe" />)} />
          <Route path="/vibe-site" element={owner(<SiteContent only="vibe" />)} />
          <Route path="/emails" element={owner(<AdminEmails />)} />
          <Route path="/launch" element={owner(<SiteContent only="launch" />)} />
          <Route path="/research/applications" element={gate('research', ['lead', 'reviewer'], <ProgramApplications project="research" />)} />
          <Route path="/research/helpers" element={gate('research', ['lead'], <ResearchHelpers />)} />
          <Route path="/research/groups" element={gate('research', ['lead'], <ResearchGroups />)} />
          <Route path="/research/weeks" element={gate('research', ['lead'], <ResearchWeeks />)} />
          <Route path="/research/round" element={gate('research', ['lead'], <ProgramRoundSettings project="research" />)} />
          <Route path="*" element={<UnknownAdminPage />} />
        </Routes>
      );
    }

    if (subdomain === 'debate') {
      return (
        <Routes>
          <Route path="/" element={<DebateLanding />} />
          <Route path="/login" element={<DebateLogin />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/register" element={<DebateRegister />} />
          <Route path="/certificates" element={<DebateCertificates />} />
          <Route path="/verify" element={<DebateCertificate />} />
          <Route path="/verify/:code" element={<DebateCertificate />} />
          <Route path="/reset-password-change" element={<ResetPasswordChange />} />
          <Route path="*" element={<SiteNotFound site="debate" />} />
        </Routes>
      );
    }

    if (subdomain === 'vibe') {
      return (
        <Routes>
          <Route path="/" element={<VibeLanding />} />
          <Route path="/apply" element={<VibeApply />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/reset-password-change" element={<ResetPasswordChange />} />
          <Route path="*" element={<SiteNotFound site="vibe" />} />
        </Routes>
      );
    }

    // team.turon.one: the team page, "Join the team", and its admin (owners; Directors only the applications).
    if (subdomain === 'team') {
      const teamAdmin = (path: string, page: ReactNode, directors = false) => <TeamAdminGate returnTo={path} directors={directors}>{page}</TeamAdminGate>;
      return (
        <Routes>
          <Route path="/" element={<TeamHome />} />
          {/* Keep the /team alias for local development with ?subdomain=team. */}
          <Route path="/team" element={<TeamHome />} />
          <Route path="/apply" element={<TeamApply />} />
          <Route path="/roles" element={<TeamRoles />} />
          <Route path="/dashboard" element={<TeamDashboard />} />
          <Route path="/dashboard/letter" element={<TeamLetter />} />
          <Route path="/verify" element={<TeamVerify />} />
          <Route path="/verify/:code" element={<TeamVerify />} />
          <Route path="/admin" element={teamAdmin('/admin', <ProgramApplications project="team" />, true)} />
          <Route path="/admin/form" element={teamAdmin('/admin/form', <ProgramRoundSettings project="team" />)} />
          <Route path="/admin/people" element={teamAdmin('/admin/people', <AdminTeam />)} />
          <Route path="/tasks" element={<MediaGate><Outlet /></MediaGate>}>
            <Route index element={<MediaTasks />} />
            <Route path="new" element={<MediaTaskForm key="new" />} />
            <Route path="archive" element={<MediaArchive />} />
            <Route path="alerts" element={<MediaAlerts />} />
            <Route path="people" element={<MediaPeople />} />
            <Route path="drive" element={<MediaDrive />} />
            <Route path=":id" element={<MediaTaskPage />} />
            <Route path=":id/edit" element={<MediaTaskForm key="edit" />} />
            <Route path=":id/submit" element={<MediaSubmit />} />
          </Route>
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/reset-password-change" element={<ResetPasswordChange />} />
          <Route path="*" element={<SiteNotFound site="team" />} />
        </Routes>
      );
    }

    // research.turon.one: the site is static; this app serves the application, "My paper", the parent's and helpers' pages and the sign-in return.
    if (subdomain === 'research') {
      return (
        <Routes>
          <Route path="/apply" element={<ResearchApply />} />
          <Route path="/me" element={<ResearchMe />} />
          <Route path="/me/files" element={<ResearchFiles />} />
          <Route path="/me/paper" element={<ResearchPrint />} />
          <Route path="/me/write/:part" element={<ResearchWrite />} />
          <Route path="/group" element={<ResearchGroup />} />
          <Route path="/parent" element={<ResearchParent />} />
          <Route path="/parent/:code" element={<ResearchParent />} />
          <Route path="/help" element={<ResearchHelp />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/reset-password-change" element={<ResetPasswordChange />} />
          <Route path="*" element={<LeaveApp to="/" />} />
        </Routes>
      );
    }

    if (subdomain === 'chair') {
      return (
        <Routes>
          <Route path="/" element={<ChairLogin />} />
          {/* OAuth return lands here; AuthCallback honours ?next=/dashboard.
              Without this route the chair subdomain's catch-all bounced the
              Google sign-in back to the login page. */}
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/reset-password-change" element={<ResetPasswordChange />} />
          <Route element={<ChairRoute><ChairDashboardLayout /></ChairRoute>}>
            <Route path="/dashboard" element={<ChairOverview />} />
            <Route path="/announcements" element={<ChairAnnouncements />} />
            <Route path="/papers" element={<ChairPositionPapers />} />
            <Route path="/awards" element={<ChairAwards />} />
            <Route path="/schedule" element={<ChairSchedule />} />
            <Route path="/delegates" element={<ChairDelegates />} />
            <Route path="/command" element={<CommandCenter />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      );
    }

    return (
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/about" element={<About />} />
        <Route path="/event-updates" element={<EventUpdates />} />
        <Route path="/committees" element={<Committees />} />
        <Route path="/register" element={<RegistrationSelection />} />
        <Route path="/register/delegate" element={<ProtectedRoute><Registration /></ProtectedRoute>} />
        <Route path="/register/chair" element={<ProtectedRoute><ChairApplication /></ProtectedRoute>} />
        <Route path="/register/volunteer" element={<ProtectedRoute><VolunteerApplication /></ProtectedRoute>} />
        <Route path="/registration" element={<Navigate to="/register" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/reset-password-change" element={<ResetPasswordChange />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/schedule" element={<Schedule />} />
        <Route path="/resources" element={<ResourcesPage />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/past-conferences" element={<PastConferences />} />
        <Route path="/awards" element={<Awards />} />
        <Route path="/team" element={<LeaveApp to={TEAM_HOME} />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/verify/:code" element={<Verify />} />
        <Route path="/seasons/Season5" element={<Navigate to="/seasons/5" replace />} />
        {/* Every past season (built-in and admin-added) — see Site content → Seasons */}
        <Route path="/seasons/:slug" element={<SeasonRoute />} />

        {/* Turon Debate at turonmun.com/debat (same pages as debat.turonmun.com) */}
        <Route path="/debat" element={<DebateLanding />} />
        <Route path="/debat/login" element={<DebateLogin />} />
        <Route path="/debat/register" element={<DebateRegister />} />
        <Route path="/debat/certificates" element={<DebateCertificates />} />
        <Route path="/debat/verify/:code" element={<DebateCertificate />} />

        {/* Vibe Turon at /vibe (same page as vibe.turon.one) */}
        <Route path="/vibe" element={<VibeLanding />} />
        <Route path="/vibe/apply" element={<VibeApply />} />

        {/* Turon Research at /research/… on preview addresses (research.turon.one/… on the live site) */}
        <Route path="/research/apply" element={<ResearchApply />} />
        <Route path="/research/me" element={<ResearchMe />} />
        <Route path="/research/me/files" element={<ResearchFiles />} />
        <Route path="/research/me/paper" element={<ResearchPrint />} />
        <Route path="/research/me/write/:part" element={<ResearchWrite />} />
        <Route path="/research/group" element={<ResearchGroup />} />
        <Route path="/research/parent" element={<ResearchParent />} />
        <Route path="/research/parent/:code" element={<ResearchParent />} />
        <Route path="/research/help" element={<ResearchHelp />} />

        {/* Chair login & dashboard (non-subdomain access) */}
        <Route path="/chair-login" element={<ChairLogin />} />
        <Route path="/chair-dashboard" element={<ChairRoute><ChairDashboardLayout /></ChairRoute>}>
          <Route index element={<ChairOverview />} />
          <Route path="command" element={<CommandCenter />} />
          <Route path="announcements" element={<ChairAnnouncements />} />
          <Route path="papers" element={<ChairPositionPapers />} />
          <Route path="awards" element={<ChairAwards />} />
          <Route path="schedule" element={<ChairSchedule />} />
          <Route path="delegates" element={<ChairDelegates />} />
        </Route>

        <Route path="/dashboard" element={<Dashboard />}>
          <Route index element={<Overview />} />
          <Route path="application" element={<MyApplication />} />
          <Route path="committee" element={<MyCommittee />} />
          <Route path="live" element={<LiveSession />} />
          <Route path="messages" element={<DashboardMessages />} />
          <Route path="history" element={<MyHistory />} />
          <Route path="settings" element={<DashboardSettings />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  };

  return (
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
          <Toaster />
          {showSplash && subdomain === 'none' && !isProjectPath() && (
            <Suspense fallback={<div className="fixed inset-0 z-[9999] bg-diplomatic-900" />}>
              <SplashScreen onComplete={endSplash} />
            </Suspense>
          )}
          <BrowserRouter basename={previewBase() || undefined}>
            <ScrollToTop />
            {subdomain === 'none' && <PageTitle />}

            {/* "Are you sure?" boxes. Before the pages, so the admin panel's own one wins there. */}
            <ConfirmHost />

            {/* Without this, any crash (e.g. a page file that won't load) leaves a blank page. */}
            <ErrorBoundary fallback={<CrashScreen />}>
              <Suspense fallback={<RouteFallback />}>
                <MunEntry>{renderRoutes()}</MunEntry>
              </Suspense>
            </ErrorBoundary>

            <Analytics beforeSend={countPage} />
            <SpeedInsights beforeSend={countPage} />
          </BrowserRouter>
      </HelmetProvider>
    </QueryClientProvider>
  );
};

export default App;
