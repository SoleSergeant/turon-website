import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useContent } from '@/content/store';
import { PageHeader, Panel, Empty, Loading } from '@/components/desk/Desk';
import DelegateBadge from '@/components/dashboard/DelegateBadge';
import DelegateStatusCard from '@/components/dashboard/DelegateStatusCard';
import { delegateStatus } from '@/lib/delegateStatus';
import LoadFailed from '@/components/LoadFailed';
import { dayText } from '@/lib/tashkentTime';
import ApplyButton from '@/components/ApplyButton';
import { useFormSettings } from '@/hooks/useFormSettings';


function Overview() {
  const general = useContent('general');
  const { user } = useAuth();
  const form = useFormSettings('delegate');
  const closed = !form.loading && !form.failed && form.isEffectivelyClosed;
  const [application, setApplication] = useState<Tables<'applications'> | null>(null);
  const [committee, setCommittee] = useState<any | null>(null);
  const [assignment, setAssignment] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user?.id) { setLoading(false); return; }
    (async () => {
      try {
        setFailed(false);
        const { data: app, error } = await inSeason((supabase as any)
          .from('applications')
          .select('*')
          .eq('user_id', user.id), await getCurrentSeason())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;

        if (app) {
          setApplication(app);
          const [comm, assign] = await Promise.all([
            app.assigned_committee_id
              ? supabase.from('committees').select('*').eq('id', app.assigned_committee_id).maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            supabase.from('country_assignments').select('*').eq('application_id', app.id).maybeSingle(),
          ]);
          if (comm.error || assign.error) throw comm.error || assign.error;
          setCommittee(comm.data);
          setAssignment(assign.data);
        }

        const today = new Date().toISOString().slice(0, 10);
        const [upcoming, res] = await Promise.all([
          supabase.from('schedule_events').select('*')
            .gte('event_date', today)
            .order('event_date', { ascending: true })
            .order('start_time', { ascending: true })
            .limit(4),
          (supabase as any).from('resources').select('*'),
        ]);
        setEvents(upcoming.data || []);
        setResources(res.data || []);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id, reload]);

  if (loading) return <Loading />;
  if (failed) return <LoadFailed what="your dashboard" onRetry={() => { setLoading(true); setReload(n => n + 1); }} />;

  const firstName = (application?.full_name || (user?.user_metadata as any)?.full_name || '').split(' ')[0];
  // The date set in Website text, or else the first day of the published schedule.
  const day: string | undefined = general.conference_date || events[0]?.event_date;
  const conferenceDate = day ? new Date(day) : null;
  const daysLeft = conferenceDate ? Math.ceil((conferenceDate.getTime() - Date.now()) / 86_400_000) : null;
  const when = conferenceDate && daysLeft !== null && daysLeft >= 0 ? (
    <>The conference is on {dayText(conferenceDate.toISOString())}
      {daysLeft > 1 ? `, in ${daysLeft} days.` : daysLeft === 1 ? ', tomorrow.' : ', today.'}</>
  ) : <>The conference date will be announced soon.</>;

  if (!application) {
    return (
      <>
        <PageHeader title={`Hello${firstName ? `, ${firstName}` : ''}`} lede={when} />
        <Empty title="You haven't applied yet" action={<ApplyButton variant="accent" label={`Apply to ${general.season_label || 'the next season'}`} />}>
          {closed ? 'Applications aren\'t open at the moment. When they open, you\'ll follow every step from this page.' : 'The delegate application takes about ten minutes. You\'ll follow every step from this page.'}
        </Empty>
      </>
    );
  }

  const country = assignment?.country_name || assignment?.country || null;
  const status = delegateStatus(application as any, { committee: committee?.name, country });
  const app = application as any;
  const seated = app.status === 'approved' && !!app.assigned_committee_id;
  const docs = [
    { label: 'Delegate handbook', file: resources.find(r => r.category === 'handbook')?.file_url },
    { label: 'Rules of procedure', file: resources.find(r => r.category === 'rop')?.file_url },
    { label: 'Position paper template', file: resources.find(r => r.category === 'position_paper')?.file_url },
  ].filter(d => d.file);

  return (
    <>
      <PageHeader title={`Hello${firstName ? `, ${firstName}` : ''}`} lede={when} />

      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          <DelegateStatusCard status={status} telegramUrl={general.telegram_url}>
            <p className="mt-6 text-sm">
              <Link to="/dashboard/application" className="font-medium text-desk-navy underline decoration-desk-line-strong underline-offset-4 hover:decoration-desk-navy">See your application</Link>
              {committee && <> or <Link to="/dashboard/committee" className="font-medium text-desk-navy underline decoration-desk-line-strong underline-offset-4 hover:decoration-desk-navy">your committee</Link></>}
            </p>
          </DelegateStatusCard>
        </div>

        <div className="lg:row-span-2">
          <DelegateBadge season={general.season_label || ''} name={app.full_name || firstName || 'Delegate'}
            country={country} committee={committee?.name} checkIn={seated ? app.id : null} checkedInAt={app.checked_in_at} />
        </div>

        <div className="grid gap-10 md:grid-cols-2">
          <Panel title="Coming up" id="agenda-title" action={<Link to="/schedule" className="text-sm font-medium text-desk-navy hover:underline">Full schedule</Link>}>
            {events.length === 0 ? (
              <p className="pt-1 text-desk-muted">The schedule hasn't been published yet.</p>
            ) : (
              <ul className="desk-rows">
                {events.map(e => (
                  <li key={e.id} className="flex items-baseline gap-4 py-2.5">
                    <span className="w-24 shrink-0 text-sm tabular-nums text-desk-muted">
                      {new Date(`${e.event_date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                      {e.start_time ? `, ${String(e.start_time).slice(0, 5)}` : ''}
                    </span>
                    <span>{e.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Documents" id="docs-title">
            {docs.length === 0 ? (
              <p className="pt-1 text-desk-muted">The handbook and rules of procedure appear here when they're published.</p>
            ) : (
              <ul className="desk-rows">
                {docs.map(d => (
                  <li key={d.label}>
                    <a href={d.file} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-3 py-2.5 hover:text-desk-navy">
                      {d.label} <span className="text-sm text-desk-muted">Open</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

export default React.memo(Overview);
