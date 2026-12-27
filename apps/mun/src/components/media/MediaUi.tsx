import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Archive, Bell, ListChecks, Loader2, Users } from 'lucide-react';
import { ConfirmHost } from '@/components/admin/ConfirmDialog';
import { TeamMark, teamFocus, teamFocusDark } from '@/components/team/TeamShell';
import { dueText, isLate, latest, manages, PROJECTS, statusText, type MediaTask } from '@/lib/mediaRules';
import { confirmLeave } from '@/hooks/useUnsavedChanges';
import { useWide } from '@/hooks/usePhone';
import { useMedia } from './MediaGate';
import { plainError } from '@/lib/plainError';

export const ui = {
  primary: `inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#013399] px-6 text-base font-semibold text-white transition-colors hover:bg-[#001644] disabled:opacity-60 ${teamFocus}`,
  secondary: `inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#013399] bg-white px-5 text-base font-semibold text-[#013399] transition-colors hover:bg-[#EEF3FD] disabled:opacity-60 ${teamFocus}`,
  text: `inline-flex min-h-[44px] items-center gap-1.5 rounded font-semibold text-[#013399] underline underline-offset-[3px] hover:text-[#001644] disabled:opacity-60 ${teamFocus}`,
  danger: `inline-flex min-h-[44px] items-center rounded font-semibold text-[#A3123A] underline underline-offset-[3px] disabled:opacity-60 ${teamFocus}`,
  input: 'w-full rounded-xl border-[1.5px] border-[#AEBBD6] bg-white px-3.5 py-3 text-base text-[#0D1E4A] placeholder:text-[#5A6B92] focus:border-[#013399] focus:outline-none focus:ring-2 focus:ring-[#013399]/25',
  label: 'mb-1.5 block text-sm font-semibold',
  heading: 'border-b border-[#D5DEEE] pb-2 text-base font-bold text-[#013399]',
  muted: 'text-[#42557E]',
};

const TABS = [
  { to: '/tasks', label: 'Tasks', icon: ListChecks, end: true },
  { to: '/tasks/archive', label: 'Archive', icon: Archive },
  { to: '/tasks/alerts', label: 'Alerts', icon: Bell },
  { to: '/tasks/people', label: 'Team', icon: Users, managers: true },
];

const wrap = 'mx-auto w-full max-w-2xl px-5 lg:max-w-5xl';

/** A finger, not a mouse: for wording that names the device. */
export const touch = () => window.matchMedia('(pointer: coarse)').matches;

/** Page head for the browser. The icon and app name for the Home Screen are in the static page (scripts/host-meta.mjs). */
export const MediaHead = ({ title }: { title: string }) => (
  <Helmet>
    <title>{`${title} · Turon Tasks`}</title>
    <meta name="robots" content="noindex" />
    <meta name="theme-color" content="#013399" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@700&display=swap" />
  </Helmet>
);

interface PageProps {
  title: string; sub?: React.ReactNode; children: React.ReactNode;
  /** Back link; pages without one show the tabs. */
  back?: string;
  /** The page's main buttons: fixed to the bottom on a phone, under the content on a laptop, and never below the screen. */
  bar?: React.ReactNode;
  /** Forms and reading pages: one comfortable column on a laptop. */
  narrow?: boolean;
}

/** Blue header and the page. Phones: tabs or the page's buttons at the bottom. Laptops: tabs in the header. */
export function MediaPage({ title, sub, back, bar, narrow, children }: PageProps) {
  const { level } = useMedia();
  const wide = useWide();
  const navigate = useNavigate();
  // Every way out of the page asks first while something isn't saved or is still uploading.
  const leave = async (e: React.MouseEvent, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (await confirmLeave()) navigate(to);
  };
  const tabs = TABS.filter(t => !t.managers || manages(level));
  return (
    <div className="media-page flex min-h-[100dvh] flex-col bg-[#F3F6FB] font-sans text-[#0D1E4A] antialiased">
      <MediaHead title={title} />
      <header className="bg-[#013399] pt-[env(safe-area-inset-top)] text-white">
        {wide && (
          <div className="border-b border-white/20">
            <div className={`${wrap} flex items-center justify-between`}>
              <p className="flex items-center gap-2 text-[15px] font-medium text-[#D5DFF7]"><TeamMark className="h-6 w-6 text-white" /> Turon media team</p>
              <nav aria-label="Main" className="flex gap-7">
                {tabs.map(({ to, label, end }) => (
                  <NavLink key={to} to={to} end={end} onClick={e => leave(e, to)} className={({ isActive }) => `flex min-h-[56px] items-center border-b-[3px] px-1 pt-[3px] font-semibold ${teamFocusDark} ${isActive ? 'border-[#F6A81C] text-white' : 'border-transparent text-[#D5DFF7] hover:text-white'}`}>{label}</NavLink>
                ))}
              </nav>
            </div>
          </div>
        )}
        <div className={`${wrap} pb-[18px] pt-4 lg:pb-6 lg:pt-5`}>
          {back ? (
            <Link to={back} onClick={e => leave(e, back)} className={`-ml-1.5 inline-flex min-h-[44px] items-center rounded px-1.5 font-medium text-[#D5DFF7] hover:text-white ${teamFocusDark}`}>
              <span aria-hidden="true" className="mr-1.5">‹</span>Back
            </Link>
          ) : !wide && (
            <p className="flex items-center gap-2 pb-2 text-sm text-[#C9D6F5]"><TeamMark className="h-5 w-5 text-white" /> Turon media team</p>
          )}
          <h1 className="break-words font-vibe text-2xl font-bold lg:text-[28px] leading-tight tracking-[-0.02em]">{title}</h1>
          {sub && <p className="mt-1.5 text-[15px] leading-snug text-[#C9D6F5]">{sub}</p>}
        </div>
      </header>
      <main id="content" className={`${wrap} flex flex-1 flex-col gap-6 py-6 lg:py-8 ${narrow ? 'lg:[&>*]:max-w-2xl' : ''}`}>{children}{wide && bar && <div className="sticky bottom-0 -mb-3 flex gap-2.5 border-t border-[#D5DEEE] bg-[#F3F6FB] py-3">{bar}</div>}</main>
      {!wide && bar && (
        <div className="sticky bottom-0 z-10 border-t border-[#D5DEEE] bg-white pb-[env(safe-area-inset-bottom)]">
          <div className={`${wrap} flex gap-2.5 py-3 [&>*]:flex-1 [&>*]:px-3`}>{bar}</div>
        </div>
      )}
      {!wide && !back && (
        <nav aria-label="Main" className="sticky bottom-0 z-10 border-t border-[#D5DEEE] bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-2xl">
            {tabs.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-h-[58px] flex-1 flex-col items-center justify-center gap-1 text-[13px] font-semibold ${teamFocus} ${isActive ? 'text-[#013399]' : 'text-[#42557E] hover:text-[#013399]'}`}>
                <Icon className="h-[22px] w-[22px]" aria-hidden /> {label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
      <ConfirmHost />
    </div>
  );
}

export const Spinner = () => <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-[#013399]" aria-label="Loading" /></div>;
export const Problem = ({ children }: { children: React.ReactNode }) => <p role="alert" className="font-semibold text-[#A3123A]">{typeof children === 'string' ? plainError(children) : children}</p>;
export const Note = ({ children }: { children: React.ReactNode }) => <div className="rounded-xl bg-[#FFF1D2] px-3.5 py-3 text-[15px] leading-relaxed">{children}</div>;
export const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section><h2 className={ui.heading}>{title}</h2>{children}</section>
);
/** Loading, failed with "Try again", or the content (kept when only a refresh failed). */
export function Loaded({ q, children }: { q: { data?: unknown; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }; children: React.ReactNode }) {
  if (q.isPending) return <Spinner />;
  if (q.isError && q.data === undefined) return <div className="flex flex-col items-start gap-3"><Problem>{(q.error as Error).message}</Problem><button type="button" className={ui.secondary} onClick={() => q.refetch()}>Try again</button></div>;
  return <>{children}</>;
}

/** The work's picture, or a tile in the project's colour with its name. */
export function Tile({ task, src, className, large }: { task: MediaTask; src?: string; className: string; large?: boolean }) {
  return src
    ? <img src={src} alt="" className={`shrink-0 rounded-[10px] bg-[#DDE5F4] object-cover ${className}`} />
    : (
      <span aria-hidden="true" style={{ background: PROJECTS[task.project].colour }} className={`flex shrink-0 flex-col justify-end overflow-hidden rounded-[10px] font-vibe font-bold leading-[1.15] tracking-[-0.02em] text-white ${large ? 'p-4 text-lg' : 'p-1.5 text-[9px]'} ${className}`}>
        <span className="line-clamp-4 break-words">{task.title}</span>
      </span>
    );
}

export function TaskRow({ task, src }: { task: MediaTask; src?: string }) {
  const { level } = useMedia();
  const manager = manages(level);
  const act = task.status === 'changes' || (manager && task.status === 'submitted');
  return (
    <li className="border-b border-[#D5DEEE]">
      <Link to={`/tasks/${task.id}`} className={`flex items-center gap-3.5 rounded py-3.5 ${teamFocus}`}>
        <Tile task={task} src={src} className="h-[70px] w-14" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="break-words font-semibold">{task.title}</span>
          <span className="text-sm text-[#42557E]">{manager && `${task.person?.name ?? 'Someone'} · `}{dueText(task.deadline)}</span>
          <span className={`text-sm font-semibold ${isLate(task) ? 'text-[#A3123A]' : act ? 'text-[#8A5A00]' : task.status === 'todo' ? 'text-[#013399]' : 'text-[#42557E]'}`}>
            {isLate(task) ? `Overdue · ${statusText(task.status, manager)}` : statusText(task.status, manager)}
          </span>
        </span>
        <span aria-hidden="true" className="text-[22px] text-[#42557E]">›</span>
      </Link>
    </li>
  );
}

export const firstFile = (t: MediaTask) => latest(t)?.files[0]?.id;
