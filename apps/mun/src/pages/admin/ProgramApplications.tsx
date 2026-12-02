import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Download, ExternalLink, Loader2, Mail, Search, Users, X } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import StatTiles from '@/components/admin/StatTiles';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useAdminRole } from '@/hooks/useAdminRole';
import { adminPath } from '@/lib/adminPath';
import { datedFilename, downloadCsv } from '@/lib/csv';
import { partialResult, sendEmails, templates, wasDelivered, type SendResult } from '@/lib/email';
import {
  PROGRAMS, decideApplication, fetchRoundApplications, fetchRounds, markDecisionEmailed, saveAdminNote,
  type ProgramApplication, type ProgramProject, type ProgramRound, type ProgramStatus,
  errorMessage,
} from '@/lib/program';
import { STATUS_LABELS, applicationsCsvRows, formatWhen, matchAnswers, roundState } from '@/lib/programRules';

const STATUSES: ProgramStatus[] = ['pending', 'accepted', 'waitlisted', 'rejected'];
const TONE: Record<ProgramStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  accepted: 'bg-green-100 text-green-800',
  waitlisted: 'bg-orange-100 text-orange-800',
  rejected: 'bg-red-100 text-red-800',
};
const DECIDED = ['accepted', 'waitlisted', 'rejected'] as const;

const captainOf = (a: ProgramApplication) => a.program_members?.find(m => m.is_captain) ?? a.program_members?.[0];
const titleOf = (a: ProgramApplication, teams: boolean) => (teams ? a.team_name || captainOf(a)?.full_name : captainOf(a)?.full_name) || 'Unnamed';

/**
 * Admin → Vibe Turon / Turon Research → Applications. Owner, lead and
 * reviewer of the project read everything and decide (accept / waitlist /
 * reject, no scoring). CSV export and decision emails are owner-only.
 */
export default function ProgramApplications({ project }: { project: ProgramProject }) {
  const { toast } = useToast();
  const { isOwner } = useAdminRole();
  const program = PROGRAMS[project];
  const [rounds, setRounds] = useState<ProgramRound[]>([]);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [apps, setApps] = useState<ProgramApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProgramStatus | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const round = rounds.find(r => r.id === roundId) ?? null;
  const teams = project === 'vibe' && (round?.team_max ?? 1) > 1;

  const loadApps = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      setApps(await fetchRoundApplications(id));
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const list = await fetchRounds(project);
        setRounds(list);
        const current = list.find(r => r.is_current) ?? list[0];
        setRoundId(current?.id ?? null);
        if (!current) setLoading(false);
      } catch (err) {
        setLoadError(errorMessage(err));
        setLoading(false);
      }
    })();
  }, [project]);

  useEffect(() => { if (roundId) loadApps(roundId); }, [roundId, loadApps]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: apps.length };
    STATUSES.forEach(s => { c[s] = apps.filter(a => a.status === s).length; });
    return c;
  }, [apps]);
  const people = apps.reduce((n, a) => n + (a.program_members?.length ?? 0), 0);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter(a =>
      (statusFilter === 'all' || a.status === statusFilter) &&
      (!q || [a.team_name, ...(a.program_members ?? []).flatMap(m => [m.full_name, m.email, m.school, m.city, m.phone, m.telegram])]
        .some(v => (v || '').toLowerCase().includes(q))),
    );
  }, [apps, search, statusFilter]);

  const open = apps.find(a => a.id === openId) ?? null;
  const patch = (id: string, fields: Partial<ProgramApplication>) => setApps(prev => prev.map(a => (a.id === id ? { ...a, ...fields } : a)));

  const decide = async (a: ProgramApplication, status: ProgramStatus) => {
    if (a.status === status) return;
    setBusy(status);
    try {
      await decideApplication(a.id, status);
      // A changed decision can be emailed again (the RPC clears decision_emailed_at too).
      patch(a.id, { status, decided_at: new Date().toISOString(), decision_emailed_at: null });
      toast({ title: `${titleOf(a, teams)}: ${STATUS_LABELS[status].toLowerCase()}` });
    } catch (err) {
      toast({ title: 'Could not save the decision', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const saveNote = async (a: ProgramApplication, note: string) => {
    if ((a.admin_notes ?? '') === note) return;
    try {
      await saveAdminNote(a.id, note);
      patch(a.id, { admin_notes: note.trim() || null });
      toast({ title: 'Note saved' });
    } catch (err) {
      toast({ title: 'Could not save the note', description: errorMessage(err), variant: 'destructive' });
    }
  };

  const exportCsv = () => {
    if (!round) return;
    downloadCsv(datedFilename(`${project}-applications`), applicationsCsvRows(shown, round.questions, teams));
  };

  // Decision emails (owners): everyone decided and not told yet, every team member.
  const untold = apps.filter(a => (DECIDED as readonly string[]).includes(a.status) && !a.decision_emailed_at);
  const sendDecisions = async () => {
    const recipients = untold.flatMap(a => (a.program_members ?? []).filter(m => m.email).map(m => ({ a, m })));
    if (!recipients.length) return;
    const by = DECIDED.map(s => ({ s, n: untold.filter(a => a.status === s).length })).filter(x => x.n).map(x => `${x.n} ${x.s}`).join(', ');
    if (!(await confirmAction(`Email ${recipients.length} ${recipients.length === 1 ? 'person' : 'people'} their result (${teams ? 'teams: ' : ''}${by})?`, { title: 'Send decision emails', confirmLabel: 'Send' }))) return;
    setBusy('email');
    let result: SendResult;
    let failure: string | null = null;
    try {
      result = await sendEmails(recipients.map(({ a, m }) => templates.programDecision({
        to: m.email!, name: m.full_name, status: a.status as typeof DECIDED[number], program: program.name,
        siteUrl: program.site, applyUrl: program.apply, team: teams ? a.team_name : null,
      })), 'program_decision');
    } catch (err) {
      result = partialResult(err);
      failure = errorMessage(err);
    }
    // An application counts as told once every member with an email got it.
    const told = untold.filter(a => (a.program_members ?? []).filter(m => m.email).every(m => wasDelivered(result, m.email))).map(a => a.id);
    if (told.length) {
      try {
        await markDecisionEmailed(told);
        const now = new Date().toISOString();
        setApps(prev => prev.map(a => (told.includes(a.id) ? { ...a, decision_emailed_at: now } : a)));
      } catch (err) {
        toast({ title: `Sent, but couldn't record it`, description: `${errorMessage(err)}. These people may be emailed again.`, variant: 'destructive' });
      }
    }
    if (failure) toast({ title: 'Email stopped', description: `${failure}. ${result.sent} sent; try again for the rest.`, variant: 'destructive' });
    else toast({ title: `Sent ${result.sent} decision email${result.sent === 1 ? '' : 's'}` });
    setBusy(null);
  };

  const state = roundState(round);
  const stateLine = !round ? '' : state === 'open' ? `Open until ${formatWhen(round.closes_at)}`
    : state === 'upcoming' ? `Opens ${formatWhen(round.opens_at)}` : state === 'closed' ? `Closed ${formatWhen(round.closes_at)}` : 'Dates not set';

  return (
    <AdminLayout title={`${program.name} applications`}>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            {rounds.length > 1 ? (
              <select aria-label="Round" value={roundId ?? ''} onChange={e => { setRoundId(e.target.value); setOpenId(null); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium">
                {rounds.map(r => <option key={r.id} value={r.id}>{r.name}{r.is_current ? ' (current)' : ''}</option>)}
              </select>
            ) : round && <p className="font-medium text-gray-900">{round.name}</p>}
            {round && <p className="text-sm text-gray-500">{stateLine} · applications at {program.apply.replace('https://', '')}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={program.apply} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
              <ExternalLink className="h-4 w-4" /> Open form
            </a>
            {isOwner && (
              <button onClick={exportCsv} disabled={shown.length === 0} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40">
                <Download className="h-4 w-4" /> Export CSV
              </button>
            )}
          </div>
        </div>

        {!loading && !loadError && !round ? (
          <div className="rounded-lg border bg-white p-6 text-sm text-gray-600">
            No round yet. {isOwner ? <>Start one in <Link to={adminPath(`/${project}/round`)} className="font-medium text-panel-700 hover:underline">Round</Link>.</> : 'An owner starts the first round.'}
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Could not load applications: {loadError}</div>
        ) : (
          <>
            <StatTiles items={[
              { label: teams ? 'Teams' : 'Applications', value: counts.all },
              ...(teams ? [{ label: 'People', value: people }] : []),
              { label: 'Pending', value: counts.pending },
              { label: 'Accepted', value: counts.accepted },
              { label: 'Waitlisted', value: counts.waitlisted },
            ]} />

            {isOwner && untold.length > 0 && (
              <div className="flex flex-col gap-3 rounded-lg border border-panel-200 bg-panel-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-panel-900">
                  <p className="font-semibold">{untold.length} {teams ? (untold.length === 1 ? "team hasn't" : "teams haven't") : (untold.length === 1 ? "person hasn't" : "people haven't")} been told their result</p>
                  <p className="text-panel-800">{DECIDED.map(s => ({ s, n: untold.filter(a => a.status === s).length })).filter(x => x.n).map(x => `${x.n} ${STATUS_LABELS[x.s].toLowerCase()}`).join(' · ')}</p>
                </div>
                <button onClick={sendDecisions} disabled={busy !== null} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-panel-600 px-4 py-2 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-50">
                  {busy === 'email' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Email their results
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {(['all', ...STATUSES] as const).map(s => (
                <button key={s} onClick={() => setStatusFilter(s)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ${statusFilter === s ? 'bg-panel-600 text-white' : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
                  {s === 'all' ? 'All' : STATUS_LABELS[s]} <span className="opacity-70">({counts[s] ?? 0})</span>
                </button>
              ))}
            </div>

            <div className="relative max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input aria-label="Search applications" value={search} onChange={e => setSearch(e.target.value)} placeholder={teams ? 'Search team, name, email, school…' : 'Search name, email, school…'} className="w-full rounded-lg border border-gray-300 py-2 pl-10 pr-4" />
            </div>

            <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
              {loading ? (
                <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
              ) : shown.length === 0 ? (
                <p className="py-12 text-center text-gray-500">{apps.length === 0 ? 'No applications yet.' : 'Nothing matches.'}</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {shown.map(a => {
                    const c = captainOf(a);
                    return (
                      <li key={a.id}>
                        <button onClick={() => setOpenId(a.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 ${openId === a.id ? 'bg-gray-50' : ''}`}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-gray-900">{titleOf(a, teams)}</span>
                            <span className="block truncate text-xs text-gray-500">
                              {teams ? `${c?.full_name ?? ''} · ${a.program_members?.length ?? 0} ${(a.program_members?.length ?? 0) === 1 ? 'person' : 'people'}` : [project === 'team' ? a.answers?.role : null, c?.school, c?.grade, c?.city].filter(Boolean).join(' · ') || c?.email}
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-xs text-gray-500 sm:block">{new Date(a.created_at).toLocaleDateString('en-GB')}</span>
                          {a.decision_emailed_at && <span title="Result emailed"><CheckCircle2 className="h-4 w-4 shrink-0 text-gray-400" aria-label="Result emailed" /></span>}
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[a.status]}`}>{STATUS_LABELS[a.status]}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      {open && round && (
        <DetailPanel
          key={open.id}
          app={open}
          round={round}
          teams={teams}
          busy={busy}
          onClose={() => setOpenId(null)}
          onDecide={s => decide(open, s)}
          onNote={n => saveNote(open, n)}
        />
      )}
    </AdminLayout>
  );
}

function DetailPanel({ app, round, teams, busy, onClose, onDecide, onNote }: {
  app: ProgramApplication; round: ProgramRound; teams: boolean; busy: string | null;
  onClose: () => void; onDecide: (s: ProgramStatus) => void; onNote: (n: string) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const answers = matchAnswers(round.questions, app.answers ?? {});
  const members = app.program_members ?? [];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/30" />
      <aside role="dialog" aria-modal="true" aria-labelledby="app-title" className="admin-chrome relative flex h-full w-full max-w-xl flex-col bg-white shadow-xl">
        <header className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="app-title" className="truncate text-lg font-semibold text-gray-900">{titleOf(app, teams)}</h2>
            <p className="text-xs text-gray-500">
              Applied {new Date(app.created_at).toLocaleString('en-GB')}
              {app.decided_at && app.status !== 'pending' ? ` · decided ${new Date(app.decided_at).toLocaleDateString('en-GB')}${app.decided_by ? ` by ${app.decided_by}` : ''}` : ''}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X className="h-5 w-5" /></button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900"><Users className="h-4 w-4 text-gray-400" /> {teams ? `Team (${members.length}/${round.team_max})` : 'Applicant'}</h3>
            <ul className="space-y-3">
              {members.map(m => (
                <li key={m.id} className="rounded-lg border border-gray-200 p-3 text-sm">
                  <p className="font-medium text-gray-900">{m.full_name}{teams && m.is_captain && <span className="ml-2 rounded bg-panel-50 px-1.5 py-0.5 text-xs font-semibold text-panel-700">Captain</span>}</p>
                  <dl className="mt-1 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                    {([['Email', m.email], ['Phone', m.phone], ['Telegram', m.telegram], ['School', m.school], ['Grade', m.grade], ['City', m.city]] as [string, string | undefined][])
                      .filter(([, v]) => v).map(([k, v]) => (
                        <div key={k} className="min-w-0"><dt className="inline text-gray-500">{k}: </dt><dd className="inline break-words text-gray-800">{v}</dd></div>
                      ))}
                  </dl>
                </li>
              ))}
            </ul>
          </section>

          {answers.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Answers</h3>
              <dl className="space-y-3 text-sm">
                {answers.map(x => (
                  <div key={x.label}>
                    <dt className="text-xs text-gray-500">{x.label}</dt>
                    <dd className="mt-0.5 whitespace-pre-line break-words text-gray-900">{x.value || <span className="text-gray-400">No answer</span>}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <label className="block text-sm">
            <span className="text-xs text-gray-500">Internal note (only admins see this)</span>
            <textarea defaultValue={app.admin_notes ?? ''} onBlur={e => onNote(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
          </label>
        </div>

        <footer className="border-t border-gray-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            {([['accepted', 'Accept', 'bg-green-600 hover:bg-green-700 text-white'], ['waitlisted', 'Waitlist', 'bg-orange-500 hover:bg-orange-600 text-white'], ['rejected', 'Reject', 'bg-red-600 hover:bg-red-700 text-white']] as const).map(([s, label, tone]) => (
              <button key={s} onClick={() => onDecide(s)} disabled={busy !== null || app.status === s} aria-pressed={app.status === s}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-default ${app.status === s ? 'ring-2 ring-offset-1 ring-gray-400' : ''} ${tone} disabled:opacity-60`}>
                {busy === s && <Loader2 className="h-4 w-4 animate-spin" />} {label}
              </button>
            ))}
            {app.status !== 'pending' && (
              <button onClick={() => onDecide('pending')} disabled={busy !== null} className="ml-auto text-sm text-gray-500 hover:text-gray-800 hover:underline">Back to pending</button>
            )}
          </div>
          <p className="mt-2 text-xs text-gray-500">Now: {STATUS_LABELS[app.status]}{app.decision_emailed_at ? ' · result emailed' : ''}</p>
        </footer>
      </aside>
    </div>
  );
}
