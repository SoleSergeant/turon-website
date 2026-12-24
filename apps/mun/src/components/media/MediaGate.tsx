import React, { createContext, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import TwoStepGate from '@/components/admin/TwoStepGate';
import { TEAM_THEME } from '@/components/program/theme';
import { TeamBrand } from '@/components/team/TeamShell';
import { fetchMe, fetchTasks, fetchThumbs, type Me } from '@/lib/media';
import { disableMediaPush } from '@/lib/mediaPush';
import { confirmLeave } from '@/hooks/useUnsavedChanges';
import { MediaHead, Problem, Spinner, ui } from './MediaUi';

const Context = createContext<Me | null>(null);
/** The signed-in person's level and place on the list (inside MediaGate). */
export const useMedia = () => useContext(Context)!;

/** Always up to date: re-read when a page opens, on coming back to it, and every minute. The app's default is never. */
export const live = { refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 60_000 } as const;
export const useTasks = () => useQuery({ queryKey: ['media', 'tasks'], queryFn: () => fetchTasks(), ...live });
export const useThumbs = (ids: (string | undefined)[]) => {
  const wanted = ids.filter((x): x is string => !!x).sort();
  return useQuery({ queryKey: ['media', 'thumbs', wanted], queryFn: () => fetchThumbs(wanted), enabled: wanted.length > 0, staleTime: 40 * 60_000, placeholderData: old => old }).data ?? {};
};

export function useMediaSignOut() {
  const { logout } = useAuth();
  // This phone stops getting notifications; that needs the session, so it comes first.
  return async () => { if (await confirmLeave()) { await disableMediaPush(); await logout(); } };
}

const Plain = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="min-h-[100dvh] bg-[#F3F6FB] font-sans text-[#0D1E4A]">
    <MediaHead title={title} />
    <header className="bg-[#013399] pt-[env(safe-area-inset-top)]"><div className="mx-auto flex h-16 max-w-xl items-center px-5"><TeamBrand dark /></div></header>
    <main className="mx-auto max-w-xl px-5 py-8">{children}</main>
  </div>
);

function Inside({ user, children }: { user: { id: string; email?: string }; children: React.ReactNode }) {
  const signOut = useMediaSignOut();
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['media', 'me', user.id], queryFn: fetchMe, ...live });

  // A tapped notification while the app is open (public/tasks-sw.js).
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const onMessage = async (e: MessageEvent) => {
      if (e.data?.type === 'open' && typeof e.data.path === 'string' && /^\/tasks(\/|$)/.test(e.data.path) && await confirmLeave()) navigate(e.data.path);
    };
    sw.addEventListener('message', onMessage);
    return () => sw.removeEventListener('message', onMessage);
  }, [navigate]);

  if (me.isPending) return <Plain title="Media tasks"><Spinner /></Plain>;
  // Only when nothing was ever read: a failed refresh must not take the page away during an upload.
  if (me.data === undefined) return <Plain title="Media tasks"><Problem>{me.error?.message}</Problem><button type="button" className={`${ui.secondary} mt-4`} onClick={() => me.refetch()}>Try again</button></Plain>;
  if (!me.data) {
    return (
      <Plain title="Media tasks">
        <h1 className="font-vibe text-2xl font-bold tracking-[-0.02em] text-[#013399]">You aren’t on the media team list</h1>
        <p className="mt-3 leading-relaxed">You’re signed in as <strong className="break-all">{user.email}</strong>. Ask the Head of Media to add this email, or sign in with the one they added.</p>
        <button type="button" className={`${ui.secondary} mt-5`} onClick={signOut}>Sign out</button>
      </Plain>
    );
  }
  return <Context.Provider value={me.data}>{children}</Context.Provider>;
}

/** team.turon.one/tasks: signed in and on the media team list, or an owner. */
export default function MediaGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  // After signing in with Google the phone still holds the team site's page, and would put that on
  // the Home Screen. Loading this address once gets the right one (scripts/host-meta.mjs, tasks-app).
  useEffect(() => {
    if (!user || !window.location.hostname.startsWith('team.') || document.querySelector('link[rel="manifest"][href="/tasks.webmanifest"]')) return;
    try { if (sessionStorage.getItem('media-page')) return; sessionStorage.setItem('media-page', '1'); } catch { return; }
    window.location.reload();
  }, [user]);
  if (loading) return <Plain title="Media tasks"><Spinner /></Plain>;
  if (!user) {
    return (
      <Plain title="Media tasks">
        <h1 className="mb-2 font-vibe text-3xl font-bold tracking-[-0.03em] text-[#013399]">Media tasks</h1>
        <p className="mb-6 text-[#42557E]">For the Turon media team.</p>
        <ProgramSignIn t={TEAM_THEME} returnTo={`${window.location.pathname}`.replace(/^\/team(?=\/)/, '')} title="Sign in" intro="Use the email the Head of Media added for you." />
      </Plain>
    );
  }
  return <TwoStepGate><Inside key={user.id} user={user}>{children}</Inside></TwoStepGate>;
}
