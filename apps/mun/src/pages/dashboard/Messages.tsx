import { PageHeader, Empty, Loading } from '@/components/desk/Desk';
import React, { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { supabase } from '@/integrations/supabase/client';
import { useContent } from '@/content/store';
import LoadFailed from '@/components/LoadFailed';

export default function Messages() {
  const general = useContent('general');
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (!user?.id) { setLoading(false); return; }

      // Get delegate's assigned committee
      const { data: app, error } = await inSeason(supabase
        .from('applications')
        .select('assigned_committee_id')
        .eq('user_id', user.id), await getCurrentSeason())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) { setFailed(true); setLoading(false); return; }

      if (app?.assigned_committee_id) {
        const { data, error: listError } = await supabase.from('committee_announcements')
          .select('*')
          .eq('committee_id', app.assigned_committee_id)
          .order('created_at', { ascending: false });
        if (listError) setFailed(true);
        setAnnouncements(data || []);
      }

      setLoading(false);
    };

    load();
  }, [user]);

  if (loading) return <Loading />;
  if (failed) return <LoadFailed what="your messages" />;

  return (
    <>
      <PageHeader title="Messages" lede="Announcements from your committee chair." />
      <div className="max-w-3xl space-y-5">
        {announcements.length === 0 ? (
          <Empty title="No messages yet">Your chair's announcements appear here. Most arrive in the weeks before the conference.</Empty>
        ) : (
          <ul className="desk-rows border-t border-desk-line-strong">
            {announcements.map(ann => (
              <li key={ann.id} className="py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="font-semibold">{ann.title}</h2>
                  <time className="text-sm text-desk-muted" dateTime={ann.created_at}>
                    {new Date(ann.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </time>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-desk-ink2">{ann.content}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-desk-muted">
          Questions about payment or your application? Write to us on Telegram:{' '}
          <a href={general.telegram_url} target="_blank" rel="noreferrer" className="font-semibold text-desk-navy hover:underline">@TuronMUN</a>.
        </p>
      </div>
    </>
  );
}
