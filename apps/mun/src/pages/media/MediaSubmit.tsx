import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useMedia, useTasks } from '@/components/media/MediaGate';
import { Loaded, MediaPage, Problem, touch, ui } from '@/components/media/MediaUi';
import { teamFocus } from '@/components/team/TeamShell';
import { discardFile, fetchPending, makePreview, savePreview, sendToDrive, submitWork } from '@/lib/media';
import { fileType, sizeText } from '@/lib/mediaRules';

interface Item { key: string; name: string; size: number; state: 'waiting' | 'up' | 'done' | 'failed'; part: number; id?: string; file?: File; mime?: string; picture?: string; error?: string }

/** The phone stays awake while it uploads, where it can. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let lock: { release: () => Promise<void> } | undefined, gone = false;
    const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then(l => { if (gone) l.release(); else lock = l; }).catch(() => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); };
  }, [on]);
}

/** Choose a video or photos, watch them reach Google Drive, send them for review. */
export default function MediaSubmit() {
  const { id = '' } = useParams();
  const { id: me } = useMedia();
  const tasks = useTasks();
  const task = tasks.data?.find(t => t.id === id);
  const open = !!task && task.assignee === me && (task.status === 'todo' || task.status === 'changes');
  const pending = useQuery({ queryKey: ['media', 'pending', id], queryFn: () => fetchPending(id, me!), enabled: open, gcTime: 0, staleTime: Infinity, refetchOnMount: 'always' });
  if (!open || !pending.data) {
    return (
      <MediaPage narrow title="Submit work" back={`/tasks/${id}`}>
        <Loaded q={tasks.data && open ? pending : tasks}><p>There is nothing to submit here now.</p><Link to="/tasks" className={ui.text}>All tasks</Link></Loaded>
      </MediaPage>
    );
  }
  return <Form key={id} task={id} title={task.title} before={pending.data.map(f => ({ key: f.id, id: f.id, name: f.name, size: f.size, state: 'done' as const, part: 1 }))} />;
}

function Form({ task, title, before }: { task: string; title: string; before: Item[] }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { toast } = useToast();
  const [items, setItems] = useState<Item[]>(before);
  const noteKey = `media-note-${task}`;
  const [note, setNote] = useState(() => { try { return localStorage.getItem(noteKey) ?? ''; } catch { return ''; } });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const stops = useRef(new Map<string, AbortController>());
  const input = useRef<HTMLInputElement>(null);
  const patch = (key: string, x: Partial<Item>) => setItems(list => list.map(i => (i.key === key ? { ...i, ...x } : i)));
  const busy = items.some(i => i.state === 'up' || i.state === 'waiting');
  useAwake(busy);
  useUnsavedChanges(busy);

  useEffect(() => { const all = stops.current; return () => all.forEach(c => c.abort()); }, []);
  useEffect(() => { try { if (note) localStorage.setItem(noteKey, note); else localStorage.removeItem(noteKey); } catch { /* private mode */ } }, [note, noteKey]);

  // One file at a time: two at once on a phone only slow each other down.
  const next = items.some(i => i.state === 'up') ? undefined : items.find(i => i.state === 'waiting');
  useEffect(() => {
    if (!next?.file) return;
    const { key, file, mime } = next;
    const stop = new AbortController();
    stops.current.set(key, stop);
    patch(key, { state: 'up', error: undefined });
    const picture = makePreview(file, mime!);
    picture.then(p => { if (p && !stop.signal.aborted) patch(key, { picture: URL.createObjectURL(p) }); });
    let row = '';
    let saving: Promise<unknown> = Promise.resolve();
    sendToDrive(task, file, mime!, {
      signal: stop.signal,
      onProgress: part => patch(key, { part }),
      onId: id => { if (row !== id) { row = id; patch(key, { id }); saving = picture.then(p => p && savePreview(id, p)); } },
    }).then(async id => {
      await saving; // after sending for review the picture can't be added any more
      patch(key, { id, state: 'done', part: 1, file: undefined });
    })
      .catch(e => { if (!stop.signal.aborted) patch(key, { state: 'failed', error: (e as Error).message }); })
      .finally(() => stops.current.delete(key));
  }, [next, task]);

  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    add(files);
  };
  const add = (files: File[]) => {
    const good = files.filter(f => fileType(f) && f.size > 0);
    setError(good.length < files.length ? 'Only videos and photos can be sent.' : '');
    setItems(list => {
      const fresh = good.filter(f => !list.some(i => i.name === f.name && i.size === f.size && i.state !== 'failed'));
      const kept = list.filter(i => !(i.state === 'failed' && fresh.some(f => f.name === i.name && f.size === i.size)));
      return [...kept, ...fresh.map(f => ({ key: crypto.randomUUID(), name: f.name, size: f.size, file: f, mime: fileType(f), state: 'waiting' as const, part: 0 }))].slice(0, 20);
    });
  };
  // Files dropped anywhere on the page are added; without this the browser opens them instead.
  const drop = useRef<(files: File[]) => void>(() => {});
  drop.current = files => { if (!sending && files.length) add(files); };
  const [over, setOver] = useState(false);
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const onOver = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(true); } };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const onDrop = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(false); drop.current([...e.dataTransfer!.files]); } };
    window.addEventListener('dragover', onOver); window.addEventListener('dragleave', onLeave); window.addEventListener('drop', onDrop);
    return () => { window.removeEventListener('dragover', onOver); window.removeEventListener('dragleave', onLeave); window.removeEventListener('drop', onDrop); };
  }, []);

  const takeOut = (i: Item) => {
    stops.current.get(i.key)?.abort();
    setItems(list => list.filter(x => x.key !== i.key));
    if (i.id) discardFile(i.id).catch(() => {});
  };
  const send = async () => {
    if (sending) return;
    if (!items.length) return setError('Choose the video or photos first.');
    if (items.some(i => i.state === 'failed')) return setError('One file didn’t upload. Try it again or take it out.');
    if (busy) return setError('Wait until the upload finishes.');
    setSending(true); setError('');
    try {
      await submitWork(task, items.map(i => i.id!), note);
      try { localStorage.removeItem(noteKey); } catch { /* private mode */ }
      await cache.invalidateQueries({ queryKey: ['media'] });
      toast({ title: 'Sent for review', description: 'You get a notification after the review.' });
      navigate('/tasks', { replace: true });
    } catch (e) { setError((e as Error).message); setSending(false); cache.invalidateQueries({ queryKey: ['media', 'tasks'] }); }
  };

  return (
    <MediaPage narrow title="Submit work" sub={title} back={`/tasks/${task}`} bar={<button type="button" onClick={send} disabled={sending} className={ui.primary}>{sending ? 'Sending…' : 'Send for review'}</button>}>
      <input ref={input} id="files" type="file" accept="video/*,image/*" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={choose} />
      {items.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Files">
          {items.map(i => {
            const pct = Math.floor(i.part * 100);
            return (
              <li key={i.key} className="flex items-center gap-3.5 rounded-2xl border border-[#D5DEEE] bg-white p-3.5">
                {i.picture ? <img src={i.picture} alt="" className="h-20 w-16 shrink-0 rounded-[10px] bg-[#DDE5F4] object-cover" /> : <span aria-hidden="true" className="h-20 w-16 shrink-0 rounded-[10px] bg-[#DDE5F4]" />}
                <div className="min-w-0 flex-1">
                  <p className="break-all font-semibold">{i.name} <span className="whitespace-nowrap font-normal text-[#42557E]">· {sizeText(i.size)}</span></p>
                  {(i.state === 'up' || i.state === 'waiting') && <div role="progressbar" aria-label={`Upload of ${i.name}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="my-2 h-2 overflow-hidden rounded-full bg-[#DDE5F4]"><div className="h-2 bg-[#013399]" style={{ width: `${pct}%` }} /></div>}
                  {i.state === 'failed' ? (
                    <><p role="alert" className="text-sm font-semibold text-[#A3123A]">{i.error}</p>{i.file && <button type="button" className={ui.text} onClick={() => patch(i.key, { state: 'waiting' })}>Try again</button>}</>
                  ) : <p className="text-sm text-[#42557E]">{i.state === 'done' ? 'Saved in Google Drive' : i.state === 'waiting' ? 'Waiting' : `Uploading to Google Drive, ${pct}%`}</p>}
                </div>
                <button type="button" onClick={() => takeOut(i)} disabled={sending} aria-label={`Take out ${i.name}`} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#42557E] hover:bg-[#EEF3FD] ${teamFocus}`}><X className="h-5 w-5" aria-hidden /></button>
              </li>
            );
          })}
        </ul>
      )}
      {busy && <p className="text-[15px] leading-relaxed"><strong>Keep this page open</strong> and the screen on until the upload finishes. If it’s interrupted, it goes on from where it stopped.</p>}
      <button type="button" onClick={() => input.current?.click()} disabled={sending} className={items.length ? `${ui.secondary} ${over ? 'ring-4 ring-[#F6A81C]' : ''} self-start` : `min-h-[150px] rounded-2xl border-2 border-dashed ${over ? 'border-[#013399] bg-[#EEF3FD]' : 'border-[#7D93C4] bg-white'} px-4 text-[17px] font-semibold text-[#013399] ${teamFocus}`}>
        {over ? 'Drop to add' : items.length ? 'Add another file' : <>Choose video or photos<span className="mt-1.5 block text-sm font-normal text-[#42557E]">{touch() ? 'From your phone’s Photos or Files' : 'Or drag them onto this page'}</span></>}
      </button>
      <div><label htmlFor="note" className={ui.label}>Note for the reviewer (optional)</label><textarea id="note" rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} className={ui.input} /></div>
      {error && <Problem>{error}</Problem>}
    </MediaPage>
  );
}
