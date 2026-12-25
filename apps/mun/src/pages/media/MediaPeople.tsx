import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useMedia } from '@/components/media/MediaGate';
import { Loaded, MediaPage, Problem, ui } from '@/components/media/MediaUi';
import { driveShare, fetchPeople, removePerson, savePerson, type Person } from '@/lib/media';
import { LEVELS, manages } from '@/lib/mediaRules';

type Draft = Pick<Person, 'email' | 'name' | 'level'> & { id: string | null };

/** The media team: who gets tasks, who gives them. Heads manage members, owners everyone. */
export default function MediaPeople() {
  const { level } = useMedia();
  const owner = level === 'owner';
  const cache = useQueryClient();
  const { toast } = useToast();
  const q = useQuery({ queryKey: ['media', 'people'], queryFn: fetchPeople, refetchOnMount: 'always', enabled: manages(level) });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [driveNote, setDriveNote] = useState('');
  if (!manages(level)) return <Navigate to="/tasks" replace />;

  // The Drive folder follows the list; when Google doesn't answer, say so and offer it again.
  const share = async () => {
    try {
      const { failed } = await driveShare();
      setDriveNote(failed.length ? `Google couldn’t give ${failed.join(', ')} access to the Drive folder: there’s no Google account with that email. They can still submit and download here, except large videos.` : '');
    } catch { setDriveNote('retry'); }
  };
  const run = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true); setError('');
    try { await job(); await cache.invalidateQueries({ queryKey: ['media'] }); setDraft(null); toast({ title: done }); await share(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const remove = async (p: Person) => {
    const tasks = p.open_tasks ? ` They still have ${p.open_tasks} open ${p.open_tasks === 1 ? 'task' : 'tasks'}: edit them to choose someone else.` : '';
    if (await confirmAction(`Remove ${p.name}? They can’t open media tasks or the Drive folder any more. Their finished work stays.${tasks}`, { confirmLabel: 'Remove', danger: true })) await run(() => removePerson(p.id), `${p.name} removed`);
  };

  const form = draft && (
    <form noValidate onSubmit={e => { e.preventDefault(); if (!busy) run(() => savePerson(draft), draft.id ? 'Saved' : `${draft.name.trim()} added`); }} className="flex flex-col gap-4 rounded-2xl border border-[#D5DEEE] bg-white p-5">
      <h2 className="font-bold text-[#013399]">{draft.id ? 'Edit person' : 'Add a person'}</h2>
      <div><label htmlFor="p-name" className={ui.label}>Name</label><input id="p-name" value={draft.name} maxLength={80} onChange={e => setDraft({ ...draft, name: e.target.value })} className={ui.input} /></div>
      <div><label htmlFor="p-email" className={ui.label}>Email they sign in with</label><input id="p-email" type="email" autoCapitalize="none" value={draft.email} maxLength={254} onChange={e => setDraft({ ...draft, email: e.target.value })} className={ui.input} /><p className={`mt-1.5 text-sm ${ui.muted}`}>A Google account is best: it also opens the Drive folder.</p></div>
      {owner && <div><label htmlFor="p-level" className={ui.label}>Level</label><select id="p-level" value={draft.level} onChange={e => setDraft({ ...draft, level: e.target.value as Person['level'] })} className={`${ui.input} min-h-[50px]`}>{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>}
      {error && <Problem>{error}</Problem>}
      <div className="flex gap-2.5 [&>*]:flex-1"><button type="button" onClick={() => { setDraft(null); setError(''); }} className={ui.secondary}>Close</button><button type="submit" disabled={busy} className={ui.primary}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  );

  return (
    <MediaPage narrow title="Media team" sub="Who gets tasks and who gives them">
      {owner && <Link to="/tasks/drive" className={`${ui.text} self-start`}>Google Drive settings</Link>}
      {driveNote && (driveNote === 'retry'
        ? <div><Problem>Google Drive didn’t answer, so access to the folder isn’t updated.</Problem><button type="button" className={ui.text} onClick={share}>Update access again</button></div>
        : <p className="rounded-xl bg-[#FFF1D2] px-3.5 py-3 text-[15px] leading-relaxed">{driveNote}</p>)}
      {form ?? <button type="button" onClick={() => { setError(''); setDraft({ id: null, name: '', email: '', level: 'member' }); }} className={`${ui.primary} w-full lg:w-auto lg:self-start`}>Add a person</button>}
      {!draft && error && <Problem>{error}</Problem>}
      <Loaded q={q}>
        {q.data?.length === 0 ? <p className={ui.muted}>Nobody is on the list yet.</p> : (
          <ul className="border-t border-[#D5DEEE]">
            {q.data?.map(p => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 border-b border-[#D5DEEE] py-3">
                <div className="min-w-0"><p className="font-semibold">{p.name}</p><p className="break-all text-sm text-[#42557E]">{p.email}</p><p className="text-sm text-[#42557E]">{LEVELS[p.level]}{p.open_tasks > 0 && ` · ${p.open_tasks} open`}</p></div>
                {(owner || p.level === 'member') && (
                  <div className="flex gap-5"><button type="button" aria-label={`Edit ${p.name}`} className={ui.text} onClick={() => { setError(''); setDraft({ id: p.id, name: p.name, email: p.email, level: p.level }); window.scrollTo(0, 0); }}>Edit</button><button type="button" aria-label={`Remove ${p.name}`} disabled={busy} className={ui.danger} onClick={() => remove(p)}>Remove</button></div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </MediaPage>
  );
}
