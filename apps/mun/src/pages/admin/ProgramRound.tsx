import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Loader2, Lock, Plus, Trash2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useAdminRole } from '@/hooks/useAdminRole';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { reloadContent, useContent } from '@/content/store';
import {
  countRoundApplications, deleteRound, fetchCurrentRound, setVibeStatus, startRound, updateRound,
  type ProgramProject, type ProgramRound, type Question, type QuestionType,
  errorMessage,
} from '@/lib/program';
import { PROGRAMS } from '@/lib/program';
import { cleanQuestions, formatWhen, fromLocalInput, newQuestionId, questionProblem, roundState, toLocalInput } from '@/lib/programRules';

const TYPES: { value: QuestionType; label: string }[] = [
  { value: 'short', label: 'Short answer' },
  { value: 'long', label: 'Paragraph' },
  { value: 'choice', label: 'One choice' },
];

const VIBE_STATUSES = [
  { value: 'coming_soon', label: 'Coming soon', hint: 'Main button: Telegram' },
  { value: 'open', label: 'Registration open', hint: 'Main button: Register' },
  { value: 'finished', label: 'Finished', hint: 'Thank-you message' },
] as const;

const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';

/**
 * Admin → Vibe Turon / Turon Research → Round. Owner and lead: dates, the
 * questions (locked once anyone has applied), team size (Vibe) and the Vibe
 * site status. Owners also start a new round.
 */
export default function ProgramRoundSettings({ project }: { project: ProgramProject }) {
  const { toast } = useToast();
  const { isOwner } = useAdminRole();
  const program = PROGRAMS[project];
  const vibe = useContent('vibe');
  const [round, setRound] = useState<ProgramRound | null>(null);
  const [applied, setApplied] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const [teamMax, setTeamMax] = useState(4);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTeamMax, setNewTeamMax] = useState(4);
  const [starting, setStarting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const r = await fetchCurrentRound(project);
      setRound(r);
      if (r) {
        setOpens(toLocalInput(r.opens_at));
        setCloses(toLocalInput(r.closes_at));
        setTeamMax(r.team_max);
        setQuestions(r.questions);
        setNewTeamMax(r.team_max);
        setApplied(await countRoundApplications(r.id));
      }
      setDirty(false);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [project]);

  useEffect(() => { load(); }, [load]);

  const locked = (applied ?? 0) > 0;
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };
  const setQ = (i: number, fields: Partial<Question>) => { setQuestions(qs => qs.map((q, j) => (j === i ? { ...q, ...fields } : q))); setDirty(true); };
  const moveQ = (i: number, d: -1 | 1) => {
    setQuestions(qs => {
      const next = [...qs];
      const j = i + d;
      if (j < 0 || j >= next.length) return qs;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
  };
  const addQ = () => { setQuestions(qs => [...qs, { id: newQuestionId(), label: '', type: 'long', required: true }]); setDirty(true); };
  const removeQ = async (i: number) => {
    if (questions[i].label && !(await confirmAction(`Remove "${questions[i].label}"?`, { title: 'Remove question', confirmLabel: 'Remove', danger: true }))) return;
    setQuestions(qs => qs.filter((_, j) => j !== i));
    setDirty(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!round) return;
    const opensIso = fromLocalInput(opens);
    const closesIso = fromLocalInput(closes);
    if (opensIso && closesIso && Date.parse(closesIso) <= Date.parse(opensIso)) {
      toast({ title: 'Check the dates', description: 'The closing date must be after the opening date.', variant: 'destructive' });
      return;
    }
    const problem = locked ? null : questionProblem(questions);
    if (problem) { toast({ title: 'Check the questions', description: problem, variant: 'destructive' }); return; }
    setSaving(true);
    try {
      await updateRound(round.id, { opens_at: opensIso, closes_at: closesIso, questions: locked ? null : cleanQuestions(questions), team_max: project !== 'vibe' ? 1 : teamMax });
      toast({ title: 'Round saved' });
      await load();
    } catch (err) {
      toast({ title: 'Could not save', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (status: typeof VIBE_STATUSES[number]['value']) => {
    setStatusBusy(true);
    try {
      await setVibeStatus(status);
      await reloadContent();
      toast({ title: `Vibe Turon site: ${status === 'open' && !vibe.registration_url ? 'Follow the dates' : VIBE_STATUSES.find(s => s.value === status)?.label}` });
    } catch (err) {
      toast({ title: 'Could not change the status', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setStatusBusy(false);
    }
  };

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    if (!(await confirmAction(
      `Start "${newName.trim()}"? It becomes the current round with the same questions (or the basic ones) and no dates, so the form stays closed until you set them. Earlier applications stay in their round.`,
      { title: 'Start a new round', confirmLabel: 'Start round' },
    ))) return;
    setStarting(true);
    try {
      await startRound(project, newName, project !== 'vibe' ? 1 : newTeamMax);
      setNewName('');
      toast({ title: 'New round started', description: 'Set its dates to open applications.' });
      await load();
    } catch (err) {
      toast({ title: 'Could not start the round', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setStarting(false);
    }
  };

  const remove = async () => {
    if (!round) return;
    const apps = applied ? ` and its ${applied} ${applied === 1 ? 'application' : 'applications'}` : '';
    if (!(await confirmAction(
      `Delete "${round.name}"${apps}? This can't be undone.`,
      { title: 'Delete this round', confirmLabel: 'Delete round', danger: true },
    ))) return;
    setDeleting(true);
    try {
      await deleteRound(round.id);
      toast({ title: 'Round deleted' });
      setDirty(false);
      await load();
    } catch (err) {
      toast({ title: 'Could not delete the round', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  };

  const state = roundState(round);
  const stateText = !round ? '' : state === 'open' ? `Open now, until ${formatWhen(round.closes_at)}`
    : state === 'upcoming' ? `Opens ${formatWhen(round.opens_at)}` : state === 'closed' ? `Closed since ${formatWhen(round.closes_at)}` : 'Closed: set both dates to open it';
  const stateTone = state === 'open' ? 'bg-green-100 text-green-800' : state === 'upcoming' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-700';

  return (
    <AdminLayout title={`${program.name} round`}>
      <div className="max-w-3xl space-y-6">
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : loadError ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Could not load the round: {loadError}</div>
        ) : !round ? (
          <div className="rounded-lg border bg-white p-6 text-sm text-gray-600">No round yet. {isOwner ? 'Start one below: it comes with the basic questions, ready to edit.' : 'An owner starts the first round.'}</div>
        ) : (
          <form onSubmit={save} className="space-y-6">
            <section className="rounded-lg border bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">{round.name}</h2>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${stateTone}`}>{stateText}</span>
                </div>
                <a href={program.apply} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                  <ExternalLink className="h-4 w-4" /> Open form
                </a>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block font-medium text-gray-700">Applications open</span>
                  <input type="datetime-local" value={opens} onChange={e => edit(setOpens)(e.target.value)} className={input} />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium text-gray-700">Applications close</span>
                  <input type="datetime-local" value={closes} onChange={e => edit(setCloses)(e.target.value)} className={input} />
                </label>
                {project === 'vibe' && (
                  <label className="text-sm">
                    <span className="mb-1 block font-medium text-gray-700">Largest team</span>
                    <select value={teamMax} onChange={e => edit(setTeamMax)(Number(e.target.value))} className={input}>
                      {Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n === 1 ? '1 (individuals only)' : `${n} people`}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <p className="mt-3 text-xs text-gray-500">Times are in your computer's time zone. The form takes applications only between these two dates, and people can change their application until it closes.</p>
            </section>

            <section className="rounded-lg border bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-gray-900">Questions</h2>
                {!locked && <button type="button" onClick={addQ} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"><Plus className="h-4 w-4" /> Add question</button>}
              </div>
              <p className="mt-1 text-sm text-gray-500">
                Name, email, phone, Telegram, school, grade and city are always asked{project === 'vibe' ? ', and so is the team name' : ''}.
              </p>
              {locked && (
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  {applied} {applied === 1 ? 'application uses' : 'applications use'} these questions, so they can't change in this round. An owner can start a new round to change them.
                </p>
              )}
              <ol className="mt-4 space-y-3">
                {questions.map((q, i) => (
                  <li key={q.id} className="rounded-lg border border-gray-200 p-3">
                    {locked ? (
                      <div className="text-sm">
                        <p className="font-medium text-gray-900">{i + 1}. {q.label}{q.required && <span className="text-red-600"> *</span>}</p>
                        {q.help && <p className="text-xs text-gray-500">{q.help}</p>}
                        <p className="mt-1 text-xs text-gray-500">{TYPES.find(x => x.value === q.type)?.label}{q.type === 'choice' && q.options?.length ? `: ${q.options.join(' / ')}` : ''}</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start gap-2">
                          <span className="pt-2 text-sm font-medium text-gray-400">{i + 1}.</span>
                          <label className="min-w-0 flex-1 text-sm">
                            <span className="sr-only">Question {i + 1}</span>
                            <input value={q.label} onChange={e => setQ(i, { label: e.target.value })} placeholder="Question" className={input} />
                          </label>
                          <div className="flex w-full shrink-0 items-center justify-end sm:w-auto">
                            <button type="button" onClick={() => moveQ(i, -1)} disabled={i === 0} aria-label={`Move question ${i + 1} up`} className="rounded p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                            <button type="button" onClick={() => moveQ(i, 1)} disabled={i === questions.length - 1} aria-label={`Move question ${i + 1} down`} className="rounded p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                            <button type="button" onClick={() => removeQ(i)} aria-label={`Remove question ${i + 1}`} className="rounded p-1.5 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:pl-6">
                          <input value={q.help ?? ''} onChange={e => setQ(i, { help: e.target.value })} placeholder="Help text (optional)" aria-label={`Help text for question ${i + 1}`} className={input} />
                          <select value={q.type} onChange={e => setQ(i, { type: e.target.value as QuestionType })} aria-label={`Answer type for question ${i + 1}`} className={`${input} sm:w-40`}>
                            {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                          </select>
                          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                            <input type="checkbox" checked={q.required} onChange={e => setQ(i, { required: e.target.checked })} /> Required
                          </label>
                        </div>
                        {q.type === 'choice' && (
                          <label className="block text-sm sm:pl-6">
                            <span className="mb-1 block text-xs text-gray-500">Choices, one per line</span>
                            <textarea rows={3} value={(q.options ?? []).join('\n')} onChange={e => setQ(i, { options: e.target.value.split('\n') })} className={input} />
                          </label>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {questions.length === 0 && <p className="mt-3 text-sm text-gray-500">No extra questions.</p>}
            </section>

            <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-gray-200 bg-white/95 px-4 py-3 sm:mx-0 sm:rounded-lg sm:border">
              {dirty && <span className="text-sm text-gray-500">Unsaved changes</span>}
              <button type="submit" disabled={saving || !dirty} className="inline-flex items-center gap-2 rounded-lg bg-panel-600 px-4 py-2 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-50">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save round
              </button>
            </div>
          </form>
        )}

        {project === 'vibe' && (
          <section className="rounded-lg border bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Vibe Turon site</h2>
            <p className="mt-1 text-sm text-gray-500">What the landing page at {PROGRAMS.vibe.site.replace('https://', '')} shows.</p>
            {(() => {
              // Built-in form: the landing follows the round's dates (VibeLanding useVibeState),
              // so only "Finished" is a separate choice. With an outside link, all three apply.
              const builtIn = !vibe.registration_url;
              const options = builtIn
                ? [
                    { value: 'open' as const, label: 'Follow the dates', hint: state === 'open' ? 'Now: Register button (applications are open)' : 'Now: Telegram button (applications are not open)', on: vibe.status !== 'finished' },
                    { value: 'finished' as const, label: 'Finished', hint: 'Thank-you message', on: vibe.status === 'finished' },
                  ]
                : VIBE_STATUSES.map(o => ({ ...o, on: vibe.status === o.value }));
              return (
                <div className={`mt-4 grid gap-2 ${builtIn ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`} role="radiogroup" aria-label="Site status">
                  {options.map(o => (
                    <button key={o.value} type="button" role="radio" aria-checked={o.on} disabled={statusBusy} onClick={() => !o.on && changeStatus(o.value)}
                      className={`rounded-lg border p-3 text-left text-sm transition-colors disabled:opacity-60 ${o.on ? 'border-panel-500 bg-panel-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                      <span className="block font-medium text-gray-900">{o.label}</span>
                      <span className="block text-xs text-gray-500">{o.hint}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
          </section>
        )}

        {isOwner && (
          <form onSubmit={start} className="rounded-lg border bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Start a new round</h2>
            <p className="mt-1 text-sm text-gray-500">For the next edition. The current round and its applications are kept; the new one starts with the same questions (the basic questions if there are none) and no dates.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <label className="text-sm">
                <span className="mb-1 block font-medium text-gray-700">Name</span>
                <input value={newName} onChange={e => setNewName(e.target.value)} placeholder={project === 'vibe' ? 'Vibe Turon 2028' : project === 'team' ? 'Join the team, autumn 2027' : 'Turon Research, second intake'} className={input} />
              </label>
              {project === 'vibe' && (
                <label className="text-sm">
                  <span className="mb-1 block font-medium text-gray-700">Largest team</span>
                  <select value={newTeamMax} onChange={e => setNewTeamMax(Number(e.target.value))} className={`${input} sm:w-32`}>
                    {Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              )}
              <button type="submit" disabled={starting || !newName.trim()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                {starting && <Loader2 className="h-4 w-4 animate-spin" />} Start round
              </button>
            </div>
          </form>
        )}

        {isOwner && round && (
          <section className="rounded-lg border border-red-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Delete this round</h2>
            <p className="mt-1 text-sm text-gray-500">
              Removes "{round.name}" with its questions, dates and {applied === null ? 'applications' : applied === 1 ? 'its 1 application' : `its ${applied} applications`}, for good.
              Use it for a test round or one started by mistake. An earlier round, if there is one, becomes current again.
            </p>
            <button type="button" onClick={remove} disabled={deleting} className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete round
            </button>
          </section>
        )}
      </div>
    </AdminLayout>
  );
}
