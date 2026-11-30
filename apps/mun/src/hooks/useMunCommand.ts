import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import type {
  CommitteeSession,
  SpeakerEntry,
  Motion,
  Vote,
  SessionMode,
  SessionStatus,
  MotionType,
  VoteChoice,
  YieldType,
  Attendance,
  AttendanceStatus,
  SessionLog,
  EventType,
} from '@/types/munCommand';

// A failed write during a live session must be visible, or the chair thinks it worked.
function saved<T extends { error?: { message?: string } | null }>(res: T): T {
  if (res?.error) toast({ title: "Couldn't save that change", description: res.error.message || 'Check your connection and try again.', variant: 'destructive' });
  return res;
}

interface UseMunCommandOptions {
  committeeId: string;
  isChair?: boolean;
}

export function useMunCommand({ committeeId, isChair = false }: UseMunCommandOptions) {
  const [session, setSession] = useState<CommitteeSession | null>(null);
  const [speakers, setSpeakers] = useState<SpeakerEntry[]>([]);
  const [motions, setMotions] = useState<Motion[]>([]);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [logs, setLogs] = useState<SessionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionVersion, setSessionVersion] = useState(0); // bumps on each realtime session update
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionRef = useRef<CommitteeSession | null>(null);

  // ─── Load initial data ───────────────────────────────────
  const loadSession = useCallback(async () => {
    if (!committeeId) return;
    const { data } = await supabase.from('committee_sessions')
      .select('*')
      .eq('committee_id', committeeId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data) {
      setSession(data as CommitteeSession);
      sessionRef.current = data as CommitteeSession;
    }
    return data as CommitteeSession | null;
  }, [committeeId]);

  const loadSpeakers = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('speakers_list')
      .select('*')
      .eq('session_id', sessionId)
      .order('position', { ascending: true });
    setSpeakers((data || []) as SpeakerEntry[]);
  }, []);

  const loadMotions = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('motions')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false });
    // Only overwrite state when we actually got rows back — never clear with an empty result
    if (data && data.length > 0) setMotions(data as Motion[]);
  }, []);

  const loadVotes = useCallback(async (motionId: string) => {
    const { data } = await supabase.from('votes')
      .select('*')
      .eq('motion_id', motionId);
    setVotes((data || []) as Vote[]);
  }, []);

  const loadAttendance = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('attendance')
      .select('*')
      .eq('session_id', sessionId);
    setAttendance((data || []) as Attendance[]);
  }, []);

  const loadLogs = useCallback(async (sessionId: string) => {
    const { data } = await supabase.from('session_logs')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: false })
      .limit(50);
    setLogs((data || []) as SessionLog[]);
  }, []);

  // ─── Initial load + realtime subscriptions ───────────────
  // Realtime has a per-project limit (100 messages a second on the free plan) and every message
  // to every open screen counts. A whole conference on postgres_changes went over it in testing
  // (e2e/load.mjs) and Realtime then stopped delivering. So:
  //  - everyone listens to the committee's session row (filtered: timer, mode, current speaker);
  //  - chairs (a few screens) also listen to the session's lists, filtered by session_id;
  //  - delegates (most screens) re-fetch speakers and motions when the session row changes and
  //    every 10 seconds while the tab is visible, instead of one message per roll-call click.
  // Bursts are merged into one re-fetch per list. `votes` isn't subscribed: nothing reads it live.
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      setLoading(true);
      await loadSession();
      if (mounted) setLoading(false);
    };
    init();

    const channel = supabase
      .channel(`mun-command-${committeeId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'committee_sessions',
        filter: `committee_id=eq.${committeeId}`,
      }, (payload: any) => {
        if (payload.new && (payload.new as CommitteeSession).id) {
          setSession(payload.new as CommitteeSession);
          sessionRef.current = payload.new as CommitteeSession;
          setSessionVersion(v => v + 1);
        }
      })
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [committeeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Delegates: follow the session row, and poll the lists.
  const delegateSessionId = !isChair ? session?.id ?? null : null;
  useEffect(() => {
    if (!delegateSessionId) return;
    const t = setTimeout(() => { loadSpeakers(delegateSessionId); loadMotions(delegateSessionId); }, sessionVersion ? 400 : 0);
    return () => clearTimeout(t);
  }, [delegateSessionId, sessionVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!delegateSessionId) return;
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      loadSpeakers(delegateSessionId);
      loadMotions(delegateSessionId);
    }, 10_000);
    return () => clearInterval(id);
  }, [delegateSessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chairs: live lists for the current session.
  const sessionId = isChair ? session?.id ?? null : null;
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    const pending: Record<string, ReturnType<typeof setTimeout>> = {};
    const soon = (key: string, fn: () => void) => {
      clearTimeout(pending[key]);
      pending[key] = setTimeout(() => { if (alive) fn(); }, 250);
    };

    loadSpeakers(sessionId);
    loadMotions(sessionId);
    loadAttendance(sessionId);
    loadLogs(sessionId);

    const filter = `session_id=eq.${sessionId}`;
    const channel = supabase
      .channel(`mun-session-${sessionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'speakers_list', filter },
        () => soon('speakers', () => loadSpeakers(sessionId)))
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
        () => soon('attendance', () => loadAttendance(sessionId)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'session_logs', filter },
        () => soon('logs', () => loadLogs(sessionId)))
      // Realtime can't filter DELETE events, so removals (a speaker taken off the list,
      // an attendance row cleared) come unfiltered; they're rare, and the re-fetch is per session.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'speakers_list' },
        () => soon('speakers', () => loadSpeakers(sessionId)))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'attendance' },
        () => soon('attendance', () => loadAttendance(sessionId)))
      .subscribe();

    return () => {
      alive = false;
      Object.values(pending).forEach(clearTimeout);
      supabase.removeChannel(channel);
    };
  }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep sessionRef in sync with session state
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // ─── Local timer countdown ──────────────────────────────
  // Derive remaining time from DB timestamps so all clients stay in sync.
  // When the timer is running we compute:
  //   remaining = timer_remaining_at_start - elapsed_since_start
  // where elapsed = now - timer_started_at (in seconds).
  // This means reconnecting clients immediately show the correct time
  // instead of restarting from the DB snapshot value.
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);

    if (session?.timer_running && session.timer_remaining > 0) {
      // Snapshot the DB values at the moment the timer started/resumed
      const startedAt = session.timer_started_at
        ? new Date(session.timer_started_at).getTime()
        : Date.now();
      const remainingAtStart = session.timer_remaining;

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        const remaining = Math.max(0, remainingAtStart - elapsed);

        setSession(prev => {
          if (!prev || !prev.timer_running) return prev;
          if (remaining === 0 && isChair) {
            // Auto-pause when timer hits 0 (chair only — avoids race with multiple delegates)
            supabase.from('committee_sessions')
              .update({ timer_running: false, timer_remaining: 0, updated_at: new Date().toISOString() })
              .eq('id', prev.id)
              .then(() => {});
          }
          return { ...prev, timer_remaining: remaining };
        });

        if (remaining === 0 && timerRef.current) clearInterval(timerRef.current);
      }, 500); // tick at 500 ms for smoother display without extra CPU cost
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [session?.timer_running, session?.id, session?.timer_started_at]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Chair Actions ──────────────────────────────────────

  const createSession = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error } = saved(await supabase.from('committee_sessions')
      .insert({
        committee_id: committeeId,
        status: 'active',
        current_mode: 'roll_call',
        created_by: user?.id || null,
      })
      .select('*')
      .single());
    if (!error && data) setSession(data as CommitteeSession);
    return data as CommitteeSession;
  }, [committeeId]);

  const updateSession = useCallback(async (updates: Partial<CommitteeSession>) => {
    if (!session) return;
    const { data, error } = saved(await supabase.from('committee_sessions')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', session.id)
      .select('*')
      .single());
    if (!error && data) setSession(data as CommitteeSession);
  }, [session]);

  const setMode = useCallback(async (mode: SessionMode) => {
    await updateSession({ current_mode: mode });
    await logEvent('mode_changed', `Session mode changed to ${mode.replace('_', ' ')}`);
  }, [updateSession]);

  const logEvent = useCallback(async (type: EventType, message: string, data: any = {}) => {
    if (!session) return;
    saved(await supabase.from('session_logs').insert({
      session_id: session.id,
      event_type: type,
      message,
      event_data: data
    }));
  }, [session]);

  const startTimer = useCallback(async (durationSeconds: number) => {
    await updateSession({
      timer_duration: durationSeconds,
      timer_remaining: durationSeconds,
      timer_running: true,
      timer_started_at: new Date().toISOString(),
    });
    await logEvent('timer_started', `Timer set for ${durationSeconds} seconds`);
  }, [updateSession, logEvent]);

  const pauseTimer = useCallback(async () => {
    // Save the current local remaining time so DB doesn't snap back to original
    await updateSession({
      timer_running: false,
      timer_remaining: sessionRef.current?.timer_remaining ?? 0,
    });
  }, [updateSession]);

  const resumeTimer = useCallback(async () => {
    if (session && session.timer_remaining > 0) {
      await updateSession({ timer_running: true });
    }
  }, [updateSession, session]);

  const resetTimer = useCallback(async () => {
    // Reset to the last set duration, not 0
    const duration = sessionRef.current?.timer_duration ?? 0;
    await updateSession({
      timer_running: false,
      timer_remaining: duration,
      timer_started_at: null,
    });
  }, [updateSession]);

  // ─── Speakers List Actions ──────────────────────────────

  const addSpeaker = useCallback(async (applicationId: string, name: string, country: string, speakingTime = 60) => {
    if (!session) return;
    const nextPosition = speakers.length;
    const { data, error } = saved(await supabase.from('speakers_list')
      .insert({
        session_id: session.id,
        application_id: applicationId,
        delegate_name: name,
        delegate_country: country,
        position: nextPosition,
        speaking_time: speakingTime,
      })
      .select('*')
      .single());
    if (!error && data) {
      setSpeakers(prev => [...prev, data as SpeakerEntry]);
    }
  }, [session, speakers.length]);

  const nextSpeaker = useCallback(async (bonusSeconds = 0) => {
    if (!session) return;
    // Mark the current speaker as done
    const currentSpeaker = speakers.find(s => s.status === 'speaking');
    if (currentSpeaker) {
      saved(await supabase.from('speakers_list')
        .update({ status: 'done' })
        .eq('id', currentSpeaker.id));
    }
    // Find the next waiting speaker
    const next = speakers.find(s => s.status === 'waiting');
    if (next) {
      saved(await supabase.from('speakers_list')
        .update({ status: 'speaking', spoke_at: new Date().toISOString() })
        .eq('id', next.id));
      const totalTime = next.speaking_time + bonusSeconds;
      // Load the timer but leave it paused — chair starts it manually
      await updateSession({
        timer_duration: totalTime,
        timer_remaining: totalTime,
        timer_running: false,
        timer_started_at: null,
      });
      await updateSession({
        current_speaker_id: next.id,
        yield_type: 'none',
        yield_target_id: null,
      });
      await logEvent('speaker_started',
        `${next.delegate_name} (${next.delegate_country}) is now speaking${bonusSeconds > 0 ? ` (+${bonusSeconds}s bonus)` : ''}`
      );
    } else {
      await updateSession({ current_speaker_id: null, timer_running: false, timer_remaining: 0, yield_type: 'none' });
    }
    await loadSpeakers(session.id);
  }, [session, speakers, updateSession, loadSpeakers]);

  const removeSpeaker = useCallback(async (speakerId: string) => {
    saved(await supabase.from('speakers_list').delete().eq('id', speakerId));
    setSpeakers(prev => prev.filter(s => s.id !== speakerId));
  }, []);

  const requestFloor = useCallback(async (applicationId: string, name: string, country: string) => {
    await addSpeaker(applicationId, name, country);
  }, [addSpeaker]);

  const yieldTo = useCallback(async (type: YieldType) => {
    if (!session) return;

    if (type === 'chair') {
      // Remaining time is lost — next speaker starts with their own time
      await logEvent('yield', 'Yielded to chair — remaining time forfeited');
      await nextSpeaker(0);

    } else if (type === 'questions') {
      // Open to POI — stay on current speaker, timer keeps running
      await updateSession({ yield_type: 'questions' });
      await logEvent('yield', 'Floor open to Points of Information');

    } else if (type === 'delegate') {
      // Next speaker gets their own time PLUS current remaining time
      const remaining = sessionRef.current?.timer_remaining ?? 0;
      await logEvent('yield', `Yielded to next delegate with ${remaining}s bonus`);
      await nextSpeaker(remaining);
    }
  }, [session, nextSpeaker, updateSession, logEvent]);

  // ─── Attendance Actions ─────────────────────────────────

  const markAttendance = useCallback(async (applicationId: string, status: AttendanceStatus, isVoting = true) => {
    if (!session) return;
    // Optimistic update — flip immediately without waiting for realtime
    setAttendance(prev => {
      const exists = prev.find(a => a.application_id === applicationId && a.session_id === session.id);
      if (exists) {
        return prev.map(a =>
          a.application_id === applicationId && a.session_id === session.id
            ? { ...a, status, is_voting: isVoting }
            : a
        );
      }
      return [...prev, {
        id: crypto.randomUUID(),
        session_id: session.id,
        application_id: applicationId,
        status,
        is_voting: isVoting,
        updated_at: new Date().toISOString(),
      } as Attendance];
    });
    // Persist to DB
    saved(await supabase.from('attendance').upsert({
      session_id: session.id,
      application_id: applicationId,
      status,
      is_voting: isVoting,
      updated_at: new Date().toISOString()
    }));
  }, [session]);

  const toggleVotingPower = useCallback(async (applicationId: string, canVote: boolean) => {
    if (!session) return;
    saved(await supabase.from('attendance').update({
      is_voting: canVote
    }).eq('session_id', session.id).eq('application_id', applicationId));
  }, [session]);

  // ─── Motion Actions ─────────────────────────────────────

  const proposeMotion = useCallback(async (
    applicationId: string,
    proposerName: string,
    proposerCountry: string,
    motionType: MotionType,
    description: string,
    speakingTime?: number,
    totalTime?: number,
  ) => {
    if (!session) return null;

    // Generate a client-side UUID so we can add to state immediately and
    // insert to the DB with the same ID — completely bypasses any RLS SELECT
    // restriction that would otherwise cause `data` to come back null.
    const localId = crypto.randomUUID();
    const optimisticMotion: Motion = {
      id: localId,
      session_id: session.id,
      proposed_by: applicationId || null,
      proposer_name: proposerName,
      proposer_country: proposerCountry || null,
      motion_type: motionType,
      description,
      speaking_time: speakingTime || null,
      total_time: totalTime || null,
      status: 'proposed',
      seconded_by: null,
      votes_for: 0,
      votes_against: 0,
      votes_abstain: 0,
      created_at: new Date().toISOString(),
    };

    // Add to state immediately — the UI updates before any DB round-trip
    setMotions(prev => [optimisticMotion, ...prev]);

    // Persist with the same client-generated ID (no .select() — avoids RLS SELECT block)
    saved(await supabase.from('motions').insert({
      id: localId,
      session_id: session.id,
      proposed_by: applicationId || null,
      proposer_name: proposerName,
      proposer_country: proposerCountry || null,
      motion_type: motionType,
      description,
      speaking_time: speakingTime || null,
      total_time: totalTime || null,
    }));

    await logEvent('motion_proposed', `New motion by ${proposerCountry}: ${description}`);

    // Return the optimistic motion — callers can use .id immediately
    return optimisticMotion;
  }, [session, logEvent]);

  const secondMotion = useCallback(async (motionId: string, applicationId: string) => {
    saved(await supabase.from('motions')
      .update({ status: 'seconded', seconded_by: applicationId })
      .eq('id', motionId));
    if (session) await loadMotions(session.id);
  }, [session, loadMotions]);

  const openVoting = useCallback(async (motionId: string) => {
    // Optimistic update — flip to 'voting' immediately so the panel appears at once
    setMotions(prev => prev.map(m => m.id === motionId ? { ...m, status: 'voting' as const } : m));
    saved(await supabase.from('motions')
      .update({ status: 'voting' })
      .eq('id', motionId));
    await updateSession({ current_mode: 'voting' });
    await logEvent('voting_opened', `Voting opened for motion`);
    // No loadMotions here — optimistic update + realtime payload handler keeps state correct
  }, [updateSession, logEvent]);

  const castVote = useCallback(async (motionId: string, applicationId: string, choice: VoteChoice) => {
    saved(await supabase.from('votes')
      .upsert({
        motion_id: motionId,
        application_id: applicationId,
        vote: choice,
      }));
    await loadVotes(motionId);
  }, [loadVotes]);

  // closeVoting removed — resolution is handled entirely by resolveMotion

  const resolveMotion = useCallback(async (motionId: string, passed: boolean) => {
    const motion = motions.find(m => m.id === motionId);

    // Optimistic flip so history updates instantly
    setMotions(prev => prev.map(m =>
      m.id === motionId ? { ...m, status: passed ? 'passed' as const : 'failed' as const } : m
    ));

    saved(await supabase.from('motions')
      .update({ status: passed ? 'passed' : 'failed' })
      .eq('id', motionId));

    if (passed && motion) {
      if (motion.motion_type === 'moderated_caucus') {
        // Load per-speaker time into the timer — that's what the chair actually uses each turn
        const speakerDuration = motion.speaking_time ?? 60;
        await updateSession({
          current_mode: 'moderated_caucus',
          current_topic: motion.description,
          timer_duration: speakerDuration,
          timer_remaining: speakerDuration,
          timer_running: false,
          timer_started_at: null,
        });
      } else if (motion.motion_type === 'unmoderated_caucus') {
        // Switch to unmod caucus, load the motion's total time, set topic
        const duration = motion.total_time ?? 300;
        await updateSession({
          current_mode: 'unmoderated_caucus',
          current_topic: motion.description,
          timer_duration: duration,
          timer_remaining: duration,
          timer_running: false,
          timer_started_at: null,
        });
      } else {
        // suspension, adjournment, closure_of_debate, other → suspension
        await updateSession({
          current_mode: 'suspension',
          current_topic: motion.description,
        });
      }
    } else {
      // Motion failed → stay in voting mode, waiting for the next motion
    }

    await logEvent(
      passed ? 'motion_passed' : 'motion_failed',
      `Motion ${passed ? 'PASSED' : 'FAILED'}: ${motion?.description ?? ''}`
    );
  }, [motions, updateSession, logEvent]);

  // ─── Derived state ──────────────────────────────────────

  const currentSpeaker = speakers.find(s => s.status === 'speaking') || null;
  const waitingSpeakers = speakers.filter(s => s.status === 'waiting');
  const doneSpeakers = speakers.filter(s => s.status === 'done');
  const activeMotion = motions.find(m => m.status === 'voting' || m.status === 'seconded' || m.status === 'proposed') || null;

  return {
    // State
    session,
    speakers,
    motions,
    votes,
    loading,
    currentSpeaker,
    waitingSpeakers,
    doneSpeakers,
    activeMotion,
    attendance,
    logs,

    // Session actions
    createSession,
    updateSession,
    setMode,
    logEvent,

    // Timer
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,

    // Speakers
    addSpeaker,
    nextSpeaker,
    removeSpeaker,
    requestFloor,
    yieldTo,

    // Attendance
    markAttendance,
    toggleVotingPower,

    // Motions & Voting
    proposeMotion,
    secondMotion,
    openVoting,
    castVote,
    resolveMotion,
    loadVotes,
  };
}
