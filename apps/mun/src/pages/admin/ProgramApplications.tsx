import { useBackCloses } from '@/hooks/useBackCloses';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronUp, Copy, Download, ExternalLink, Loader2, Mail, Phone, Search, Send, Users, X } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { StudentSteps } from '@/components/admin/ResearchAdmin';
import StatTiles from '@/components/admin/StatTiles';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { changedMeanwhile, changedMessage } from '@/lib/changedMeanwhile';
import { useToast } from '@/hooks/use-toast';
import { useAdminRole } from '@/hooks/useAdminRole';
import { adminPath } from '@/lib/adminPath';
import { datedFilename, downloadCsv } from '@/lib/csv';
import { buildEmail, loadEmailTexts, partialResult, sendEmails, wasDelivered, type SendResult } from '@/lib/email';
import {
  PROGRAMS, decideApplication, fetchRoundApplications, fetchRounds, markDecisionEmailed, saveAdminNote,
  type ProgramApplication, type ProgramProject, type ProgramRound, type ProgramStatus,
  errorMessage,
} from '@/lib/program';
import { STATUS_LABELS, applicationsCsvRows, formatWhen, matchAnswers, roundState } from '@/lib/programRules';
import LoadFailed from '@/components/LoadFailed';

const STATUSES: ProgramStatus[] = ['pending', 'accepted', 'waitlisted', 'rejected'];
const DECIDED = ['accepted', 'waitlisted', 'rejected'] as const;
/** Status as a dot + word in lists (calmer than a filled pill). */
const DOT: Record<ProgramStatus, string> = {
  pending: 'bg-amber-500', accepted: 'bg-green-600', waitlisted: 'bg-orange-500', rejected: 'bg-gray-400',
};
const DECISIONS = [
  { s: 'accepted', label: 'Accept', key: 'a', on: 'bg-green-600 text-white border-green-600' },
  { s: 'waitlisted', label: 'Waitlist', key: 'w', on: 'bg-orange-500 text-white border-orange-500' },
  { s: 'rejected', label: 'Reject', key: 'r', on: 'bg-gray-700 text-white border-gray-700' },
] as const;
const AUTO_NEXT_KEY = 'program-apps-auto-next';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const telegramUrl = (v: string) => (/^@?[A-Za-z0-9_]{4,32}$/.test(v.trim()) ? `https://t.me/${v.trim().replace(/^@/, '')}` : null);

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
  const [choice, setChoice] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [autoNext, setAutoNext] = useState(() => { try { return localStorage.getItem(AUTO_NEXT_KEY) !== '0'; } catch { return true; } });
  const toggleAutoNext = (v: boolean) => { setAutoNext(v); try { localStorage.setItem(AUTO_NEXT_KEY, v ? '1' : '0'); } catch { /* not kept */ } };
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

  // The form's first one-choice question (on team.turon.one: the role) becomes a filter and a column.
  const choiceQ = tagQuestion(round);
  const choiceOf = (a: ProgramApplication) => (choiceQ ? a.answers?.[choiceQ.id] ?? '' : '');
  const choiceCounts = useMemo(() => {
    const c: Record<string, number> = {};
    if (choiceQ) apps.forEach(a => { const v = a.answers?.[choiceQ.id]; if (v) c[v] = (c[v] ?? 0) + 1; });
    return c;
  }, [apps, choiceQ]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = apps.filter(a =>
      (statusFilter === 'all' || a.status === statusFilter) &&
      (!choice || (choiceQ && a.answers?.[choiceQ.id] === choice)) &&
      (!q || [a.team_name, ...Object.values(a.answers ?? {}), ...(a.program_members ?? []).flatMap(m => [m.full_name, m.email, m.school, m.city, m.phone, m.telegram])]
        .some(v => (v || '').toLowerCase().includes(q))),
    );
    return list.sort((x, y) => (sort === 'newest' ? -1 : 1) * x.created_at.localeCompare(y.created_at));
  }, [apps, search, statusFilter, choice, choiceQ, sort]);
  const openIndex = shown.findIndex(a => a.id === openId);
  const firstPending = shown.find(a => a.status === 'pending') ?? null;

  const open = apps.find(a => a.id === openId) ?? null;
  const patch = (id: string, fields: Partial<ProgramApplication>) => setApps(prev => prev.map(a => (a.id === id ? { ...a, ...fields } : a)));

  const decide = async (a: ProgramApplication, status: ProgramStatus) => {
    if (a.status === status || busy) return;
    setBusy(status);
    // Next pending one after this, in the order on screen (for "go to the next").
    const i = shown.findIndex(x => x.id === a.id);
    const next = [...shown.slice(i + 1), ...shown.slice(0, Math.max(i, 0))].find(x => x.status === 'pending' && x.id !== a.id);
    try {
      const changed = await changedMeanwhile('program_applications', [a]);
      if (changed.length) {
        patch(a.id, { status: changed[0].status as ProgramStatus });
        toast({ ...changedMessage(changed), variant: 'destructive' });
        return;
      }
      await decideApplication(a.id, status);
      // A changed decision can be emailed again (the RPC clears decision_emailed_at too).
      patch(a.id, { status, decided_at: new Date().toISOString(), decision_emailed_at: null });
      toast({ title: `${titleOf(a, teams)}: ${STATUS_LABELS[status].toLowerCase()}` });
      if (autoNext && status !== 'pending' && next) setOpenId(next.id);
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
      const texts = await loadEmailTexts();
      result = await sendEmails(recipients.map(({ a, m }) => buildEmail(`${project}_${a.status as typeof DECIDED[number]}`, m.email!, {
        name: m.full_name, you: teams && a.team_name ? `your team, ${a.team_name},` : 'you',
      }, texts)), 'program_decision');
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
          <LoadFailed what="the applications" onRetry={roundId ? () => loadApps(roundId) : undefined} />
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

            <div className="space-y-3">
              {firstPending && (
                <button onClick={() => setOpenId(firstPending.id)} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-panel-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-panel-700 sm:w-auto">
                  Review pending applications <span className="rounded-full bg-white/20 px-2 tabular-nums">{shown.filter(x => x.status === 'pending').length}</span>
                </button>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
                {(['all', ...STATUSES] as const).map(s => (
                  <button key={s} onClick={() => setStatusFilter(s)} aria-pressed={statusFilter === s}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${statusFilter === s ? 'bg-panel-600 text-white' : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
                    {s !== 'all' && <span aria-hidden className={`h-2 w-2 rounded-full ${DOT[s]}`} />}
                    {s === 'all' ? 'All' : STATUS_LABELS[s]} <span className="tabular-nums opacity-70">{counts[s] ?? 0}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
                  <input aria-label="Search applications" value={search} onChange={e => setSearch(e.target.value)} placeholder={teams ? 'Search team, name, email, school…' : 'Search name, email, school, answers…'} className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-10 pr-4 text-sm" />
                </div>
                {choiceQ && (
                  <select aria-label={choiceQ.label} value={choice} onChange={e => setChoice(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                    <option value="">{choiceQ.id === 'role' ? 'All roles' : 'Any answer'}</option>
                    {choiceQ.options!.map(o => <option key={o} value={o}>{o} ({choiceCounts[o] ?? 0})</option>)}
                  </select>
                )}
                <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value as 'newest' | 'oldest')} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                </select>
                {(search || choice || statusFilter !== 'all') && (
                  <button onClick={() => { setSearch(''); setChoice(''); setStatusFilter('all'); }} className="text-sm text-gray-500 hover:text-gray-800 hover:underline">Clear filters</button>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
              {loading ? (
                <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
              ) : shown.length === 0 ? (
                <p className="px-4 py-12 text-center text-gray-500">{apps.length === 0 ? 'No applications yet.' : 'Nothing matches these filters.'}</p>
              ) : (
                <>
                  <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_7rem_7.5rem] gap-4 border-b border-gray-200 bg-gray-50 px-4 py-2 text-xs font-medium text-gray-500 md:grid">
                    <span>{teams ? 'Team' : 'Applicant'}</span>
                    <span>{choiceQ ? (choiceQ.id === 'role' ? 'Role' : choiceQ.label) : ''}</span>
                    <span>Applied</span>
                    <span>Status</span>
                  </div>
                  <ul className="divide-y divide-gray-100">
                    {shown.map(a => {
                      const c = captainOf(a);
                      const sub = teams
                        ? `${c?.full_name ?? ''} · ${a.program_members?.length ?? 0} ${(a.program_members?.length ?? 0) === 1 ? 'person' : 'people'}`
                        : [c?.school, c?.grade, c?.city].filter(Boolean).join(' · ') || c?.email;
                      return (
                        <li key={a.id}>
                          <button onClick={() => setOpenId(a.id)} aria-current={openId === a.id ? 'true' : undefined}
                            className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-panel-500 md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_7rem_7.5rem] ${openId === a.id ? 'bg-panel-50' : ''}`}>
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-gray-900">{titleOf(a, teams)}</span>
                              <span className="block truncate text-xs text-gray-500">{sub}</span>
                            </span>
                            <span className="col-start-1 row-start-2 truncate text-sm text-gray-700 md:col-start-auto md:row-start-auto">{choiceOf(a)}</span>
                            <span className="hidden text-sm tabular-nums text-gray-500 md:block">{day(a.created_at)}</span>
                            <span className="col-start-2 row-span-2 row-start-1 inline-flex items-center gap-1.5 justify-self-end text-sm text-gray-800 md:col-start-auto md:row-span-1 md:row-start-auto md:justify-self-start">
                              <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[a.status]}`} />
                              {STATUS_LABELS[a.status]}
                              {a.decision_emailed_at && <span title="Result emailed"><CheckCircle2 className="h-3.5 w-3.5 text-gray-400" aria-label="result emailed" /></span>}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">{shown.length} of {apps.length} shown<span className="hidden md:inline"> · open one, then J / K to move, A / W / R to decide</span></p>
                </>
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
          position={openIndex >= 0 ? { index: openIndex, total: shown.length } : null}
          onPrev={openIndex > 0 ? () => setOpenId(shown[openIndex - 1].id) : undefined}
          onNext={openIndex >= 0 && openIndex < shown.length - 1 ? () => setOpenId(shown[openIndex + 1].id) : undefined}
          autoNext={autoNext}
          onAutoNext={toggleAutoNext}
          onClose={() => setOpenId(null)}
          onDecide={s => decide(open, s)}
          onNote={n => saveNote(open, n)}
        />
      )}
    </AdminLayout>
  );
}

function ContactLine({ icon: Icon, label, value, href }: { icon: typeof Mail; label: string; value: string; href?: string | null }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Icon className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
      <span className="sr-only">{label}: </span>
      {href
        ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="flex min-h-[44px] min-w-0 items-center text-sm text-panel-700 hover:underline"><span className="truncate">{value}</span></a>
        : <span className="block min-w-0 truncate text-sm leading-5 text-gray-800">{value}</span>}
      <button type="button" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`} className="ml-auto shrink-0 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
        {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

/** The one-choice question whose answer is shown as a tag (a role, say). Research's are plain yes/no questions, so none. */
const tagQuestion = (round: ProgramRound | null) =>
  (round?.project === 'research' ? null : round?.questions.find(q => q.type === 'choice' && (q.options?.length ?? 0) > 0) ?? null);

function DetailPanel({ app, round, teams, busy, position, onPrev, onNext, autoNext, onAutoNext, onClose, onDecide, onNote }: {
  app: ProgramApplication; round: ProgramRound; teams: boolean; busy: string | null;
  position: { index: number; total: number } | null; onPrev?: () => void; onNext?: () => void;
  autoNext: boolean; onAutoNext: (v: boolean) => void;
  onClose: () => void; onDecide: (s: ProgramStatus) => void; onNote: (n: string) => void;
}) {
  useBackCloses(onClose);
  // Keys: Esc close, J/K or arrows next/previous, A/W/R decide. Not while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
      const k = e.key.toLowerCase();
      if ((k === 'j' || e.key === 'ArrowDown') && onNext) { e.preventDefault(); onNext(); }
      else if ((k === 'k' || e.key === 'ArrowUp') && onPrev) { e.preventDefault(); onPrev(); }
      else { const d = DECISIONS.find(x => x.key === k); if (d) { e.preventDefault(); onDecide(d.s); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onNext, onPrev, onDecide]);

  const members = app.program_members ?? [];
  const choiceQ = tagQuestion(round);
  const choice = choiceQ ? app.answers?.[choiceQ.id] : '';
  // The choice (role) is shown as a tag in the header, so it isn't repeated here.
  const answers = matchAnswers(round.questions.filter(q => !(choice && q.id === choiceQ?.id)), app.answers ?? {}, round.questions);
  const kbd = 'ml-1.5 rounded border px-1 font-mono text-[10px] leading-4 opacity-70';
  // Each application opens at the top, with focus on its name (screen readers hear it).
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus({ preventScroll: true }); titleRef.current?.closest('.overflow-y-auto')?.scrollTo({ top: 0 }); }, [app.id]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="app-title" className="admin-canvas fixed inset-0 z-40 flex flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {/* Top bar: back, position, previous / next */}
      <div className="admin-chrome border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <button onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); onClose(); }} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-2 text-sm font-medium text-gray-700 hover:bg-gray-100">
            <ChevronLeft className="h-4 w-4" aria-hidden /> All applications <kbd className={`${kbd} hidden sm:inline`}>Esc</kbd>
          </button>
          <div className="flex items-center gap-1 text-sm text-gray-600">
            <button onClick={onPrev} disabled={!onPrev} aria-label="Previous application (K)" className="rounded-md p-2 hover:bg-gray-100 disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
            {position && <span className="min-w-[4.5rem] text-center tabular-nums">{position.index + 1} of {position.total}</span>}
            <button onClick={onNext} disabled={!onNext} aria-label="Next application (J)" className="rounded-md p-2 hover:bg-gray-100 disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
          </div>
        </div>
      </div>

      {/* The application, in one centred column */}
      <div className="flex-1 overflow-y-auto">
        <article className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
          <header>
            <h2 id="app-title" ref={titleRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-gray-900 focus:outline-none sm:text-3xl">{titleOf(app, teams)}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
              {choice && <span className="rounded-md bg-panel-50 px-2.5 py-1 font-medium text-panel-800">{choice}</span>}
              <span className="inline-flex items-center gap-1.5 text-gray-700"><span aria-hidden className={`h-2 w-2 rounded-full ${DOT[app.status]}`} />{STATUS_LABELS[app.status]}</span>
              <span className="text-gray-500">Applied {when(app.created_at)}</span>
            </div>
          </header>

          <section className="mt-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-gray-900"><Users className="h-4 w-4 text-gray-400" aria-hidden /> {teams ? `Team (${members.length}/${round.team_max})` : 'About the applicant'}</h3>
            <ul className="space-y-4">
              {members.map(m => (
                <li key={m.id} className={members.length > 1 ? 'border-t border-gray-100 pt-4 first:border-0 first:pt-0' : ''}>
                  {(teams || members.length > 1) && <p className="mb-1 font-medium text-gray-900">{m.full_name}{teams && m.is_captain && <span className="ml-2 rounded bg-panel-50 px-1.5 py-0.5 text-xs font-semibold text-panel-700">Captain</span>}</p>}
                  <div className="grid gap-x-6 sm:grid-cols-3">
                    {m.email && <ContactLine icon={Mail} label="Email" value={m.email} href={`mailto:${m.email}`} />}
                    {m.phone && <ContactLine icon={Phone} label="Phone" value={m.phone} href={`tel:${m.phone.replace(/[^\d+]/g, '')}`} />}
                    {m.telegram && <ContactLine icon={Send} label="Telegram" value={m.telegram} href={telegramUrl(m.telegram)} />}
                  </div>
                  <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                    {([['School', m.school], ['Grade', m.grade], ['City', m.city]] as [string, string | undefined][])
                      .filter(([, v]) => v).map(([k, v]) => (
                        <div key={k} className="min-w-0"><dt className="text-xs text-gray-500">{k}</dt><dd className="break-words text-gray-800">{v}</dd></div>
                      ))}
                  </dl>
                </li>
              ))}
            </ul>
          </section>

          {app.project === 'research' && app.status === 'accepted' && <StudentSteps applicationId={app.id} />}

          {answers.length > 0 && (
            <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <h3 className="text-sm font-semibold text-gray-900">Answers</h3>
              <dl className="mt-1 divide-y divide-gray-100">
                {answers.map(x => (
                  <div key={x.label} className="py-4 last:pb-0">
                    <dt className="text-sm font-medium text-gray-500">{x.label}</dt>
                    <dd className="mt-1.5 whitespace-pre-line break-words text-base leading-relaxed text-gray-900">{x.value || <span className="text-gray-400">No answer</span>}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <label className="mt-6 block">
            <span className="text-sm font-semibold text-gray-900">Internal note</span>
            <span className="ml-2 text-xs text-gray-500">Only admins see it. Saved when you click away.</span>
            <textarea defaultValue={app.admin_notes ?? ''} onBlur={e => onNote(e.target.value)} rows={3} placeholder="e.g. Strong writing, ask about availability in March" className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm" />
          </label>
        </article>
      </div>

      {/* Decision bar: always in reach */}
      <div className="admin-chrome border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Decision" className="grid w-full grid-cols-3 overflow-hidden rounded-lg border border-gray-300 sm:w-auto">
              {DECISIONS.map(({ s, label, key, on }, i) => (
                <button key={s} onClick={() => onDecide(s)} disabled={busy !== null} aria-pressed={app.status === s} aria-keyshortcuts={key.toUpperCase()}
                  className={`inline-flex min-h-[44px] items-center justify-center px-5 text-sm font-semibold transition-colors disabled:cursor-wait ${i > 0 ? 'border-l border-gray-300' : ''} ${app.status === s ? on : 'bg-white text-gray-800 hover:bg-gray-50'}`}>
                  {busy === s && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{label}<kbd className={`${kbd} hidden sm:inline`}>{key.toUpperCase()}</kbd>
                </button>
              ))}
            </div>
            {app.status !== 'pending' && (
              <button onClick={() => onDecide('pending')} disabled={busy !== null} className="text-sm text-gray-500 hover:text-gray-800 hover:underline">Undo</button>
            )}
            <label className="ml-auto inline-flex items-center gap-1.5 text-xs text-gray-600">
              <input type="checkbox" checked={autoNext} onChange={e => onAutoNext(e.target.checked)} className="accent-panel-600" />
              Next pending after deciding
            </label>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {app.status === 'pending' ? 'Not decided yet' : `${STATUS_LABELS[app.status]}${app.decided_at ? ` ${day(app.decided_at)}` : ''}${app.decided_by ? ` by ${app.decided_by}` : ''}`}
            {app.decision_emailed_at ? ' · result emailed' : app.status !== 'pending' ? ' · result not emailed yet' : ''}
            <span className="hidden sm:inline"> · J / K next and previous</span>
          </p>
        </div>
      </div>
    </div>
  );
}
