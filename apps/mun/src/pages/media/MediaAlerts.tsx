import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { live, useMediaSignOut } from '@/components/media/MediaGate';
import { Loaded, MediaPage, Section, ui } from '@/components/media/MediaUi';
import NotificationSetup from '@/components/media/NotificationSetup';
import { teamFocus } from '@/components/team/TeamShell';
import { fetchNotices, readNotices } from '@/lib/media';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });

/** Recent notifications, turning them on, and signing out. */
export default function MediaAlerts() {
  const { user } = useAuth();
  const signOut = useMediaSignOut();
  const q = useQuery({ queryKey: ['media', 'notices'], queryFn: fetchNotices, ...live });
  const unread = !!q.data?.some(n => !n.read_at);
  useEffect(() => { if (unread) readNotices().catch(() => {}); }, [unread]);
  return (
    <MediaPage narrow title="Alerts">
      <NotificationSetup />
      <Section title="Recent">
        <div className="pt-1"><Loaded q={q}>
          {q.data?.length === 0 ? <p className={`pt-3 ${ui.muted}`}>Nothing yet.</p> : (
            <ul>{q.data?.map(n => (
              <li key={n.id} className="border-b border-[#D5DEEE]">
                <Link to={n.task_id ? `/tasks/${n.task_id}` : '/tasks/drive'} className={`block rounded py-3 ${teamFocus}`}>
                  <span className="flex justify-between gap-3"><strong>{n.title}{!n.read_at && <span className="ml-2 text-sm font-semibold text-[#8A5A00]">New</span>}</strong><span className="shrink-0 text-sm text-[#42557E]">{when(n.created_at)}</span></span>
                  <span className="break-words">{n.body}</span>
                </Link>
              </li>
            ))}</ul>
          )}
        </Loaded></div>
      </Section>
      <p className={`mt-auto text-sm ${ui.muted}`}>Signed in as <span className="break-all">{user?.email}</span>. <button type="button" onClick={signOut} className={`${ui.text} text-sm`}>Sign out</button></p>
    </MediaPage>
  );
}
