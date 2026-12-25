import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { useToast } from '@/hooks/use-toast';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { errorMessage, fetchCurrentRound } from '@/lib/program';
import { fromLocalInput, toLocalInput } from '@/lib/programRules';
import { listFiles, listSessions, saveFiles, saveSessions } from '@/lib/research';
import { WEEKS, scheduleProblem, type SchoolFile, type SchoolSession } from '@/lib/researchSchool';

const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';
const blank = (week: number): SchoolSession => ({ week, starts_at: null, place: null, join_url: null, recording_url: null, slides_url: null });
const tidy = (v: string | null) => v?.trim() || null;

/** Admin → Turon Research → School → Weeks and files: dates, links, recordings, and the starter pack. */
export default function ResearchWeeks() {
  const { toast } = useToast();
  const [round, setRound] = useState<string | null | undefined>();
  const [weeks, setWeeks] = useState<SchoolSession[]>([]);
  const [files, setFiles] = useState<SchoolFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useUnsavedChanges(dirty);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetchCurrentRound('research');
      if (r) {
        const [s, f] = await Promise.all([listSessions(r.id), listFiles(r.id)]);
        setWeeks(WEEKS.map((_, i) => s.find(x => x.week === i + 1) ?? blank(i + 1)));
        setFiles(f);
      }
      setRound(r?.id ?? null);
    } catch (err) { setError(errorMessage(err)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const edit = (week: number, p: Partial<SchoolSession>) => { setWeeks(w => w.map(x => (x.week === week ? { ...x, ...p } : x))); setDirty(true); };
  const editFile = (i: number, p: Partial<SchoolFile>) => { setFiles(f => f.map((x, n) => (n === i ? { ...x, ...p } : x))); setDirty(true); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!round) return;
    const w = weeks.map(x => ({ ...x, place: tidy(x.place), join_url: tidy(x.join_url), recording_url: tidy(x.recording_url), slides_url: tidy(x.slides_url) }));
    const f = files.map(x => ({ title: x.title.trim(), url: x.url.trim() })).filter(x => x.title || x.url);
    const problem = scheduleProblem(w, f);
    if (problem) { toast({ title: 'Check this first', description: problem, variant: 'destructive' }); return; }
    setBusy(true);
    try { await saveSessions(round, w); await saveFiles(round, f); setWeeks(w); setFiles(f); setDirty(false); toast({ title: 'Weeks and files saved' }); }
    catch (err) { toast({ title: 'Could not save', description: errorMessage(err), variant: 'destructive' }); }
    setBusy(false);
  };
  const link = (s: SchoolSession, k: 'join_url' | 'recording_url' | 'slides_url', label: string) => (
    <label className="text-sm"><span className="mb-1 block font-medium text-gray-700">{label}</span>
      <input type="url" value={s[k] ?? ''} onChange={e => edit(s.week, { [k]: e.target.value })} placeholder="https://" maxLength={500} className={input} /></label>
  );

  return (
    <AdminLayout title="Weeks and files">
      {error ? <p role="alert" className="text-sm text-red-700">{error} <button type="button" onClick={() => void load()} className="underline">Try again</button></p>
        : round === undefined ? <Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading" />
        : round === null ? <p className="rounded-lg border bg-white p-5 text-sm text-gray-600">There is no round yet. An owner starts one on the Round page.</p>
        : (
          <form onSubmit={save} className="space-y-6">
            <p className="max-w-2xl text-sm text-gray-600">Students with a place see this. A week begins when its session starts, and so does the part of the paper that belongs to it. Times are Tashkent time.</p>
            {weeks.map(s => (
              <fieldset key={s.week} className="rounded-lg border bg-white p-4 shadow-sm sm:p-5">
                <legend className="sr-only">Week {s.week}</legend>
                <h2 className="font-semibold text-gray-900">Week {s.week}: {WEEKS[s.week - 1]}</h2>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-sm"><span className="mb-1 block font-medium text-gray-700">Session starts</span>
                    <input type="datetime-local" value={toLocalInput(s.starts_at)} onChange={e => edit(s.week, { starts_at: fromLocalInput(e.target.value) })} className={input} /></label>
                  <label className="text-sm"><span className="mb-1 block font-medium text-gray-700">Place (empty = online)</span>
                    <input value={s.place ?? ''} onChange={e => edit(s.week, { place: e.target.value })} maxLength={200} className={input} /></label>
                  {link(s, 'join_url', 'Link to join')}{link(s, 'recording_url', 'Recording')}{link(s, 'slides_url', 'Slides')}
                </div>
              </fieldset>
            ))}
            <fieldset className="rounded-lg border bg-white p-4 shadow-sm sm:p-5">
              <legend className="sr-only">Starter pack</legend>
              <h2 className="font-semibold text-gray-900">Starter pack</h2>
              <p className="mt-1 text-sm text-gray-600">Links every student needs: the sample paper, the template, the survey results.</p>
              <ul className="mt-3 space-y-3">
                {files.map((f, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <input aria-label={`Name of file ${i + 1}`} placeholder="Name" value={f.title} maxLength={120} onChange={e => editFile(i, { title: e.target.value })} className={`${input} min-w-0 flex-1 basis-40`} />
                    <input aria-label={`Link of file ${i + 1}`} type="url" placeholder="https://" value={f.url} maxLength={500} onChange={e => editFile(i, { url: e.target.value })} className={`${input} min-w-0 flex-[2] basis-56`} />
                    <button type="button" aria-label={`Remove file ${i + 1}`} onClick={() => { setFiles(files.filter((_, n) => n !== i)); setDirty(true); }} className="rounded-lg p-2.5 text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
              {files.length < 12 && <button type="button" onClick={() => { setFiles([...files, { title: '', url: '' }]); setDirty(true); }} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#013399] underline"><Plus className="h-4 w-4" aria-hidden /> Add a link</button>}
            </fieldset>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#013399] px-4 py-2 text-sm font-semibold text-white hover:bg-[#001644] disabled:opacity-60">{busy ? 'Saving…' : 'Save weeks and files'}</button>
          </form>
        )}
    </AdminLayout>
  );
}
