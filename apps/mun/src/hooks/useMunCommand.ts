import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { remainingAt, createClockOffset, reorderPositions } from '@/lib/munTimer';
import type {
  CommitteeSession,
  SpeakerEntry,
  Motion,
  SessionMode,
  MotionType,
  YieldType,
  Attendance,
  AttendanceStatus,
  EventType,
} from '@/types/munCommand';

// A failed write during a live session must be visible, or the chair thinks it worked.
function saved<T extends { error?: { message?: string } | null }>(res: T): T {
  if (res?.error) toast({ title: "Couldn't save that change", description: res.error.message || 'Check your connection and try again.', variant: 'destructive' });
  return res;
}

/** 'live': Realtime is connected. 'connecting': first connect. 'offline': lost; the hook
 *  re-reads everything when it's back and polls the session row meanwhile. */
export type LiveConnection = 'connecting' | 'live' | 'offline';

interface UseMunCommandOptions {
  committeeId: string;
  isChair?: boolean;
}

const POLL_MS = 10_000;

export function useMunCommand({ committeeId, isChair = false }: UseMunCommandOptions) {
  // `dbSession` is the row as stored. The `session` returned to screens has `timer_remaining`
  // replaced by the time left right now (see lib/munTimer.ts).
  const [dbSession, setDbSession] = useState<CommitteeSession | null>(null);
  const [speakers, setSpeakers] = useState<SpeakerEntry[]>([]);
  const [motions, setMotions] = useState<Motion[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [connection, setConnection] = useState<LiveConnection>('connecting');
  const [sessionVersion, setSessionVersion] = useState(0); // bumps on each Realtime session update
  const [now, setNow] = useState(() => Date.now());
  const clock = useRef(createClockOffset()).current;
  const dbSessionRef = useRef<CommitteeSession | null>(null);
  const busy = useRef(false); // one "next speaker" at a time (double clicks)

  const applySession = useCallback((row: CommitteeSession | null) => {
    dbSessionRef.current = row;
    setDbSession(row);
  }, []);

  const serverNow = useCallback(() => clock.serverNow(Date.now()), [clock]);
  const liveRemaining = useCallback(() => {
    const s = dbSessionRef.current;
    return s ? remainingAt(s, serverNow()) : 0;
  }, [serverNow]);

  // ─── Loads ───────────────────────────────────────────────
  const loadSession = useCallback(async () => {
    if (!committeeId) return null;
    const { data, error } = await supabase.from('committee_sessions')
      .select('*')
      .eq('committee_id', committeeId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return dbSessionRef.current; // keep what we have; the next poll or reconnect retries
    const row = (data as CommitteeSession | null) ?? null;
    // A finished session counts as "no session" for the chair's start screen and the delegate page.
    applySession(row);
    return row;
  }, [committeeId, applySession]);

  const loadSpeakers = useCallback(async (sessionId: string) => {
    const { data, error } = await supabase.from('speakers_list')
      .select('*')
      .eq('session_id', sessionId)
      .order('position', { ascending: true })
      .order('added_at', { ascending: true });
    if (error) return;
    if (dbSessionRef.current?.id !== sessionId) return; // a newer session arrived meanwhile
    setSpeakers((data || []) as SpeakerEntry[]);
  }, []);

  const loadMotions = useCallback(async (sessionId: string) => {
    const { data, error } = await supabase.from('motions')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false });
    if (error) return;
    if (dbSessionRef.current?.id !== sessionId) return;
    const rows = (data || []) as Motion[];
    // Keep a motion this screen added in the last few seconds that the read didn't see yet.
    setMotions(prev => {
      const ids = new Set(rows.map(m => m.id));
      const recent = prev.filter(m => m.session_id === sessionId && !ids.has(m.id)
        && Date.now() - Date.parse(m.created_at) < 8000);
      return [...recent, ...rows];
    });
  }, []);

  const loadAttendance = useCallback(async (sessionId: string) => {
    const { data, error } = await supabase.from('attendance')
      .select('*')
      .eq('session_id', sessionId);
    if (error) return;
    if (dbSessionRef.current?.id !== sessionId) return;
    setAttendance((data || []) as Attendance[]);
  }, []);

  // ─── Session row: Realtime + recovery ───────────────────
  // Realtime has a per-project limit (100 messages a second on the free plan) and every message
  // to every open screen counts. So:
  //  - everyone listens to the committee's session row (filtered: timer, mode, current speaker);
  //  - chairs (a few screens) also listen to the session's lists, filtered by session_id;
  //  - delegates (most screens) re-fetch speakers and motions when the session row changes and
  //    every 10 seconds while the tab is visible, instead of one message per roll-call click.
  // When the socket drops (phone asleep, bad Wi-Fi, the connection limit), screens would freeze
  // on the last state. So every screen also re-reads on reconnect, on returning to the tab and
  // on `online`, and polls the session row while Realtime is down.
  const [reloadTick, setReloadTick] = useState(0);
  useEffect(() => {
    if (!committeeId) { setLoading(false); return; }
    let mounted = true;
    let wasLive = false;
    setLoading(true);
    setConnection('connecting');
    loadSession().finally(() => { if (mounted) setLoading(false); });

    const channel = supabase
      .channel(`mun-command-${committeeId}-${isChair ? 'chair' : 'delegate'}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'committee_sessions',
        filter: `committee_id=eq.${committeeId}`,
      }, (payload: any) => {
        clock.sample(payload.commit_timestamp, Date.now());
        const row = payload.new as CommitteeSession | undefined;
        if (!row?.id) return;
        // An older session being edited (e.g. ended) mustn't replace a newer one.
        const cur = dbSessionRef.current;
        if (cur && cur.id !== row.id && Date.parse(row.created_at) < Date.parse(cur.created_at)) return;
        applySession(row);
        setSessionVersion(v => v + 1);
      })
      .subscribe((status: string) => {
        if (!mounted) return;
        if (status === 'SUBSCRIBED') {
          setConnection('live');
          // Back after a drop: changes made meanwhile weren't delivered, so read them now.
          if (wasLive) { loadSession(); setReloadTick(t => t + 1); }
          wasLive = true;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setConnection('offline');
        }
      });

    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      loadSession();
      setReloadTick(t => t + 1);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      supabase.removeChannel(channel);
    };
  }, [committeeId, isChair]); // eslint-disable-line react-hooks/exhaustive-deps

  // While Realtime is down, poll the session row so the timer and mode still move.
  useEffect(() => {
    if (connection !== 'offline' || !committeeId) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') loadSession(); }, POLL_MS);
    return () => clearInterval(id);
  }, [connection, committeeId, loadSession]);

  // A new session starts with empty lists (never show the last session's motions).
  const sessionId = dbSession?.id ?? null;
  useEffect(() => {
    setSpeakers([]);
    setMotions([]);
    setAttendance([]);
  }, [sessionId]);

  // Delegates: follow the session row, and poll the lists.
  const delegateSessionId = !isChair ? sessionId : null;
  useEffect(() => {
    if (!delegateSessionId) return;
    const t = setTimeout(() => { loadSpeakers(delegateSessionId); loadMotions(delegateSessionId); }, sessionVersion ? 400 : 0);
    return () => clearTimeout(t);
  }, [delegateSessionId, sessionVersion, reloadTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!delegateSessionId) return;
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      loadSpeakers(delegateSessionId);
      loadMotions(delegateSessionId);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [delegateSessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chairs: live lists for the current session.
  const chairSessionId = isChair ? sessionId : null;
  useEffect(() => {
    if (!chairSessionId) return;
    loadSpeakers(chairSessionId);
    loadMotions(chairSessionId);
    loadAttendance(chairSessionId);
  }, [chairSessionId, reloadTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!chairSessionId) return;
    let alive = true;
    const pending: Record<string, ReturnType<typeof setTimeout>> = {};
    const soon = (key: string, fn: () => void) => {
      clearTimeout(pending[key]);
      pending[key] = setTimeout(() => { if (alive) fn(); }, 250);
    };

    const filter = `session_id=eq.${chairSessionId}`;
    const channel = supabase
      .channel(`mun-session-${chairSessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'speakers_list', filter },
        () => soon('speakers', () => loadSpeakers(chairSessionId)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'motions', filter }, (payload: any) => {
        const updated = payload.new as Motion | undefined;
        if (!updated || !updated.id) return; // DELETE: optimistic state is the source of truth
        if (payload.eventType === 'INSERT') {
          setMotions(prev => prev.find(m => m.id === updated.id) ? prev : [updated, ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          setMotions(prev => prev.map(m => m.id === updated.id ? { ...m, ...updated } : m));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance', filter },
        () => soon('attendance', () => loadAttendance(chairSessionId)))
      // Realtime can't filter DELETE events, so removals (a speaker taken off the list,
      // an attendance row cleared) come unfiltered; they're rare, and the re-fetch is per session.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'speakers_list' },
        () => soon('speakers', () => loadSpeakers(chairSessionId)))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'attendance' },
        () => soon('attendance', () => loadAttendance(chairSessionId)))
      .subscribe();
    // session_logs is an audit trail nothing on screen reads, so it isn't loaded or subscribed.

    return () => {
      alive = false;
      Object.values(pending).forEach(clearTimeout);
      supabase.removeChannel(channel);
    };
  }, [chairSessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Timer: tick while running ──────────────────────────
  // Looks four times a second, so the second turns over on time, but draws only when it does.
  const running = !!dbSession?.timer_running;
  const shownRemaining = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      const cur = dbSessionRef.current;
      if (cur && remainingAt(cur, clock.serverNow(t)) !== shownRemaining.current) setNow(t);
    }, 250);
    return () => clearInterval(id);
  }, [running, dbSession?.timer_started_at, clock]);

  const session = useMemo<CommitteeSession | null>(() => {
    if (!dbSession) return null;
    return { ...dbSession, timer_remaining: remainingAt(dbSession, clock.serverNow(now)) };
  }, [dbSession, now, clock]);
  useEffect(() => { shownRemaining.current = session?.timer_remaining ?? null; }, [session]);

  // When the time runs out, the chair's screen stops the clock in the database (once per run).
  const stoppedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isChair || !dbSession?.timer_running || !session || session.timer_remaining > 0) return;
    const key = `${dbSession.id}:${dbSession.timer_started_at}`;
    if (stoppedFor.current === key) return;
    stoppedFor.current = key;
    supabase.from('committee_sessions')
      .update({ timer_running: false, timer_remaining: 0, updated_at: new Date().toISOString() })
      .eq('id', dbSession.id)
      .then(() => {});
  }, [isChair, session?.timer_remaining, dbSession?.timer_running]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Session actions (chair) ────────────────────────────

  const updateSession = useCallback(async (updates: Partial<CommitteeSession>) => {
    const cur = dbSessionRef.current;
    if (!cur) return false;
    // Show the change at once; Realtime confirms it.
    applySession({ ...cur, ...updates });
    const { data, error } = saved(await supabase.from('committee_sessions')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', cur.id)
      .select('*')
      .single());
    if (error) { applySession(cur); return false; }
    if (data && dbSessionRef.current?.id === (data as CommitteeSession).id) applySession(data as CommitteeSession);
    return true;
  }, [applySession]);

  const logEvent = useCallback(async (type: EventType, message: string, data: Record<string, string | number | boolean | null> = {}) => {
    const cur = dbSessionRef.current;
    if (!cur) return;
    // Audit trail only: a failure here mustn't interrupt the chair.
    await supabase.from('session_logs').insert({ session_id: cur.id, event_type: type, message, event_data: data });
  }, []);

  const createSession = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    // One active session per committee: close any left open (another tab, a co-chair).
    await supabase.from('committee_sessions')
      .update({ status: 'ended', timer_running: false, updated_at: new Date().toISOString() })
      .eq('committee_id', committeeId)
      .eq('status', 'active');
    const { data, error } = saved(await supabase.from('committee_sessions')
      .insert({
        committee_id: committeeId,
        status: 'active',
        current_mode: 'roll_call',
        created_by: user?.id || null,
      })
      .select('*')
      .single());
    if (!error && data) {
      applySession(data as CommitteeSession);
      await logEvent('session_started', 'Session started');
    }
    return (data as CommitteeSession) ?? null;
  }, [committeeId, applySession, logEvent]);

  const endSession = useCallback(async () => {
    const remaining = liveRemaining();
    return updateSession({ status: 'ended', timer_running: false, timer_remaining: remaining });
  }, [updateSession, liveRemaining]);

  const setMode = useCallback(async (mode: SessionMode) => {
    const cur = dbSessionRef.current;
    if (!cur || cur.current_mode === mode) return;
    const updates: Partial<CommitteeSession> = { current_mode: mode };
    // A caucus topic belongs to that caucus.
    if (mode === 'gsl' || mode === 'roll_call') updates.current_topic = null;
    if (await updateSession(updates)) await logEvent('mode_changed', `Mode changed to ${mode.replace(/_/g, ' ')}`);
  }, [updateSession, logEvent]);

  // ─── Timer actions ──────────────────────────────────────

  const startTimer = useCallback(async (durationSeconds: number) => {
    const d = Math.max(1, Math.round(durationSeconds));
    await updateSession({
      timer_duration: d,
      timer_remaining: d,
      timer_running: true,
      timer_started_at: new Date(serverNow()).toISOString(),
    });
  }, [updateSession, serverNow]);

  /** Loads a time without starting it (the chair starts it when the delegate begins). */
  const setTimer = useCallback(async (durationSeconds: number) => {
    const d = Math.max(1, Math.round(durationSeconds));
    await updateSession({ timer_duration: d, timer_remaining: d, timer_running: false, timer_started_at: null });
  }, [updateSession]);

  const pauseTimer = useCallback(async () => {
    await updateSession({ timer_running: false, timer_remaining: liveRemaining() });
  }, [updateSession, liveRemaining]);

  const resumeTimer = useCallback(async () => {
    const rem = liveRemaining();
    if (rem <= 0) return;
    // A fresh start time: without it the time spent paused was subtracted on resume.
    await updateSession({ timer_running: true, timer_remaining: rem, timer_started_at: new Date(serverNow()).toISOString() });
  }, [updateSession, liveRemaining, serverNow]);

  const resetTimer = useCallback(async () => {
    const duration = dbSessionRef.current?.timer_duration ?? 0;
    await updateSession({ timer_running: false, timer_remaining: duration, timer_started_at: null });
  }, [updateSession]);

  /** Adds (or with a negative value removes) time without restarting the clock. */
  const adjustTimer = useCallback(async (deltaSeconds: number) => {
    const cur = dbSessionRef.current;
    if (!cur) return;
    const rem = Math.max(0, liveRemaining() + deltaSeconds);
    const updates: Partial<CommitteeSession> = {
      timer_remaining: rem,
      timer_duration: Math.max(cur.timer_duration || 0, rem),
    };
    if (cur.timer_running) {
      if (rem === 0) updates.timer_running = false;
      else updates.timer_started_at = new Date(serverNow()).toISOString();
    }
    await updateSession(updates);
  }, [updateSession, liveRemaining, serverNow]);

  // ─── Speakers list ──────────────────────────────────────

  const addSpeaker = useCallback(async (applicationId: string | null, name: string, country: string | null, speakingTime = 60) => {
    const cur = dbSessionRef.current;
    if (!cur) return false;
    const nextPosition = speakers.reduce((max, s) => Math.max(max, s.position), -1) + 1;
    const { data, error } = saved(await supabase.from('speakers_list')
      .insert({
        session_id: cur.id,
        application_id: applicationId,
        delegate_name: name,
        delegate_country: country || null,
        position: nextPosition,
        speaking_time: speakingTime,
      })
      .select('*')
      .single());
    if (!error && data) {
      setSpeakers(prev => prev.some(s => s.id === (data as SpeakerEntry).id) ? prev : [...prev, data as SpeakerEntry]);
      return true;
    }
    return false;
  }, [speakers]);

  const nextSpeaker = useCallback(async (bonusSeconds = 0) => {
    const cur = dbSessionRef.current;
    if (!cur || busy.current) return;
    busy.current = true;
    try {
      const current = speakers.find(s => s.status === 'speaking');
      const next = speakers.find(s => s.status === 'waiting');
      const at = new Date().toISOString();
      // Show it at once.
      setSpeakers(prev => prev.map(s =>
        s.id === current?.id ? { ...s, status: 'done' as const }
          : s.id === next?.id ? { ...s, status: 'speaking' as const, spoke_at: at } : s));
      if (current) saved(await supabase.from('speakers_list').update({ status: 'done' }).eq('id', current.id));
      if (next) {
        saved(await supabase.from('speakers_list').update({ status: 'speaking', spoke_at: at }).eq('id', next.id));
        const total = next.speaking_time + Math.max(0, bonusSeconds);
        // One write, so every screen switches speaker and time together. The timer waits for the chair.
        await updateSession({
          current_speaker_id: next.id,
          yield_type: 'none',
          yield_target_id: null,
          timer_duration: total,
          timer_remaining: total,
          timer_running: false,
          timer_started_at: null,
        });
        await logEvent('speaker_started', `${next.delegate_name} (${next.delegate_country ?? '—'}) is speaking`, { bonus: bonusSeconds });
      } else {
        await updateSession({ current_speaker_id: null, yield_type: 'none', timer_running: false, timer_remaining: 0, timer_started_at: null });
      }
      await loadSpeakers(cur.id);
    } finally {
      busy.current = false;
    }
  }, [speakers, updateSession, logEvent, loadSpeakers]);

  const removeSpeaker = useCallback(async (speakerId: string) => {
    const before = speakers;
    setSpeakers(prev => prev.filter(s => s.id !== speakerId));
    const { error } = saved(await supabase.from('speakers_list').delete().eq('id', speakerId));
    if (error) setSpeakers(before);
  }, [speakers]);

  /** Moves a waiting speaker to a new place in the queue. */
  const moveSpeaker = useCallback(async (speakerId: string, toIndex: number) => {
    const waiting = speakers.filter(s => s.status === 'waiting');
    const { order, changes } = reorderPositions(waiting, speakerId, toIndex);
    if (!changes.length) return;
    const byId = new Map(order.map(s => [s.id, s]));
    setSpeakers(prev => [...prev.map(s => byId.get(s.id) ?? s)].sort((a, b) => a.position - b.position));
    const results = await Promise.all(changes.map(c =>
      supabase.from('speakers_list').update({ position: c.position }).eq('id', c.id)));
    const failed = results.find(r => r.error);
    if (failed) {
      saved(failed);
      if (dbSessionRef.current) loadSpeakers(dbSessionRef.current.id);
    }
  }, [speakers, loadSpeakers]);

  const yieldTo = useCallback(async (type: YieldType) => {
    if (!dbSessionRef.current) return;
    if (type === 'chair') {
      await logEvent('yield', 'Yielded to the chair');
      await nextSpeaker(0);
    } else if (type === 'questions') {
      await updateSession({ yield_type: 'questions' });
      await logEvent('yield', 'Yielded to points of information');
    } else if (type === 'delegate') {
      const remaining = liveRemaining();
      await logEvent('yield', `Yielded to the next delegate (+${remaining}s)`);
      await nextSpeaker(remaining);
    }
  }, [nextSpeaker, updateSession, logEvent, liveRemaining]);

  // ─── Roll call ──────────────────────────────────────────

  const markAttendance = useCallback(async (applicationIds: string[], status: AttendanceStatus, isVoting = true) => {
    const cur = dbSessionRef.current;
    if (!cur || !applicationIds.length) return;
    const at = new Date().toISOString();
    const ids = new Set(applicationIds);
    const before = attendance;
    setAttendance(prev => {
      const rest = prev.filter(a => !ids.has(a.application_id));
      return [...rest, ...applicationIds.map(id => ({
        ...(prev.find(a => a.application_id === id) ?? { id: crypto.randomUUID(), created_at: at }),
        session_id: cur.id, application_id: id, status, is_voting: isVoting, updated_at: at,
      } as Attendance))];
    });
    // One request for "everyone present", not one per delegate.
    const { error } = saved(await supabase.from('attendance').upsert(
      applicationIds.map(id => ({ session_id: cur.id, application_id: id, status, is_voting: isVoting, updated_at: at })),
      { onConflict: 'session_id,application_id' },
    ));
    if (error) setAttendance(before);
  }, [attendance]);

  // ─── Motions ────────────────────────────────────────────

  /** Records a motion from the floor and opens it for a vote. */
  const proposeMotion = useCallback(async (
    proposerCountry: string,
    motionType: MotionType,
    description: string,
    speakingTime?: number,
    totalTime?: number,
  ) => {
    const cur = dbSessionRef.current;
    if (!cur) return null;
    // Client-side id: the motion shows at once, and the insert needs no read-back.
    const id = crypto.randomUUID();
    const row = {
      id,
      session_id: cur.id,
      proposed_by: null,
      proposer_name: proposerCountry,
      proposer_country: proposerCountry || null,
      motion_type: motionType,
      description,
      speaking_time: speakingTime || null,
      total_time: totalTime || null,
      status: 'voting' as const,
    };
    const optimistic: Motion = { ...row, seconded_by: null, votes_for: 0, votes_against: 0, votes_abstain: 0, created_at: new Date().toISOString() };
    setMotions(prev => [optimistic, ...prev]);
    const { error } = saved(await supabase.from('motions').insert(row));
    if (error) { setMotions(prev => prev.filter(m => m.id !== id)); return null; }
    await logEvent('motion_proposed', `Motion by ${proposerCountry}: ${description}`);
    if (cur.current_mode !== 'voting') await updateSession({ current_mode: 'voting' });
    return optimistic;
  }, [logEvent, updateSession]);

  const withdrawMotion = useCallback(async (motionId: string) => {
    setMotions(prev => prev.map(m => m.id === motionId ? { ...m, status: 'withdrawn' as const } : m));
    saved(await supabase.from('motions').update({ status: 'withdrawn' }).eq('id', motionId));
  }, []);

  /** Records the result. Optional counts are the placard vote the chair counted. */
  const resolveMotion = useCallback(async (motionId: string, passed: boolean, counts?: { for: number; against: number; abstain: number }) => {
    const motion = motions.find(m => m.id === motionId);
    const result = passed ? 'passed' as const : 'failed' as const;
    const tally = counts ? { votes_for: counts.for, votes_against: counts.against, votes_abstain: counts.abstain } : {};
    setMotions(prev => prev.map(m => m.id === motionId ? { ...m, status: result, ...tally } : m));
    const { error } = saved(await supabase.from('motions').update({ status: result, ...tally }).eq('id', motionId));
    if (error) { if (dbSessionRef.current) loadMotions(dbSessionRef.current.id); return; }

    if (passed && motion) {
      if (motion.motion_type === 'moderated_caucus') {
        const per = motion.speaking_time ?? 60;
        await updateSession({
          current_mode: 'moderated_caucus', current_topic: motion.description,
          timer_duration: per, timer_remaining: per, timer_running: false, timer_started_at: null,
        });
      } else if (motion.motion_type === 'unmoderated_caucus') {
        const total = motion.total_time ?? 300;
        await updateSession({
          current_mode: 'unmoderated_caucus', current_topic: motion.description,
          timer_duration: total, timer_remaining: total, timer_running: false, timer_started_at: null,
        });
      } else if (motion.motion_type === 'suspension' || motion.motion_type === 'adjournment') {
        await updateSession({ current_mode: 'suspension', current_topic: motion.description, timer_running: false, timer_remaining: liveRemaining() });
      }
      // Closure of debate and "other": the chair moves on by hand (e.g. to voting procedure).
    }
    await logEvent(passed ? 'motion_passed' : 'motion_failed', `Motion ${result}: ${motion?.description ?? ''}`);
  }, [motions, updateSession, logEvent, loadMotions, liveRemaining]);

  // ─── Derived ────────────────────────────────────────────

  const currentSpeaker = speakers.find(s => s.status === 'speaking') || null;
  const waitingSpeakers = speakers.filter(s => s.status === 'waiting');
  const doneSpeakers = speakers.filter(s => s.status === 'done');
  // "On the floor": waiting for the chair's decision. Older rows may still say proposed/seconded.
  const activeMotion = motions.find(m => m.status === 'voting' || m.status === 'seconded' || m.status === 'proposed') || null;
  const resolvedMotions = motions.filter(m => m.status === 'passed' || m.status === 'failed');
  const liveSession = session && session.status === 'active' ? session : null;

  return {
    session,
    /** The session if it's running (not ended). */
    liveSession,
    speakers,
    motions,
    resolvedMotions,
    loading,
    connection,
    currentSpeaker,
    waitingSpeakers,
    doneSpeakers,
    activeMotion,
    attendance,

    createSession,
    endSession,
    updateSession,
    setMode,

    startTimer,
    setTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    adjustTimer,

    addSpeaker,
    nextSpeaker,
    removeSpeaker,
    moveSpeaker,
    yieldTo,

    markAttendance,

    proposeMotion,
    withdrawMotion,
    resolveMotion,
  };
}
