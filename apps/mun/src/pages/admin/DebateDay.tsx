import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2, Shuffle, Loader2, Users, Swords, Trophy, Gavel, Timer, History } from 'lucide-react';
import { historyAwards } from '@/lib/debateHistory';
import AdminLayout from '@/components/admin/AdminLayout';
import DebateResults from '@/components/admin/DebateResults';
import DebateRunSheet from '@/components/admin/DebateRunSheet';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useContent } from '@/content/store';
import { adminPath } from '@/lib/adminPath';
import {
  type EventData, type Debater, loadEvent, generatePairings, splitIntoTeams, nextSlot, seatLabel, TEAM_TONES,
  teamRankings, pairResults,
} from '@/lib/debateEvent';
import LoadFailed from '@/components/LoadFailed';
import { useScrollEdges } from '@/hooks/useScrollEdges';

type Tab = 'teams' | 'pairings' | 'rounds' | 'results';

/** Admin → Debate day: teams, one-on-one pairings and live results (SG + Academics). */
export default function DebateDay() {
  const { toast } = useToast();
  const debate = useContent('debate');
  const [data, setData] = useState<EventData | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>('teams');
  const tabRow = useScrollEdges<HTMLDivElement>(`${tab}${!!data}`);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      // Only debaters checked in at the door (Check-in page) take part.
      const [event, arrived] = await Promise.all([
        loadEvent(),
        supabase.from('debate_registrations').select('id').not('checked_in_at', 'is', null),
      ]);
      if (arrived.error) throw arrived.error;
      const ids = new Set((arrived.data || []).map(r => r.id));
      setData({ ...event, roster: event.roster.filter(d => ids.has(d.id)) });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Debaters arrive and judges score while this is open: refresh quietly every 15 s.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15_000);
    return () => clearInterval(id);
  }, [load]);

  const fail = (title: string, error: any) => toast({ title, description: error?.message, variant: 'destructive' });

  // ── Participation history ───────────────────────────────────────────
  // Month in the name keeps two editions apart (rows are unique per event name).
  const defaultHistoryEvent = `${debate.name || 'Turon Debate'} · ${new Date().toLocaleString('en-GB', { month: 'long', year: 'numeric' })}`;
  const [historyEvent, setHistoryEvent] = useState<string | null>(null);
  const saveHistory = async () => {
    if (!data) return;
    const event = (historyEvent ?? defaultHistoryEvent).trim();
    if (!event) return;
    const awards = historyAwards(teamRankings(data, debate.judging_criteria), pairResults(data), data.roster);
    if (!(await confirmAction(
      `Save ${data.roster.length} debaters and the judges to participation history as "${event}"? ${Object.keys(awards).length} will get an award.`,
      { title: 'Save to history', confirmLabel: 'Save' },
    ))) return;
    setBusy(true);
    const { data: n, error } = await supabase.rpc('record_debate_history', { p_event: event, p_awards: awards });
    setBusy(false);
    if (error) return fail('Could not save history', error);
    toast({ title: 'Saved to history', description: `${n} people now have "${event}" in My History.` });
  };

  // ── Teams ───────────────────────────────────────────────────────────
  const addTeam = async () => {
    if (!data) return;
    const used = new Set(data.teams.map(t => t.label));
    const label = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(l => !used.has(l));
    if (!label) return;
    const { error } = await supabase.from('debate_teams').insert({ label });
    if (error) return fail('Could not add team', error);
    load();
  };

  const saveTeam = async (id: string, fields: { name?: string; position?: string }) => {
    const { error } = await supabase.from('debate_teams').update(fields).eq('id', id);
    if (error) return fail('Could not save team', error);
    setData(d => d && { ...d, teams: d.teams.map(t => (t.id === id ? { ...t, ...fields } : t)) });
  };

  const removeTeam = async (id: string, label: string) => {
    if (!(await confirmAction(`Delete team ${label}? Its members go back to unassigned, and its score sheets are deleted.`, { title: 'Delete team', danger: true }))) return;
    const { error } = await supabase.from('debate_teams').delete().eq('id', id);
    if (error) return fail('Could not delete team', error);
    load();
  };

  const assign = async (person: Debater, teamId: string) => {
    if (!data) return;
    const fields = teamId ? { team_id: teamId, slot: nextSlot(data.roster, teamId) } : { team_id: null, slot: null };
    const { error } = await supabase.from('debate_registrations').update(fields).eq('id', person.id);
    if (error) return fail('Could not move debater', error);
    setData(d => d && { ...d, roster: d.roster.map(r => (r.id === person.id ? { ...r, ...fields } : r)) });
  };

  const shuffleTeams = async () => {
    if (!data || !data.teams.length || !data.roster.length) return;
    const n = data.teams.length;
    if (!(await confirmAction(
      `Deal all ${data.roster.length} arrived debaters at random into ${n} team${n === 1 ? '' : 's'}? Everyone's current team and seat is replaced.`,
      { title: 'Shuffle into teams', confirmLabel: 'Shuffle' },
    ))) return;
    setBusy(true);
    try {
      const rows = splitIntoTeams(data.roster, data.teams.map(t => t.id));
      // Empty every seat first: seats are unique per team, so swapping two people in place would collide.
      const cleared = await supabase.from('debate_registrations').update({ team_id: null, slot: null }).not('team_id', 'is', null);
      if (cleared.error) throw cleared.error;
      const results = await Promise.all(rows.map(({ id, ...fields }) => supabase.from('debate_registrations').update(fields).eq('id', id)));
      const failed = results.find((r: any) => r.error);
      if (failed) throw failed.error;
      toast({ title: `${rows.length} debaters dealt into ${n} teams` });
    } catch (err) {
      fail('Could not shuffle teams', err);
    } finally {
      await load();
      setBusy(false);
    }
  };

  // ── Pairings ────────────────────────────────────────────────────────
  const seated = useMemo(() => (data?.roster || []).filter(d => d.team_id), [data]);

  const generate = async () => {
    if (!data) return;
    if (seated.length < 2) { toast({ title: 'Put debaters in teams first' }); return; }
    if (data.pairings.length && !(await confirmAction('Replace the current pairings? Judges\' one-on-one votes for them are deleted too.', { title: 'New pairings', confirmLabel: 'Replace', danger: true }))) return;
    setBusy(true);
    try {
      const { pairs, byes } = generatePairings(seated);
      if (data.pairings.length) {
        const { error } = await supabase.from('debate_pairings').delete().in('id', data.pairings.map(p => p.id));
        if (error) throw error;
      }
      const { error } = await supabase.from('debate_pairings').insert(pairs.map(([a, b], i) => ({ round: 1, position: i, a_id: a.id, b_id: b.id })));
      if (error) throw error;
      await load();
      toast({ title: `${pairs.length} pairs created`, description: byes.length ? `Sitting this round out: ${byes.map(b => b.full_name).join(', ')}.` : undefined });
    } catch (err) {
      fail('Could not create pairings', err);
    } finally {
      setBusy(false);
    }
  };

  const editPair = async (id: string, side: 'a_id' | 'b_id', value: string) => {
    const cast = data?.votes.filter(v => v.pairing_id === id).length ?? 0;
    if (cast && !(await confirmAction(`Judges have already voted on this pair. Changing it deletes ${cast === 1 ? 'that vote' : `those ${cast} votes`}.`, { title: 'Change pair', confirmLabel: 'Change', danger: true }))) return load();
    const { error } = await supabase.from('debate_pairings').update({ [side]: value }).eq('id', id);
    if (error) return fail('Could not change pair', error);
    // Votes were for the old pair; judges vote again.
    const votes = await supabase.from('debate_pair_votes').delete().eq('pairing_id', id);
    if (votes.error) fail('Pair changed, but its old votes could not be cleared', votes.error);
    load();
  };

  const teamOf = (id: string) => data?.roster.find(d => d.id === id)?.team_id;

  const addPair = async () => {
    if (!data) return;
    const b = seated.find(d => d.team_id !== seated[0]?.team_id);
    if (!b) { toast({ title: 'Put debaters in at least two teams first' }); return; }
    const { error } = await supabase.from('debate_pairings').insert({ round: 1, position: data.pairings.length, a_id: seated[0].id, b_id: b.id });
    if (error) return fail('Could not add pair', error);
    load();
  };

  const removePair = async (id: string) => {
    if (!(await confirmAction('Remove this pair and its votes?', { title: 'Remove pair', confirmLabel: 'Remove', danger: true }))) return;
    const { error } = await supabase.from('debate_pairings').delete().eq('id', id);
    if (error) return fail('Could not remove pair', error);
    load();
  };

  // ── Render ──────────────────────────────────────────────────────────
  const tabs: { key: Tab; label: string; icon: typeof Users }[] = [
    { key: 'teams', label: 'Teams', icon: Users },
    { key: 'pairings', label: 'One-on-one', icon: Swords },
    { key: 'rounds', label: 'Rounds', icon: Timer },
    { key: 'results', label: 'Results', icon: Trophy },
  ];
  const input = 'w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-panel-600/30';
  const paired = (data?.pairings || []).flatMap(p => [p.a_id, p.b_id]);
  const inPairs = new Set(paired);
  // Editing a pair by hand can put someone in two pairs; allowed, but worth seeing.
  const twice = seated.filter(d => paired.filter(id => id === d.id).length > 1);

  return (
    <AdminLayout title="Debate day">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-gray-600">Teams, one-on-one pairings and live results for {debate.name}. Only debaters checked in at <Link to={adminPath('/debate-check-in')} className="text-panel-700 underline underline-offset-2">Check-in</Link> appear here.</p>
          </div>
          <Link to={adminPath('/judging')} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
            <Gavel className="h-4 w-4" /> Open the judges' panel
          </Link>
        </div>

        {failed && !data ? (
          <LoadFailed what="debate day" onRetry={load} />
        ) : !data ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : (
          <>
            <div ref={tabRow} className="scroll-edges flex gap-2 overflow-x-auto border-b" role="tablist">
              {tabs.map(t => (
                <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); if (t.key === 'results') load(); }}
                  className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-medium sm:px-4 ${tab === t.key ? 'border-panel-600 text-panel-700' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
                  <t.icon className="h-4 w-4 max-sm:hidden" aria-hidden /> {t.label}
                </button>
              ))}
            </div>

            {tab === 'teams' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-gray-600">
                    {data.roster.length} accepted · {seated.length} in teams.{' '}
                    Debaters see their team only when <Link to={adminPath('/debate-site')} className="text-panel-700 underline underline-offset-2">Debate website → Show teams to debaters</Link> is on
                    {debate.reveal_teams ? ' (it is).' : ' (it is off).'}
                  </p>
                  <div className="flex gap-2">
                    <button onClick={shuffleTeams} disabled={busy || !data.teams.length || !data.roster.length} title={data.teams.length ? undefined : 'Add teams first'} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />} Shuffle into teams
                    </button>
                    <button onClick={addTeam} className="inline-flex items-center gap-1.5 rounded-lg bg-panel-600 px-3 py-2 text-sm font-medium text-white hover:bg-panel-700">
                      <Plus className="h-4 w-4" /> Add team
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {data.teams.map((t, i) => {
                    const members = data.roster.filter(d => d.team_id === t.id).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
                    return (
                      <div key={t.id} className="rounded-xl border bg-white p-4 shadow-sm">
                        <div className="mb-3 flex items-center justify-between">
                          <span className={`flex h-9 w-9 items-center justify-center rounded-lg text-lg font-bold text-white ${TEAM_TONES[i % 2]}`}>{t.label}</span>
                          <button onClick={() => removeTeam(t.id, t.label)} aria-label={`Delete team ${t.label}`} className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                        </div>
                        <label className="block text-xs font-medium text-gray-500">Team name
                          <input defaultValue={t.name || ''} onBlur={e => e.target.value !== (t.name || '') && saveTeam(t.id, { name: e.target.value })} placeholder={`Team ${t.label}`} className={`${input} mt-1`} />
                        </label>
                        <label className="mt-2 block text-xs font-medium text-gray-500">Position / role
                          <input defaultValue={t.position || ''} onBlur={e => e.target.value !== (t.position || '') && saveTeam(t.id, { position: e.target.value })} placeholder="e.g. Government" className={`${input} mt-1`} />
                        </label>
                        <ul className="mt-3 space-y-1.5 border-t pt-3 text-sm">
                          {members.length === 0 && <li className="text-gray-400">No members yet</li>}
                          {members.map(m => (
                            <li key={m.id} className="flex items-center justify-between gap-2">
                              <span><span className="mr-1.5 font-mono text-xs text-gray-500">{t.label}{m.slot}</span>{m.full_name}</span>
                              <button onClick={() => assign(m, '')} className="text-xs text-gray-400 hover:text-red-600">Remove</button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                  {data.teams.length === 0 && <p className="text-sm text-gray-500 md:col-span-2">Add your teams (A, B, C, D …), then put debaters in them below.</p>}
                </div>

                <div className="rounded-xl border bg-white shadow-sm">
                  <h2 className="border-b px-5 py-3 font-semibold text-gray-900">Arrived debaters</h2>
                  {data.roster.length === 0 ? (
                    <p className="px-5 py-8 text-center text-sm text-gray-500">Nobody has checked in yet. Check debaters in on the Check-in page; they appear here within 15 seconds.</p>
                  ) : (
                    <ul className="divide-y divide-gray-100">
                      {data.roster.map(d => (
                        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-sm">
                          <span>
                            <span className="font-medium text-gray-900">{d.full_name}</span>
                            {d.institution && <span className="ml-2 text-xs text-gray-500">{d.institution}</span>}
                          </span>
                          <select value={d.team_id || ''} onChange={e => assign(d, e.target.value)} aria-label={`Team for ${d.full_name}`} className="rounded-md border border-gray-300 px-2 py-1.5 text-sm">
                            <option value="">No team</option>
                            {data.teams.map(t => <option key={t.id} value={t.id}>Team {t.label}{t.name ? ` · ${t.name}` : ''}</option>)}
                          </select>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {tab === 'pairings' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-gray-600">Teammates are never paired. Change anyone with the drop-downs.</p>
                  <div className="flex gap-2">
                    <button onClick={addPair} disabled={seated.length < 2} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50"><Plus className="h-4 w-4" /> Add pair</button>
                    <button onClick={generate} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-panel-600 px-3 py-2 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-50">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />} {data.pairings.length ? 'Re-generate' : 'Generate pairings'}
                    </button>
                  </div>
                </div>
                {data.pairings.length === 0 ? (
                  <p className="rounded-xl border bg-white px-5 py-10 text-center text-sm text-gray-500">No pairings yet.</p>
                ) : (
                  <ul className="divide-y divide-gray-100 rounded-xl border bg-white shadow-sm">
                    {data.pairings.map((p, i) => (
                      <li key={p.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center">
                        <span className="w-8 shrink-0 text-xs font-semibold text-gray-400">#{i + 1}</span>
                        {(['a_id', 'b_id'] as const).map((side, k) => (
                          <React.Fragment key={side}>
                            {k === 1 && <span className="text-center text-xs font-semibold uppercase text-gray-400">vs</span>}
                            <select value={p[side]} onChange={e => editPair(p.id, side, e.target.value)} className="flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm">
                              {seated.filter(d => d.id === p[side] || d.team_id !== teamOf(p[side === 'a_id' ? 'b_id' : 'a_id'])).map(d => <option key={d.id} value={d.id}>{seatLabel(d, data.teams)} · {d.full_name}</option>)}
                            </select>
                          </React.Fragment>
                        ))}
                        <button onClick={() => removePair(p.id)} aria-label="Remove pair" className="self-end rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600 sm:self-auto"><Trash2 className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                {data.pairings.length > 0 && seated.some(d => !inPairs.has(d.id)) && (
                  <p className="text-sm text-amber-700">Not paired: {seated.filter(d => !inPairs.has(d.id)).map(d => d.full_name).join(', ')}</p>
                )}
                {twice.length > 0 && (
                  <p className="text-sm text-amber-700">In more than one pair: {twice.map(d => d.full_name).join(', ')}</p>
                )}
              </div>
            )}

            {tab === 'rounds' && <DebateRunSheet data={data} onGeneratePairings={generate} generating={busy} />}

            {tab === 'results' && (
              <div className="space-y-6">
                <DebateResults data={data} criteria={debate.judging_criteria} />
                <section className="rounded-xl border bg-white p-5 shadow-sm">
                  <h2 className="font-semibold text-gray-900">Save to participation history</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    After the event: adds every accepted debater (with team, "Winning team" and one-on-one wins) and every judge to their My History.
                    Saving again updates the same event.
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <label className="sr-only" htmlFor="history-event">Event name</label>
                    <input
                      id="history-event"
                      value={historyEvent ?? defaultHistoryEvent}
                      onChange={e => setHistoryEvent(e.target.value)}
                      className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                    <button onClick={saveHistory} disabled={busy || !data.roster.length}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-panel-600 px-4 py-2 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-50">
                      <History className="h-4 w-4" /> Save to history
                    </button>
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
}
