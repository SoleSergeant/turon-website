/** Turon Research's own parts of the shared admin pages (Round, Applications). */
import React, { useEffect, useState } from 'react';
import { ListChecks } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { errorMessage } from '@/lib/program';
import { fromTashkentInput, toTashkentInput } from '@/lib/programRules';
import { roundDetails, saveRoundDetails, studentChecklist, type StudentChecklist } from '@/lib/research';
import { tashkentDate } from '@/lib/tashkentTime';

const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';

/** Round page: what accepted students see on "My paper". */
export function AcceptedDetails({ roundId }: { roundId: string }) {
  const { toast } = useToast();
  const [group, setGroup] = useState('');
  const [by, setBy] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'failed'>('loading');
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  useEffect(() => {
    let on = true;
    setState('loading'); setDirty(false);
    roundDetails(roundId).then(d => { if (on) { setGroup(d.group_url ?? ''); setBy(toTashkentInput(d.confirm_by)); setState('ready'); } }, () => { if (on) setState('failed'); });
    return () => { on = false; };
  }, [roundId]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = group.trim();
    if (url && !/^https:\/\/t\.me\/\S+$/.test(url)) { toast({ title: 'Check the group link', description: 'It should start with https://t.me/', variant: 'destructive' }); return; }
    setState('saving');
    try {
      await saveRoundDetails(roundId, { group_url: url || null, confirm_by: fromTashkentInput(by) });
      setDirty(false);
      toast({ title: 'Saved for accepted students' });
    } catch (err) { toast({ title: 'Could not save', description: errorMessage(err), variant: 'destructive' }); }
    setState('ready');
  };

  return (
    <form onSubmit={save} className="rounded-lg border bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-gray-900">For accepted students</h2>
      <p className="mt-1 text-sm text-gray-500">Only people with a place see this, on their page.</p>
      {state === 'failed' ? <p role="alert" className="mt-3 text-sm text-red-700">Couldn't load this part. Reload the page to try again.</p> : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm"><span className="mb-1 block font-medium text-gray-700">Telegram group link</span>
              <input type="url" value={group} disabled={state === 'loading'} onChange={e => { setGroup(e.target.value); setDirty(true); }} placeholder="https://t.me/+…" className={input} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium text-gray-700">Confirm the place by</span>
              <input type="datetime-local" value={by} disabled={state === 'loading'} onChange={e => { setBy(e.target.value); setDirty(true); }} className={input} /></label>
          </div>
          <button type="submit" disabled={state !== 'ready'} className="mt-4 rounded-lg bg-[#013399] px-4 py-2 text-sm font-semibold text-white hover:bg-[#001644] disabled:opacity-60">{state === 'saving' ? 'Saving…' : 'Save for accepted students'}</button>
        </>
      )}
    </form>
  );
}

/** Application panel: how far an accepted student is. */
export function StudentSteps({ applicationId }: { applicationId: string }) {
  const [s, setS] = useState<StudentChecklist | null | 'failed'>(null);
  useEffect(() => {
    let on = true;
    setS(null);
    studentChecklist(applicationId).then(x => { if (on) setS(x); }, () => { if (on) setS('failed'); });
    return () => { on = false; };
  }, [applicationId]);
  if (!s) return null;
  const parent = s === 'failed' ? '' : s.parent_agreed_at ? `Yes, ${s.parent_name}, ${tashkentDate(s.parent_agreed_at)}`
    : s.parent_withdrawn_at ? `Taken back on ${tashkentDate(s.parent_withdrawn_at)}` : s.adult_at ? 'Not needed: says they are 18 or older' : 'Not yet';
  return (
    <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
      <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-gray-900"><ListChecks className="h-4 w-4 text-gray-400" aria-hidden /> Before week 1</h3>
      {s === 'failed' ? <p className="text-sm text-red-700">Couldn't load this.</p> : (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          {[['Took the place', s.committed_at ? tashkentDate(s.committed_at) : 'Not yet'], ['Parent’s permission', parent], ['Opened the group link', s.group_opened_at ? tashkentDate(s.group_opened_at) : 'Not yet']].map(([k, v]) => (
            <div key={k} className="min-w-0"><dt className="text-xs text-gray-500">{k}</dt><dd className="break-words text-gray-800">{v}</dd></div>
          ))}
        </dl>
      )}
    </section>
  );
}
