import React, { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { supabase } from '@/integrations/supabase/client';
import { useMunCommand } from '@/hooks/useMunCommand';
import { useFlagOverrides } from '@/hooks/useFlagOverrides';
import { formatDuration, timerShare, timerTone } from '@/lib/munTimer';
import { Clock, Placard, PageHeader, Panel, Empty, Loading, ConnectionNote, Flag } from '@/components/desk/Desk';
import { SESSION_MODE_LABELS, MOTION_TYPE_LABELS } from '@/types/munCommand';
import type { Motion } from '@/types/munCommand';
import LoadFailed from '@/components/LoadFailed';

interface Seat { applicationId: string; committeeId: string; committeeName: string; country: string | null }

/** The delegate's seat this season: their accepted application with a committee. */
function useSeat() {
  const { user } = useAuth();
  const [seat, setSeat] = useState<Seat | null | undefined | 'failed'>(undefined);
  useEffect(() => {
    if (!user) return;
    (async () => {
      // Applications can be linked by account or by email (accounts made after applying).
      const filter = user.email ? `user_id.eq.${user.id},email.eq."${user.email}"` : `user_id.eq.${user.id}`;
      const { data: app, error } = await inSeason(supabase.from('applications')
        .select('id, assigned_committee_id, status')
        .or(filter), await getCurrentSeason())
        .not('assigned_committee_id', 'is', null)
        .eq('status', 'approved')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) { setSeat('failed'); return; }
      if (!app?.assigned_committee_id) { setSeat(null); return; }
      const [c, a] = await Promise.all([
        supabase.from('committees').select('name').eq('id', app.assigned_committee_id).maybeSingle(),
        supabase.from('country_assignments').select('country, country_name').eq('application_id', app.id).maybeSingle(),
      ]);
      setSeat({
        applicationId: app.id,
        committeeId: app.assigned_committee_id,
        committeeName: (c.data as any)?.name || 'Your committee',
        country: (a.data as any)?.country_name || (a.data as any)?.country || null,
      });
    })().catch(() => setSeat('failed'));
  }, [user]);
  return seat;
}

export default function LiveSession() {
  const seat = useSeat();
  if (seat === undefined) return <Loading />;
  if (seat === 'failed') return <LoadFailed what="your committee seat" />;
  if (!seat) {
    return (
      <>
        <PageHeader title="Live session" />
        <Empty title="You don't have a committee seat yet">
          Once the Secretariat seats you in a committee, its session appears here while it runs.
        </Empty>
      </>
    );
  }
  return <LiveSessionContent seat={seat} />;
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function LiveSessionContent({ seat }: { seat: Seat }) {
  useFlagOverrides();
  const { liveSession: s, loading, connection, currentSpeaker, waitingSpeakers, activeMotion, resolvedMotions } =
    useMunCommand({ committeeId: seat.committeeId, isChair: false });

  if (loading) return <Loading label="Joining the session…" />;

  const header = <PageHeader title="Live session" lede={seat.country ? `${seat.committeeName}. You represent ${seat.country}.` : seat.committeeName} />;

  if (!s) {
    return (
      <>
        {header}
        <div className="space-y-4">
          <ConnectionNote connection={connection} />
          <Empty title="The session hasn't started">
            When the chair opens the session, the speaker, the clock and motions show here. You don't need to reload.
          </Empty>
        </div>
      </>
    );
  }

  const mine = (applicationId?: string | null) => !!applicationId && applicationId === seat.applicationId;
  const myPlace = waitingSpeakers.findIndex(w => mine(w.application_id));
  const iAmSpeaking = mine(currentSpeaker?.application_id);
  const tone = timerTone(s.timer_remaining, s.timer_duration, s.timer_running);
  const speakerModes = s.current_mode === 'gsl' || s.current_mode === 'moderated_caucus';
  const timed = speakerModes || s.current_mode === 'unmoderated_caucus';

  return (
    <>
      {header}
      <div className="space-y-5">
        <ConnectionNote connection={connection} />

        {(iAmSpeaking || myPlace >= 0) && (
          <p className="rounded-lg border border-desk-gold bg-desk-gold-wash px-4 py-3 text-[0.9375rem] font-medium text-desk-ink" role="status">
            {iAmSpeaking ? 'You have the floor.' : myPlace === 0 ? 'You speak next.' : `You are ${ordinal(myPlace + 1)} on the speakers list.`}
          </p>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-12">
          {/* The floor */}
          <section className="on-deep overflow-hidden rounded-xl bg-desk-deep text-white lg:col-span-7" aria-label="The floor" aria-live="polite">
            <div className="px-5 pt-5 text-sm text-white/80 sm:px-6">
              <span className="font-semibold">{SESSION_MODE_LABELS[s.current_mode]}</span>
              {s.current_topic && <span className="text-white/75">: {s.current_topic}</span>}
            </div>
            <div className="px-5 pb-6 pt-4 sm:px-6">
              {s.current_mode === 'roll_call' && (
                <>
                  <p className="font-desk text-xl font-semibold">Roll call</p>
                  <p className="mt-2 text-white/80">
                    Raise your placard when the chair calls {seat.country || 'your delegation'}, and say “present” or “present and voting”.
                  </p>
                </>
              )}
              {s.current_mode === 'suspension' && (
                <>
                  <p className="font-desk text-xl font-semibold">The meeting is suspended</p>
                  <p className="mt-2 text-white/80">The chair resumes it from here; this page follows.</p>
                </>
              )}
              {s.current_mode === 'voting' && (
                activeMotion ? (
                  <>
                    <p className="text-sm text-white/70">{MOTION_TYPE_LABELS[activeMotion.motion_type]}</p>
                    <p className="mt-1 font-desk text-[1.25rem] font-semibold leading-snug sm:text-[1.5rem]">{activeMotion.description}</p>
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/80">
                      {activeMotion.proposer_country && <span className="flex items-center gap-2">Raised by <Placard className="text-sm">{activeMotion.proposer_country}</Placard></span>}
                      {activeMotion.total_time ? <span>Total {formatDuration(activeMotion.total_time)}</span> : null}
                      {activeMotion.speaking_time && activeMotion.motion_type === 'moderated_caucus' ? <span>{formatDuration(activeMotion.speaking_time)} per speaker</span> : null}
                    </div>
                    <p className="mt-4 text-sm text-white/75">Vote with your placard when the chair asks.</p>
                  </>
                ) : (
                  <>
                    <p className="font-desk text-xl font-semibold">The floor is open to motions</p>
                    <p className="mt-2 text-white/80">Raise your placard if you want to propose one.</p>
                  </>
                )
              )}

              {speakerModes && (
                <div className="mb-5">
                  {currentSpeaker ? (
                    <>
                      <p className="mb-2 text-sm text-white/70">{iAmSpeaking ? 'You are speaking' : 'Speaking now'}</p>
                      <div className="flex items-center gap-3">
                        <Placard className="text-[1.25rem] sm:text-[1.625rem]">{currentSpeaker.delegate_country || currentSpeaker.delegate_name}</Placard>
                        <Flag country={currentSpeaker.delegate_country} size={80} className="h-7 w-10" />
                      </div>
                      {currentSpeaker.delegate_country && <p className="mt-2.5 text-white/80">{currentSpeaker.delegate_name}</p>}
                      {s.yield_type === 'questions' && <p className="mt-3 text-sm text-white/85">The speaker has yielded to points of information.</p>}
                    </>
                  ) : (
                    <p className="text-white/80">Nobody has the floor right now.</p>
                  )}
                </div>
              )}

              {timed && (
                <>
                  <div className="flex items-end justify-between gap-4">
                    <Clock seconds={s.timer_remaining}
                      className={`text-[3.75rem] sm:text-[4.5rem] ${tone === 'out' ? 'text-[#FF9B9B]' : tone === 'low' ? 'text-desk-gold' : 'text-white'}`} />
                    <p className="pb-2 text-right text-sm text-white/70">
                      {tone === 'out' ? 'Time is up' : s.timer_running ? 'Running' : s.timer_duration ? 'Paused' : ''}
                    </p>
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15" aria-hidden>
                    <div className={`h-full rounded-full transition-[width] duration-300 ease-linear ${tone === 'low' || tone === 'out' ? 'bg-desk-gold' : 'bg-white'}`}
                      style={{ width: `${timerShare(s.timer_remaining, s.timer_duration) * 100}%` }} />
                  </div>
                </>
              )}
            </div>
          </section>

          <div className="space-y-5 lg:col-span-5">
            {(speakerModes || waitingSpeakers.length > 0) && (
              <Panel title="Speakers list" id="queue-title" bodyClass="">
                {waitingSpeakers.length === 0 ? (
                  <p className="py-3 text-sm text-desk-muted">Nobody is waiting. Raise your placard when the chair asks for speakers.</p>
                ) : (
                  <ol className="desk-rows" aria-labelledby="queue-title">
                    {waitingSpeakers.slice(0, 8).map((w, i) => (
                      <li key={w.id} className={`-mx-2 flex items-center gap-3 rounded px-2 py-2.5 ${mine(w.application_id) ? "bg-desk-gold-wash" : ""}`}>
                        <span className="w-5 text-right text-sm tabular-nums text-desk-muted">{i + 1}</span>
                        <Flag country={w.delegate_country} />
                        <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-medium">{w.delegate_country || w.delegate_name}</span>
                        {mine(w.application_id) && <span className="desk-tag bg-desk-gold text-desk-deep">You</span>}
                      </li>
                    ))}
                    {waitingSpeakers.length > 8 && <li className="py-2.5 text-sm text-desk-muted">and {waitingSpeakers.length - 8} more</li>}
                  </ol>
                )}
              </Panel>
            )}

            <Panel title="Motions this session" id="motions-title" bodyClass="">
              {resolvedMotions.length === 0 ? (
                <p className="py-3 text-sm text-desk-muted">No motions decided yet.</p>
              ) : (
                <ul className="desk-rows" aria-labelledby="motions-title">
                  {resolvedMotions.map(m => <MotionLine key={m.id} m={m} />)}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}

function MotionLine({ m }: { m: Motion }) {
  const passed = m.status === 'passed';
  const counted = m.votes_for || m.votes_against || m.votes_abstain ? ` ${m.votes_for}–${m.votes_against}–${m.votes_abstain}` : '';
  return (
    <li className="flex items-start gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-medium leading-snug">{m.description}</span>
        <span className="block text-xs text-desk-muted">{MOTION_TYPE_LABELS[m.motion_type]}{m.proposer_country ? `, raised by ${m.proposer_country}` : ''}</span>
      </span>
      <span className={`desk-tag shrink-0 tabular-nums ${passed ? 'bg-desk-pass-wash text-desk-pass' : 'bg-desk-fail-wash text-desk-fail'}`}>
        {passed ? 'Passed' : 'Failed'}{counted}
      </span>
    </li>
  );
}

export { LiveSession };
