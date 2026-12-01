import React, { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useContent } from '@/content/store';
import DelegateBadge from '@/components/dashboard/DelegateBadge';
import { PageHeader, Panel, Loading } from '@/components/desk/Desk';
import { AWARD_DEFS } from './Awards';

interface OverviewContext {
  committees: any[];
  positionPapers: any[];
  loading: boolean;
  assignedDelegates: any[];
  noCommittee: boolean;
}

const isChairSubdomain = window.location.hostname.startsWith('chair.');
const at = (sub: string) => (isChairSubdomain ? `/${sub}` : `/chair-dashboard/${sub}`);

export default function ChairOverview() {
  const general = useContent('general');
  const { committees = [], positionPapers = [], loading, assignedDelegates = [], noCommittee } = useOutletContext<OverviewContext>() || ({} as OverviewContext);
  const committee = committees[0];
  const [me, setMe] = useState<{ id: string; full_name: string | null; checked_in_at: string | null } | null>(null);
  const [awardsPicked, setAwardsPicked] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) return;
      const { data } = await supabase
        .from('admin_users')
        .select('id, full_name, checked_in_at')
        .eq('email', user.email.toLowerCase())
        .maybeSingle();
      if (data) setMe(data as any);
    })();
  }, []);

  useEffect(() => {
    if (!committee?.id) return;
    supabase.from('committee_awards')
      .select('award_type', { count: 'exact', head: true })
      .eq('committee_id', committee.id)
      .then(({ count, error }: any) => setAwardsPicked(error ? null : count ?? 0));
  }, [committee?.id]);

  if (loading) return <Loading />;

  const seated = assignedDelegates.length;
  const arrived = assignedDelegates.filter(d => d.checked_in_at).length;
  const submitted = positionPapers.filter(p => p.status && p.status !== 'draft').length;
  const toReview = positionPapers.filter(p => p.status === 'submitted').length;

  const rows = [
    { text: toReview ? `${toReview} position paper${toReview === 1 ? '' : 's'} waiting for your review` : submitted ? `All ${submitted} position papers reviewed` : 'No position papers submitted yet', to: 'papers', urgent: toReview > 0 },
    { text: seated ? `${seated} delegate${seated === 1 ? '' : 's'} seated, ${arrived} checked in` : 'No delegates seated yet', to: 'delegates', urgent: false },
    { text: awardsPicked === null ? 'Awards' : `${awardsPicked} of ${AWARD_DEFS.length} awards picked`, to: 'awards', urgent: false },
  ];

  return (
    <>
      <PageHeader title={committee?.name || 'Your committee'} lede={committee?.description || (noCommittee ? undefined : 'Everything for running your committee is in the tabs above.')} />
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-10">
          {!noCommittee && committee && (
            <>
              <div>
                <Link to={at('command')} className="desk-btn-primary">Open the live session</Link>
                <p className="mt-2 text-sm text-desk-muted">Roll call, the speakers list, motions and the projector view.</p>
              </div>
              <Panel title="Your committee now" id="now-title">
                <ul className="desk-rows">
                  {rows.map(r => (
                    <li key={r.to}>
                      <Link to={at(r.to)} className="flex items-center justify-between gap-4 py-3 hover:text-desk-navy">
                        <span className={r.urgent ? 'font-semibold' : ''}>
                          {r.urgent && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-desk-gold align-middle" aria-hidden />}
                          {r.text}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-desk-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            </>
          )}
        </div>
        {me && (
          <DelegateBadge kind="chair" role="Chair" season={general.season_label || ''} name={me.full_name || 'Chair'} committee={committee?.name}
            checkIn={committee ? me.id : null} checkedInAt={me.checked_in_at} />
        )}
      </div>
    </>
  );
}
