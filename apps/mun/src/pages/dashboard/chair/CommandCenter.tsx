import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Play, Pause, RotateCcw, SkipForward, X, ChevronUp, ChevronDown, Maximize2, Plus, Minus, Search, Check,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useMunCommand } from '@/hooks/useMunCommand';
import { useFlagOverrides } from '@/hooks/useFlagOverrides';
import { formatDuration, timerShare, timerTone } from '@/lib/munTimer';
import { Clock, Placard, Panel, Empty, Loading, ConnectionNote, Flag } from '@/components/desk/Desk';
import type { SessionMode, MotionType, CommitteeSession, SpeakerEntry, Motion } from '@/types/munCommand';
import { SESSION_MODE_LABELS, MOTION_TYPE_LABELS } from '@/types/munCommand';

type Delegate = { id: string; full_name: string; assigned_country?: string };

// A short tone when a speaker's time runs out (the chair's screen only).
function playBeep() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.6);
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 1.2);
  } catch { /* sound is optional */ }
}

const MODES: SessionMode[] = ['roll_call', 'gsl', 'moderated_caucus', 'unmoderated_caucus', 'voting', 'suspension'];
const MODE_SHORT: Record<SessionMode, string> = {
  roll_call: 'Roll call', gsl: 'Speakers list', moderated_caucus: 'Moderated', unmoderated_caucus: 'Unmoderated',
  voting: 'Motions', suspension: 'Suspend',
};
const PRESETS = [30, 45, 60, 90, 120, 180, 300, 600];
const presetLabel = (s: number) => (s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} min`);

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

export default function CommandCenter() {
  const ctx = useOutletContext<any>();
  const committee = ctx?.committees?.[0];
  const committeeId: string = committee?.id ?? '';
  const delegates: Delegate[] = ctx?.applications || [];
  useFlagOverrides();

  const cmd = useMunCommand({ committeeId, isChair: true });
  const { session, liveSession, loading, connection } = cmd;

  // Seats can change while the session runs (Admin → Committees): keep the country names live.
  const [seatOf, setSeatOf] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!committeeId) return;
    const load = () => supabase.from('country_assignments').select('application_id, country, country_name').eq('committee_id', committeeId)
      .then(({ data }: { data: any[] | null }) => {
        if (!data) return;
        const map: Record<string, string> = {};
        data.forEach(r => { if (r.application_id && (r.country_name || r.country)) map[r.application_id] = r.country_name || r.country; });
        setSeatOf(map);
      });
    load();
    const ch = supabase.channel(`country-assignments-${committeeId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'country_assignments', filter: `committee_id=eq.${committeeId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [committeeId]);
  const countryOf = (d: Delegate) => seatOf[d.id] || d.assigned_country || '';

  const [summary, setSummary] = useState<CommitteeSession | null>(null);
  const [projector, setProjector] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  // Beep when a running clock reaches zero.
  const prev = useRef<number | null>(null);
  useEffect(() => {
    const rem = session?.timer_remaining ?? null;
    if (prev.current !== null && prev.current > 0 && rem === 0) playBeep();
    prev.current = rem;
  }, [session?.timer_remaining]);

  // Keyboard: Space starts/pauses the clock, N calls the next speaker.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (!liveSession || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') {
      e.preventDefault();
      if (liveSession.timer_running) cmd.pauseTimer(); else if (liveSession.timer_remaining > 0) cmd.resumeTimer();
    } else if ((e.key === 'n' || e.key === 'N') && (liveSession.current_mode === 'gsl' || liveSession.current_mode === 'moderated_caucus')) {
      cmd.nextSpeaker();
    } else if (e.key === 'Escape' && projector) {
      setProjector(false);
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (!committeeId) {
    return <Empty title="No committee yet">The Secretariat assigns your committee. Once they do, reload this page to run its session.</Empty>;
  }
  if (loading) return <Loading label="Loading the session…" />;

  if (summary) {
    return <SessionSummary session={summary} cmd={cmd} delegateCount={delegates.length} committeeName={committee?.name}
      onStart={async () => { await cmd.createSession(); setSummary(null); }} onClose={() => setSummary(null)} />;
  }

  if (!liveSession) {
    return (
      <div className="mx-auto max-w-xl py-6 md:py-12">
        <h1 className="desk-title">{committee?.name || 'Your committee'}</h1>
        {committee?.topic && <p className="desk-lede">{committee.topic}</p>}
        <div className="desk-panel mt-6 p-5 sm:p-6">
          <h2 className="desk-h2">Start the session</h2>
          <p className="mt-1 text-sm text-desk-muted">
            Delegates see the speaker, the clock and motions on their dashboard as you run it. You'll begin with roll call.
          </p>
          <button onClick={() => cmd.createSession()} className="desk-btn-primary mt-5">Start session</button>
          {session?.status === 'ended' && (
            <p className="mt-4 text-sm text-desk-muted">
              Last session ended {new Date(session.updated_at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.{' '}
              <button className="font-semibold text-desk-navy underline-offset-2 hover:underline" onClick={() => setSummary(session)}>See its record</button>
            </p>
          )}
        </div>
      </div>
    );
  }

  const s = liveSession;
  const mode = s.current_mode;
  const present = cmd.attendance.filter(a => a.status === 'present');
  const quorum = Math.floor(delegates.length / 2) + 1;
  const end = async () => { const snap = s; if (await cmd.endSession()) { setConfirmEnd(false); setSummary({ ...snap, status: 'ended' }); } };

  return (
    <div className="space-y-5">
      {/* Header: committee, topic, session actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="desk-title">{committee?.name}</h1>
          <p className="desk-lede">
            {present.length ? `${present.length} of ${delegates.length} present. ` : ''}
            {present.length ? (present.length >= quorum ? 'Quorum reached.' : `Quorum needs ${quorum}.`) : 'Take roll call to record who is present.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="desk-btn-quiet" onClick={() => setProjector(true)}>
            <Maximize2 className="h-4 w-4" aria-hidden /> Projector view
          </button>
          {confirmEnd ? (
            <span className="flex items-center gap-2 rounded-lg border border-desk-fail/40 bg-desk-fail-wash py-1 pl-3 pr-1 text-sm">
              End for everyone?
              <button className="desk-btn h-8 min-h-0 bg-desk-fail px-3 text-white hover:bg-[#8A1622]" onClick={end}>End session</button>
              <button className="desk-icon-btn" aria-label="Keep the session running" onClick={() => setConfirmEnd(false)}><X className="h-4 w-4" /></button>
            </span>
          ) : (
            <button className="desk-btn-danger" onClick={() => setConfirmEnd(true)}>End session</button>
          )}
        </div>
      </div>

      <ConnectionNote connection={connection} />

      {/* Mode */}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="desk-seg" role="group" aria-label="Session mode">
          {MODES.map(m => (
            <button key={m} aria-pressed={mode === m} onClick={() => cmd.setMode(m)} className="whitespace-nowrap">
              {MODE_SHORT[m]}
            </button>
          ))}
        </div>
      </div>

      {mode === 'roll_call' ? (
        <RollCall cmd={cmd} delegates={delegates} countryOf={countryOf} quorum={quorum} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            {mode === 'voting'
              ? <MotionFloor cmd={cmd} />
              : mode === 'suspension'
                ? <SuspendedFloor session={s} onResume={() => cmd.setMode('gsl')} />
                : <SpeakerFloor cmd={cmd} />}
          </div>
          <div className="lg:col-span-5">
            {mode === 'voting' || mode === 'suspension'
              ? <MotionsPanel cmd={cmd} countries={[...new Set(delegates.map(countryOf).filter(Boolean))].sort()} />
              : mode === 'unmoderated_caucus'
                ? <MotionsPanel cmd={cmd} countries={[...new Set(delegates.map(countryOf).filter(Boolean))].sort()} />
                : <SpeakersPanel cmd={cmd} delegates={delegates} countryOf={countryOf} />}
          </div>
        </div>
      )}

      <p className="hidden text-xs text-desk-muted md:block">
        Keys: <kbd className="rounded border border-desk-line-strong bg-white px-1">Space</kbd> starts or pauses the clock,{' '}
        <kbd className="rounded border border-desk-line-strong bg-white px-1">N</kbd> calls the next speaker.
      </p>

      {projector && <ProjectorView cmd={cmd} committeeName={committee?.name} onClose={() => setProjector(false)} />}
    </div>
  );
}

type Cmd = ReturnType<typeof useMunCommand>;

// ─── The floor: speaker, clock, yields ─────────────────────────────────────────

function ClockBar({ remaining, duration, tone, onDeep = true }: { remaining: number; duration: number; tone: string; onDeep?: boolean }) {
  const share = timerShare(remaining, duration);
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full ${onDeep ? 'bg-white/15' : 'bg-desk-line'}`} aria-hidden>
      <div className={`h-full rounded-full transition-[width] duration-300 ease-linear ${tone === 'low' || tone === 'out' ? 'bg-desk-gold' : onDeep ? 'bg-white' : 'bg-desk-navy'}`}
        style={{ width: `${share * 100}%` }} />
    </div>
  );
}

function TimerControls({ cmd, compact = false }: { cmd: Cmd; compact?: boolean }) {
  const s = cmd.liveSession!;
  const [custom, setCustom] = useState('');
  const canStart = s.timer_remaining > 0;
  const setCustomTime = () => {
    const m = custom.trim().match(/^(\d{1,2})(?::(\d{1,2}))?$/);
    if (!m) return;
    const secs = m[2] !== undefined ? Number(m[1]) * 60 + Number(m[2]) : Number(m[1]) * (Number(m[1]) <= 15 ? 60 : 1);
    if (secs > 0) { cmd.setTimer(secs); setCustom(''); }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {s.timer_running ? (
          <button className="desk-btn-gold min-w-[7.5rem]" onClick={cmd.pauseTimer}><Pause className="h-4 w-4" aria-hidden /> Pause</button>
        ) : (
          <button className="desk-btn-gold min-w-[7.5rem]" onClick={cmd.resumeTimer} disabled={!canStart}>
            <Play className="h-4 w-4" aria-hidden /> {s.timer_remaining < s.timer_duration && s.timer_remaining > 0 ? 'Resume' : 'Start'}
          </button>
        )}
        <button className="desk-btn border border-white/25 text-white hover:bg-white/10" onClick={cmd.resetTimer} disabled={!s.timer_duration}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Reset
        </button>
        <span className="ml-auto inline-flex rounded-lg border border-white/25">
          <button className="inline-flex h-10 items-center gap-1 px-3 text-sm font-semibold text-white hover:bg-white/10" onClick={() => cmd.adjustTimer(-10)} aria-label="Take 10 seconds off">
            <Minus className="h-3.5 w-3.5" aria-hidden />10 s
          </button>
          <button className="inline-flex h-10 items-center gap-1 border-l border-white/25 px-3 text-sm font-semibold text-white hover:bg-white/10" onClick={() => cmd.adjustTimer(30)} aria-label="Add 30 seconds">
            <Plus className="h-3.5 w-3.5" aria-hidden />30 s
          </button>
        </span>
      </div>
      {!compact && (
        <div>
          <p className="mb-2 text-sm text-white/70">Set the clock</p>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map(p => (
              <button key={p} onClick={() => cmd.setTimer(p)}
                className={`h-9 rounded-md px-2.5 text-sm font-medium tabular-nums ${s.timer_duration === p ? 'bg-white text-desk-deep' : 'bg-white/[0.08] text-white hover:bg-white/15'}`}>
                {presetLabel(p)}
              </button>
            ))}
            <form className="flex" onSubmit={e => { e.preventDefault(); setCustomTime(); }}>
              <label className="sr-only" htmlFor="custom-time">Other time, minutes or m:ss</label>
              <input id="custom-time" value={custom} onChange={e => setCustom(e.target.value)} placeholder="m:ss" inputMode="numeric"
                className="h-9 w-16 rounded-l-md border border-white/25 bg-transparent px-2 text-sm text-white placeholder:text-white/45 focus:border-desk-gold focus:outline-none" />
              <button className="h-9 rounded-r-md border border-l-0 border-white/25 px-2.5 text-sm font-medium text-white hover:bg-white/10">Set</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SpeakerFloor({ cmd }: { cmd: Cmd }) {
  const s = cmd.liveSession!;
  const sp = cmd.currentSpeaker;
  const next = cmd.waitingSpeakers[0];
  const tone = timerTone(s.timer_remaining, s.timer_duration, s.timer_running);
  const unmod = s.current_mode === 'unmoderated_caucus';
  const [topic, setTopic] = useState(s.current_topic || '');
  useEffect(() => { setTopic(s.current_topic || ''); }, [s.current_topic]);

  return (
    <section className="on-deep overflow-hidden rounded-xl bg-desk-deep text-white" aria-label="The floor">
      <div className="border-b border-white/10 px-5 py-3 text-sm sm:px-6">
        <span className="font-semibold">{SESSION_MODE_LABELS[s.current_mode]}</span>
        {s.current_topic && !unmod && <span className="text-white/70">: {s.current_topic}</span>}
      </div>

      <div className="px-5 pb-6 pt-5 sm:px-6">
        {unmod ? (
          <div className="mb-5">
            <label htmlFor="unmod-topic" className="text-sm text-white/70">Purpose of the caucus</label>
            <input id="unmod-topic" value={topic} onChange={e => setTopic(e.target.value)}
              onBlur={() => { if (topic !== (s.current_topic || '')) cmd.updateSession({ current_topic: topic || null }); }}
              placeholder="e.g. Draft working papers on water access"
              className="mt-1.5 w-full rounded-lg border border-white/20 bg-white/[0.06] px-3 py-2.5 text-[0.9375rem] text-white placeholder:text-white/40 focus:border-desk-gold focus:outline-none" />
          </div>
        ) : sp ? (
          <div className="mb-5 flex items-start gap-4">
            <div className="min-w-0">
              <p className="mb-2 text-sm text-white/70">Speaking now</p>
              <Placard className="text-[1.375rem] sm:text-[1.75rem]">{sp.delegate_country || sp.delegate_name}</Placard>
              {sp.delegate_country && <p className="mt-2.5 text-[0.9375rem] text-white/80">{sp.delegate_name}</p>}
            </div>
            <Flag country={sp.delegate_country} size={80} className="ml-auto mt-7 hidden h-9 w-12 sm:block" />
          </div>
        ) : (
          <div className="mb-5">
            <p className="text-sm text-white/70">Nobody has the floor.</p>
            {next
              ? <p className="mt-1 text-[0.9375rem]">Next on the list: <strong className="font-semibold">{next.delegate_country || next.delegate_name}</strong></p>
              : <p className="mt-1 text-[0.9375rem]">Add speakers to the list to begin.</p>}
          </div>
        )}

        <div className="flex items-end justify-between gap-4">
          <Clock seconds={s.timer_remaining}
            className={`text-[4rem] sm:text-[5.25rem] ${tone === 'out' ? 'text-[#FF9B9B]' : tone === 'low' ? 'text-desk-gold' : 'text-white'}`} />
          <p className="pb-2 text-right text-sm text-white/70">
            {tone === 'out' ? 'Time is up' : s.timer_running ? 'Running' : s.timer_duration ? `of ${formatDuration(s.timer_duration)}` : 'No time set'}
          </p>
        </div>
        <div className="mt-3"><ClockBar remaining={s.timer_remaining} duration={s.timer_duration} tone={tone} /></div>

        <div className="mt-6"><TimerControls cmd={cmd} /></div>

        {!unmod && (
          <div className="mt-6 border-t border-white/10 pt-5">
            <div className="flex flex-wrap gap-2">
              <button className="desk-btn bg-white text-desk-deep hover:bg-desk-wash" onClick={() => cmd.nextSpeaker()} disabled={!next && !sp}>
                <SkipForward className="h-4 w-4" aria-hidden />
                {next ? `Next: ${next.delegate_country || next.delegate_name}` : 'End the speech'}
              </button>
            </div>
            {sp && (
              <div className="mt-4">
                <p className="mb-2 text-sm text-white/70">The delegate yields</p>
                <div className="flex flex-wrap gap-2">
                  <button className="desk-btn border border-white/25 text-white hover:bg-white/10" onClick={() => cmd.yieldTo('chair')}>To the chair</button>
                  <button aria-pressed={s.yield_type === 'questions'} onClick={() => cmd.yieldTo('questions')}
                    className={`desk-btn border ${s.yield_type === 'questions' ? 'border-desk-gold bg-desk-gold text-desk-deep' : 'border-white/25 text-white hover:bg-white/10'}`}>
                    {s.yield_type === 'questions' && <Check className="h-4 w-4" aria-hidden />} To questions
                  </button>
                  <button className="desk-btn border border-white/25 text-white hover:bg-white/10" onClick={() => cmd.yieldTo('delegate')} disabled={!next}
                    title={next ? `${next.delegate_country || next.delegate_name} gets the time left` : 'Nobody is waiting'}>
                    To the next delegate
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function SuspendedFloor({ session, onResume }: { session: CommitteeSession; onResume: () => void }) {
  return (
    <section className="rounded-xl bg-desk-deep px-5 py-8 text-white sm:px-6" aria-label="The floor">
      <p className="font-desk text-2xl font-semibold">The meeting is suspended</p>
      {session.current_topic && <p className="mt-2 text-white/75">{session.current_topic}</p>}
      <p className="mt-2 text-sm text-white/70">Delegates see that the session is suspended. Record motions on the right if needed.</p>
      <button className="desk-btn-gold mt-5" onClick={onResume}>Resume the speakers list</button>
    </section>
  );
}

// ─── Speakers list ─────────────────────────────────────────────────────────────

function SpeakersPanel({ cmd, delegates, countryOf }: { cmd: Cmd; delegates: Delegate[]; countryOf: (d: Delegate) => string }) {
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [time, setTime] = useState(60);
  const [showDone, setShowDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (adding) inputRef.current?.focus(); }, [adding]);

  const queued = new Set(cmd.speakers.filter(s => s.status !== 'done').map(s => s.application_id));
  const absent = new Set(cmd.attendance.filter(a => a.status === 'absent').map(a => a.application_id));
  const needle = q.trim().toLowerCase();
  const options = delegates
    .filter(d => !queued.has(d.id) && !absent.has(d.id))
    .filter(d => !needle || countryOf(d).toLowerCase().includes(needle) || d.full_name.toLowerCase().includes(needle))
    .sort((a, b) => (countryOf(a) || a.full_name).localeCompare(countryOf(b) || b.full_name));

  const add = async (d: Delegate) => { if (await cmd.addSpeaker(d.id, d.full_name, countryOf(d) || null, time)) setQ(''); };
  const addTyped = async () => {
    const name = q.trim();
    if (!name) return;
    if (options.length === 1) return add(options[0]);
    if (await cmd.addSpeaker(null, name, name, time)) setQ('');
  };

  return (
    <Panel title={`Speakers list${cmd.waitingSpeakers.length ? ` (${cmd.waitingSpeakers.length} waiting)` : ''}`} id="speakers-title" bodyClass=""
      action={<button className={adding ? 'desk-btn-ghost' : 'desk-btn-quiet'} onClick={() => setAdding(a => !a)} aria-expanded={adding}>{adding ? 'Done adding' : 'Add speakers'}</button>}>
      {adding && (
        <div className="border-b border-desk-line bg-desk-paper/70 p-4 sm:px-5">
          <form onSubmit={e => { e.preventDefault(); addTyped(); }} className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-desk-muted" aria-hidden />
            <label htmlFor="speaker-search" className="sr-only">Find a delegation</label>
            <input id="speaker-search" ref={inputRef} className="desk-input pl-9" value={q} onChange={e => setQ(e.target.value)} placeholder="Country or delegate name" autoComplete="off" />
          </form>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-desk-muted">Speaking time</span>
            <div className="desk-seg" role="group" aria-label="Speaking time">
              {[30, 60, 90, 120].map(t => (
                <button key={t} type="button" aria-pressed={time === t} onClick={() => setTime(t)} className="!min-h-[2rem] !px-2.5">{presetLabel(t)}</button>
              ))}
            </div>
          </div>
          <ul className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-desk-line bg-white desk-rows">
            {options.length === 0 ? (
              <li className="px-3 py-4 text-sm text-desk-muted">
                {needle ? <>No delegation matches. Press Enter to add “{q.trim()}” by hand.</> : delegates.length ? 'Everyone present is already on the list.' : 'No delegates are seated in this committee yet.'}
              </li>
            ) : options.map(d => (
              <li key={d.id}>
                <button onClick={() => add(d)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-desk-wash">
                  <Flag country={countryOf(d)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">{countryOf(d) || d.full_name}</span>
                    {countryOf(d) && <span className="block truncate text-xs text-desk-muted">{d.full_name}</span>}
                  </span>
                  <Plus className="h-4 w-4 text-desk-muted" aria-hidden /><span className="sr-only">Add</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cmd.waitingSpeakers.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-desk-muted sm:px-5">The list is empty. {adding ? 'Pick delegations above.' : 'Add the delegations that raise their placards.'}</p>
      ) : (
        <ol className="desk-rows" aria-labelledby="speakers-title">
          {cmd.waitingSpeakers.map((sp, i) => (
            <QueueRow key={sp.id} sp={sp} index={i} count={cmd.waitingSpeakers.length}
              onMove={to => cmd.moveSpeaker(sp.id, to)} onRemove={() => cmd.removeSpeaker(sp.id)} />
          ))}
        </ol>
      )}

      {cmd.doneSpeakers.length > 0 && (
        <div className="border-t border-desk-line px-4 py-3 sm:px-5">
          <button className="text-sm font-medium text-desk-navy hover:underline" aria-expanded={showDone} onClick={() => setShowDone(v => !v)}>
            {showDone ? 'Hide' : 'Show'} who has spoken ({cmd.doneSpeakers.length})
          </button>
          {showDone && (
            <ol className="mt-2 space-y-1 text-sm text-desk-ink2">
              {cmd.doneSpeakers.map(sp => <li key={sp.id}>{sp.delegate_country || sp.delegate_name}</li>)}
            </ol>
          )}
        </div>
      )}
    </Panel>
  );
}

function QueueRow({ sp, index, count, onMove, onRemove }: { sp: SpeakerEntry; index: number; count: number; onMove: (to: number) => void; onRemove: () => void }) {
  const name = sp.delegate_country || sp.delegate_name;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
      <span className="w-5 text-right text-sm tabular-nums text-desk-muted">{index + 1}</span>
      <Flag country={sp.delegate_country} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-medium">{name}</span>
        <span className="block truncate text-xs text-desk-muted">{sp.delegate_country ? `${sp.delegate_name}, ` : ''}{formatDuration(sp.speaking_time)}</span>
      </span>
      <span className="flex">
        <button className="desk-icon-btn" onClick={() => onMove(index - 1)} disabled={index === 0} aria-label={`Move ${name} up`}><ChevronUp className="h-4 w-4" /></button>
        <button className="desk-icon-btn" onClick={() => onMove(index + 1)} disabled={index === count - 1} aria-label={`Move ${name} down`}><ChevronDown className="h-4 w-4" /></button>
        <button className="desk-icon-btn hover:!bg-desk-fail-wash hover:!text-desk-fail" onClick={onRemove} aria-label={`Take ${name} off the list`}><X className="h-4 w-4" /></button>
      </span>
    </li>
  );
}

// ─── Roll call ─────────────────────────────────────────────────────────────────

function RollCall({ cmd, delegates, countryOf, quorum }: { cmd: Cmd; delegates: Delegate[]; countryOf: (d: Delegate) => string; quorum: number }) {
  const statusOf = (id: string): 'pv' | 'p' | 'a' | null => {
    const a = cmd.attendance.find(x => x.application_id === id);
    if (!a) return null;
    if (a.status !== 'present') return 'a';
    return a.is_voting ? 'pv' : 'p';
  };
  const set = (ids: string[], v: 'pv' | 'p' | 'a') =>
    cmd.markAttendance(ids, v === 'a' ? 'absent' : 'present', v === 'pv');
  const rows = [...delegates].sort((a, b) => (countryOf(a) || a.full_name).localeCompare(countryOf(b) || b.full_name));
  const counts = { pv: 0, p: 0, a: 0, none: 0 };
  rows.forEach(d => { const st = statusOf(d.id); counts[st ?? 'none'] += 1; });
  const present = counts.pv + counts.p;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <Panel className="lg:col-span-8" title="Roll call" id="roll-title" bodyClass=""
        action={
          <div className="flex gap-2">
            <button className="desk-btn-quiet" onClick={() => set(rows.filter(d => !statusOf(d.id)).map(d => d.id), 'pv')} disabled={!counts.none}>
              Mark the rest present and voting
            </button>
          </div>
        }>
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-desk-muted">No delegates are seated in this committee yet.</p>
        ) : (
          <ul className="desk-rows" aria-labelledby="roll-title">
            {rows.map(d => {
              const st = statusOf(d.id);
              const label = countryOf(d) || d.full_name;
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5">
                  <Flag country={countryOf(d)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">{label}</span>
                    {countryOf(d) && <span className="block truncate text-xs text-desk-muted">{d.full_name}</span>}
                  </span>
                  <div className="desk-seg" role="radiogroup" aria-label={`${label}: attendance`}>
                    {([['pv', 'Present and voting'], ['p', 'Present'], ['a', 'Absent']] as const).map(([v, text]) => (
                      <button key={v} role="radio" aria-checked={st === v} onClick={() => set([d.id], v)}
                        className={`!min-h-[2rem] !px-2.5 ${st === v && v === 'a' ? '!bg-desk-ink2' : ''}`}>
                        {text}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="space-y-5 lg:col-span-4">
        <Panel title="Count">
          <dl className="grid grid-cols-2 gap-y-3 text-sm">
            <dt className="text-desk-muted">Present and voting</dt><dd className="text-right font-semibold tabular-nums">{counts.pv}</dd>
            <dt className="text-desk-muted">Present</dt><dd className="text-right font-semibold tabular-nums">{counts.p}</dd>
            <dt className="text-desk-muted">Absent</dt><dd className="text-right font-semibold tabular-nums">{counts.a}</dd>
            <dt className="text-desk-muted">Not called yet</dt><dd className="text-right font-semibold tabular-nums">{counts.none}</dd>
          </dl>
          <p className={`mt-4 rounded-lg px-3 py-2 text-sm font-medium ${present >= quorum ? 'bg-desk-pass-wash text-desk-pass' : 'bg-desk-wash text-desk-ink2'}`}>
            {present >= quorum ? `Quorum reached: ${present} of ${delegates.length} present.` : `Quorum needs ${quorum} present (now ${present}).`}
          </p>
          <button className="desk-btn-primary mt-4 w-full" onClick={() => cmd.setMode('gsl')}>Open the speakers list</button>
        </Panel>
      </div>
    </div>
  );
}

// ─── Motions ───────────────────────────────────────────────────────────────────

function MotionFloor({ cmd }: { cmd: Cmd }) {
  const m = cmd.activeMotion;
  const [counting, setCounting] = useState(false);
  const [tally, setTally] = useState({ for: '', against: '', abstain: '' });
  useEffect(() => { setCounting(false); setTally({ for: '', against: '', abstain: '' }); }, [m?.id]);

  if (!m) {
    return (
      <section className="rounded-xl bg-desk-deep px-5 py-8 text-white sm:px-6" aria-label="The floor">
        <p className="font-desk text-xl font-semibold">No motion on the floor</p>
        <p className="mt-2 max-w-md text-sm text-white/75">Ask whether there are any motions, then record each one on the right. It comes here for the vote.</p>
      </section>
    );
  }
  const n = (v: string) => Math.max(0, parseInt(v, 10) || 0);
  const counts = counting ? { for: n(tally.for), against: n(tally.against), abstain: n(tally.abstain) } : undefined;
  return (
    <section className="rounded-xl bg-desk-deep text-white" aria-label="Motion on the floor">
      <div className="border-b border-white/10 px-5 py-3 text-sm sm:px-6"><span className="font-semibold">Motion on the floor</span></div>
      <div className="px-5 pb-6 pt-5 sm:px-6">
        <p className="text-sm text-white/70">{MOTION_TYPE_LABELS[m.motion_type]}</p>
        <p className="mt-1 font-desk text-[1.375rem] font-semibold leading-snug sm:text-2xl">{m.description}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/80">
          {m.proposer_country && <span className="flex items-center gap-2">Raised by <Placard className="text-sm">{m.proposer_country}</Placard></span>}
          {m.total_time ? <span>Total {formatDuration(m.total_time)}</span> : null}
          {m.speaking_time && m.motion_type === 'moderated_caucus' ? <span>{formatDuration(m.speaking_time)} per speaker</span> : null}
        </div>

        {counting && (
          <div className="mt-5 grid grid-cols-3 gap-2">
            {(['for', 'against', 'abstain'] as const).map(k => (
              <label key={k} className="text-sm text-white/75">
                {k === 'for' ? 'For' : k === 'against' ? 'Against' : 'Abstain'}
                <input inputMode="numeric" value={tally[k]} onChange={e => setTally(t => ({ ...t, [k]: e.target.value.replace(/\D/g, '') }))}
                  className="mt-1 w-full rounded-lg border border-white/25 bg-white/[0.06] px-3 py-2 text-lg font-semibold tabular-nums text-white focus:border-desk-gold focus:outline-none" />
              </label>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          <button className="desk-btn bg-[#2FA36B] text-white hover:bg-[#278C5B]" onClick={() => cmd.resolveMotion(m.id, true, counts)}><Check className="h-4 w-4" aria-hidden /> Passes</button>
          <button className="desk-btn bg-[#D64550] text-white hover:bg-[#BC3742]" onClick={() => cmd.resolveMotion(m.id, false, counts)}><X className="h-4 w-4" aria-hidden /> Fails</button>
          <button className="desk-btn border border-white/25 text-white hover:bg-white/10" onClick={() => setCounting(c => !c)} aria-expanded={counting}>
            {counting ? 'No count' : 'Record the count'}
          </button>
          <button className="desk-btn ml-auto text-white/75 hover:bg-white/10 hover:text-white" onClick={() => cmd.withdrawMotion(m.id)}>Mark withdrawn</button>
        </div>
        {m.motion_type === 'moderated_caucus' || m.motion_type === 'unmoderated_caucus'
          ? <p className="mt-3 text-xs text-white/60">If it passes, the session switches to the caucus with its time loaded.</p>
          : null}
      </div>
    </section>
  );
}

function MotionsPanel({ cmd, countries }: { cmd: Cmd; countries: string[] }) {
  const [type, setType] = useState<MotionType>('moderated_caucus');
  const [country, setCountry] = useState('');
  const [desc, setDesc] = useState('');
  const [total, setTotal] = useState('10');
  const [per, setPer] = useState('60');
  const caucus = type === 'moderated_caucus' || type === 'unmoderated_caucus';
  const ready = country.trim() && (type === 'unmoderated_caucus' || desc.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const description = desc.trim() || MOTION_TYPE_LABELS[type];
    const created = await cmd.proposeMotion(country.trim(), type, description,
      type === 'moderated_caucus' ? parseInt(per, 10) || 60 : undefined,
      caucus ? Math.round((parseFloat(total) || 10) * 60) : undefined);
    if (created) { setDesc(''); setCountry(''); }
  };

  const record = cmd.motions.filter(m => m.status !== 'voting' && m.status !== 'proposed' && m.status !== 'seconded');

  return (
    <div className="space-y-5">
      <Panel title="Record a motion" id="motion-form-title">
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="desk-label" htmlFor="motion-type">Motion</label>
            <select id="motion-type" className="desk-input mt-1" value={type} onChange={e => setType(e.target.value as MotionType)}>
              {(Object.keys(MOTION_TYPE_LABELS) as MotionType[]).map(k => <option key={k} value={k}>{MOTION_TYPE_LABELS[k]}</option>)}
            </select>
          </div>
          <div>
            <label className="desk-label" htmlFor="motion-country">Raised by</label>
            <input id="motion-country" className="desk-input mt-1" list="motion-countries" value={country} onChange={e => setCountry(e.target.value)} placeholder="Delegation" autoComplete="off" />
            <datalist id="motion-countries">{countries.map(c => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <label className="desk-label" htmlFor="motion-desc">{type === 'unmoderated_caucus' ? 'Purpose (optional)' : 'Topic'}</label>
            <input id="motion-desc" className="desk-input mt-1" value={desc} onChange={e => setDesc(e.target.value)}
              placeholder={type === 'moderated_caucus' ? 'e.g. Financing clean water projects' : ''} />
          </div>
          {caucus && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="desk-label" htmlFor="motion-total">Total, minutes</label>
                <input id="motion-total" className="desk-input mt-1" inputMode="decimal" value={total} onChange={e => setTotal(e.target.value)} />
              </div>
              {type === 'moderated_caucus' && (
                <div>
                  <label className="desk-label" htmlFor="motion-per">Per speaker, seconds</label>
                  <input id="motion-per" className="desk-input mt-1" inputMode="numeric" value={per} onChange={e => setPer(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <button className="desk-btn-primary w-full" disabled={!ready}>Put to the vote</button>
          {cmd.activeMotion && <p className="text-xs text-desk-muted">A motion is already on the floor; this one queues after it.</p>}
        </form>
      </Panel>

      <Panel title="Motions this session" id="motion-record-title" bodyClass="">
        {record.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-desk-muted sm:px-5">None decided yet.</p>
        ) : (
          <ul className="desk-rows" aria-labelledby="motion-record-title">
            {record.map(m => <MotionRow key={m.id} m={m} />)}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function MotionResult({ m }: { m: Motion }) {
  const style = m.status === 'passed' ? 'bg-desk-pass-wash text-desk-pass' : m.status === 'failed' ? 'bg-desk-fail-wash text-desk-fail' : 'bg-desk-wash text-desk-ink2';
  const text = m.status === 'passed' ? 'Passed' : m.status === 'failed' ? 'Failed' : m.status === 'withdrawn' ? 'Withdrawn' : 'On the floor';
  const counted = (m.votes_for || m.votes_against || m.votes_abstain) ? ` ${m.votes_for}–${m.votes_against}–${m.votes_abstain}` : '';
  return <span className={`desk-tag shrink-0 tabular-nums ${style}`}>{text}{counted && (m.status === 'passed' || m.status === 'failed') ? counted : ''}</span>;
}

function MotionRow({ m }: { m: Motion }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-medium leading-snug">{m.description}</span>
        <span className="block text-xs text-desk-muted">{MOTION_TYPE_LABELS[m.motion_type]}{m.proposer_country ? `, raised by ${m.proposer_country}` : ''}</span>
      </span>
      <MotionResult m={m} />
    </li>
  );
}

// ─── Projector view ────────────────────────────────────────────────────────────

function ProjectorView({ cmd, committeeName, onClose }: { cmd: Cmd; committeeName?: string; onClose: () => void }) {
  const s = cmd.liveSession!;
  const ref = useRef<HTMLDivElement>(null);
  const tone = timerTone(s.timer_remaining, s.timer_duration, s.timer_running);
  useEffect(() => {
    const el = ref.current;
    el?.focus();
    el?.requestFullscreen?.().catch(() => {});
    const onFs = () => { if (!document.fullscreenElement) onClose(); };
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const sp = cmd.currentSpeaker;
  const m = cmd.activeMotion;
  const speakerModes = s.current_mode === 'gsl' || s.current_mode === 'moderated_caucus';

  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Projector view"
      className="on-deep fixed inset-0 z-[70] flex flex-col bg-desk-deep px-[5vw] py-[4vh] text-white outline-none">
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-[clamp(1rem,1.6vw,1.5rem)] text-white/70">{committeeName}</p>
          <p className="font-desk text-[clamp(1.25rem,2.4vw,2.25rem)] font-semibold">{SESSION_MODE_LABELS[s.current_mode]}</p>
          {s.current_topic && <p className="mt-1 max-w-[60vw] text-[clamp(1rem,1.8vw,1.75rem)] text-white/80">{s.current_topic}</p>}
        </div>
        <button onClick={onClose} className="desk-btn border border-white/25 text-white hover:bg-white/10">Exit <span className="text-white/60">(Esc)</span></button>
      </div>

      <div className="flex flex-1 flex-col justify-center">
        {s.current_mode === 'voting' ? (
          m ? (
            <div>
              <p className="text-[clamp(1rem,2vw,2rem)] text-white/70">{MOTION_TYPE_LABELS[m.motion_type]}</p>
              <p className="mt-2 max-w-[80vw] font-desk text-[clamp(2rem,5vw,4.5rem)] font-semibold leading-tight">{m.description}</p>
              {m.proposer_country && <Placard className="mt-6 text-[clamp(1.25rem,2.6vw,2.5rem)]">{m.proposer_country}</Placard>}
            </div>
          ) : <p className="font-desk text-[clamp(2rem,5vw,4.5rem)] font-semibold">Are there any motions?</p>
        ) : s.current_mode === 'suspension' ? (
          <p className="font-desk text-[clamp(2.5rem,7vw,6rem)] font-semibold">Suspended</p>
        ) : s.current_mode === 'roll_call' ? (
          <p className="font-desk text-[clamp(2.5rem,7vw,6rem)] font-semibold">Roll call</p>
        ) : (
          <div>
            {speakerModes && (sp
              ? <Placard className="text-[clamp(2rem,5.5vw,5rem)]">{sp.delegate_country || sp.delegate_name}</Placard>
              : <p className="text-[clamp(1.25rem,2.6vw,2.5rem)] text-white/70">Waiting for the next speaker</p>)}
            <Clock seconds={s.timer_remaining}
              className={`mt-[3vh] block text-[clamp(6rem,22vw,22rem)] ${tone === 'out' ? 'text-[#FF9B9B]' : tone === 'low' ? 'text-desk-gold' : 'text-white'}`} />
            <div className="mt-4 max-w-[90vw]"><ClockBar remaining={s.timer_remaining} duration={s.timer_duration} tone={tone} /></div>
          </div>
        )}
      </div>

      {speakerModes && cmd.waitingSpeakers.length > 0 && (
        <p className="text-[clamp(1rem,1.8vw,1.75rem)] text-white/75">
          Next: {cmd.waitingSpeakers.slice(0, 3).map(w => w.delegate_country || w.delegate_name).join(', ')}
          {cmd.waitingSpeakers.length > 3 ? ` and ${cmd.waitingSpeakers.length - 3} more` : ''}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        {s.current_mode !== 'voting' && s.current_mode !== 'roll_call' && (s.timer_running
          ? <button className="desk-btn-gold" onClick={cmd.pauseTimer}><Pause className="h-4 w-4" aria-hidden /> Pause</button>
          : <button className="desk-btn-gold" onClick={cmd.resumeTimer} disabled={!s.timer_remaining}><Play className="h-4 w-4" aria-hidden /> Start</button>)}
        {speakerModes && <button className="desk-btn border border-white/25 text-white hover:bg-white/10" onClick={() => cmd.nextSpeaker()}><SkipForward className="h-4 w-4" aria-hidden /> Next speaker</button>}
      </div>
    </div>
  );
}

// ─── After the session ─────────────────────────────────────────────────────────

function SessionSummary({ session, cmd, delegateCount, committeeName, onStart, onClose }: {
  session: CommitteeSession; cmd: Cmd; delegateCount: number; committeeName?: string; onStart: () => void; onClose: () => void;
}) {
  // The hook clears its lists when the session ends, so read this session's record directly.
  const [data, setData] = useState<{ speakers: SpeakerEntry[]; motions: Motion[]; present: number } | null>(null);
  useEffect(() => {
    Promise.all([
      supabase.from('speakers_list').select('*').eq('session_id', session.id).order('spoke_at', { ascending: true }),
      supabase.from('motions').select('*').eq('session_id', session.id).order('created_at', { ascending: true }),
      supabase.from('attendance').select('status').eq('session_id', session.id),
    ]).then(([sp, mo, at]) => setData({
      speakers: ((sp.data || []) as SpeakerEntry[]).filter(x => x.status === 'done' || x.status === 'speaking'),
      motions: (mo.data || []) as Motion[],
      present: ((at.data || []) as any[]).filter(a => a.status === 'present').length,
    }));
  }, [session.id]);
  void cmd;
  const started = new Date(session.created_at);
  const ended = new Date(session.updated_at);
  const fmt = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const decided = useMemo(() => (data?.motions || []).filter(m => m.status === 'passed' || m.status === 'failed'), [data]);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="desk-title">Session record</h1>
      <p className="desk-lede">{committeeName}, {started.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, {fmt(started)} to {fmt(ended)}</p>
      {!data ? <Loading /> : (
        <div className="mt-6 space-y-5">
          <dl className="grid grid-cols-3 overflow-hidden rounded-xl border border-desk-line bg-white">
            {[
              ['Present at roll call', `${data.present} of ${delegateCount}`],
              ['Speeches', String(data.speakers.length)],
              ['Motions passed', `${decided.filter(m => m.status === 'passed').length} of ${decided.length}`],
            ].map(([k, v], i) => (
              <div key={k} className={`p-4 sm:p-5 ${i ? 'border-l border-desk-line' : ''}`}>
                <dt className="text-xs text-desk-muted sm:text-sm">{k}</dt>
                <dd className="mt-1 font-desk text-xl font-semibold tabular-nums sm:text-2xl">{v}</dd>
              </div>
            ))}
          </dl>
          {data.motions.length > 0 && (
            <Panel title="Motions" bodyClass="">
              <ul className="desk-rows">{data.motions.map(m => <MotionRow key={m.id} m={m} />)}</ul>
            </Panel>
          )}
          {data.speakers.length > 0 && (
            <Panel title="Speakers, in order">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-desk-ink2 marker:text-desk-muted">
                {data.speakers.map(sp => <li key={sp.id}>{sp.delegate_country || sp.delegate_name}{sp.delegate_country ? <span className="text-desk-muted">, {sp.delegate_name}</span> : null}</li>)}
              </ol>
            </Panel>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="desk-btn-primary" onClick={onStart}>Start a new session</button>
            <button className="desk-btn-ghost" onClick={onClose}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
