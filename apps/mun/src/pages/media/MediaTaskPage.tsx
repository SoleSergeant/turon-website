import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useWide } from '@/hooks/usePhone';
import { useMedia, useTasks, useThumbs } from '@/components/media/MediaGate';
import { VersionFiles } from '@/components/media/MediaFiles';
import { Loaded, MediaPage, Note, Problem, Section, Tile, ui } from '@/components/media/MediaUi';
import { cancelTask, cleanVersions, deleteTask, reviewWork, saveCaption } from '@/lib/media';
import { dayText, dueText, isLate, latest, manages, PROJECTS, statusText, type MediaTask, type MediaVersion } from '@/lib/mediaRules';

/** One task: to do, waiting, to review, or finished in the archive. */
export default function MediaTaskPage() {
  const { id } = useParams();
  const q = useTasks();
  const task = q.data?.find(t => t.id === id);
  if (!task) {
    return (
      <MediaPage title="Task" back="/tasks">
        <Loaded q={q}><p>This task isn’t here any more, or it was given to someone else.</p><Link to="/tasks" className={ui.text}>All tasks</Link></Loaded>
      </MediaPage>
    );
  }
  return <Task key={`${task.id}-${task.status}`} task={task} />;
}

function Task({ task }: { task: MediaTask }) {
  const { level, id: me } = useMedia();
  const manager = manages(level);
  const wide = useWide();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { toast } = useToast();
  const work = latest(task);
  const thumbs = useThumbs(task.versions.flatMap(v => v.files.map(f => f.id)));
  const [caption, setCaption] = useState(task.caption);
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const captionChanged = caption.trim() !== task.caption;
  const reviewing = manager && task.status === 'submitted' && !!work;
  const done = task.status === 'approved';
  const canSubmit = task.assignee === me && (task.status === 'todo' || task.status === 'changes');
  const who = task.person?.name ?? 'Someone';
  useUnsavedChanges(manager && (captionChanged || !!comment.trim()) && !busy);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await job(); await cache.invalidateQueries({ queryKey: ['media'] }); } catch (e) {
      setError((e as Error).message);
      cache.invalidateQueries({ queryKey: ['media', 'tasks'] }); // someone else may have been faster
    } finally { setBusy(false); }
  };
  const putCaption = async () => {
    const { drive } = await saveCaption(task.id, caption);
    if (!drive) toast({ title: 'Caption saved here', description: 'Google Drive didn’t take it. Its copy updates the next time you save the caption.' });
    return drive;
  };
  const review = (ok: boolean) => run(async () => {
    if (!ok && !comment.trim()) throw new Error('Write what should change.');
    if (captionChanged) await putCaption();
    await reviewWork(task.id, work!.n, ok, ok ? '' : comment);
    if (ok && task.versions.length > 1) {
      const cleaned = await cleanVersions().then(() => true, () => false);
      if (!cleaned) setTimeout(() => toast({ title: 'Older versions not deleted yet', description: 'Google Drive didn’t answer. They go with the next approval.' }), 4000);
    }
    toast({ title: ok ? 'Approved and saved in the archive' : 'Sent back', description: `${who} gets a notification.` });
    navigate('/tasks');
  });
  const cancel = async () => {
    if (!(await confirmAction(`Cancel “${task.title}”? It disappears from ${who}’s tasks. Files already in Google Drive stay.`, { title: 'Cancel this task?', confirmLabel: 'Yes, cancel it', danger: true }))) return;
    await run(async () => { await cancelTask(task.id); toast({ title: 'Task cancelled' }); navigate('/tasks'); });
  };
  const remove = async () => {
    if (!(await confirmAction(`Delete “${task.title}” with its versions and comments? This can’t be undone. The files in Google Drive stay.`, { confirmLabel: 'Delete task', danger: true }))) return;
    await run(async () => { await deleteTask(task); toast({ title: 'Task deleted' }); navigate(done ? '/tasks/archive' : '/tasks'); });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(task.caption); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setError('Couldn’t copy. Select the caption and copy it yourself.'); }
  };

  const bar = reviewing ? (
    <>
      <button type="button" disabled={busy} onClick={() => (asking ? review(false) : (setAsking(true), setError('')))} className={ui.secondary}>{asking ? 'Send changes' : 'Ask for changes'}</button>
      {asking ? <button type="button" disabled={busy} onClick={() => { setAsking(false); setComment(''); setError(''); }} className={ui.secondary}>Back to review</button>
        : <button type="button" disabled={busy} onClick={() => review(true)} className={ui.primary}>Approve</button>}
    </>
  ) : canSubmit ? <Link to={`/tasks/${task.id}/submit`} className={ui.primary}>Submit work</Link>
    : done && task.caption && !captionChanged ? <button type="button" onClick={copy} className={ui.primary}>{copied ? 'Copied' : 'Copy caption'}</button> : undefined;

  const sub = done ? `Made by ${work?.made_by ?? who} · ${PROJECTS[task.project].name}` : reviewing ? `Submitted by ${work.made_by}` : manager ? `Given to ${who}` : `Given by ${task.given_by}`;

  const plain = !reviewing && !done;
  const dates = plain && (
    <dl className="grid grid-cols-2 gap-3.5 border-b border-[#D5DEEE] pb-5">
      <div><dt className={`text-sm ${ui.muted}`}>Deadline</dt><dd className={`font-semibold ${isLate(task) ? 'text-[#A3123A]' : ''}`}>{dueText(task.deadline)}</dd></div>
      <div><dt className={`text-sm ${ui.muted}`}>Project</dt><dd className="font-semibold">{PROJECTS[task.project].name}</dd></div>
    </dl>
  );
  const brief = plain && task.brief && <div><h2 className="mb-1.5 font-bold text-[#013399]">What to make</h2><p className="whitespace-pre-line break-words leading-relaxed">{task.brief}</p></div>;
  const waiting = plain && task.status === 'submitted' && <p className="font-semibold">{statusText('submitted', false)}. You’ll get a notification after the review.</p>;
  const files = work && task.status !== 'cancelled' && (
    <>
      <VersionFiles task={task} version={work} thumbs={thumbs} tile={src => <Tile task={task} src={src} large className="h-[230px] w-[184px]" />} />
      {work.note && !done && <div><h2 className="mb-1.5 font-bold text-[#013399]">Note from {work.made_by}</h2><p className="whitespace-pre-line break-words leading-relaxed">{work.note}</p></div>}
    </>
  );
  const captionPart = manager && (reviewing || done) ? (
    <div>
      <label htmlFor="caption" className={ui.label}>Caption (optional)</label>
      <textarea id="caption" rows={5} maxLength={4000} value={caption} onChange={e => { setCaption(e.target.value); setError(''); }} placeholder="Add it now or later" className={ui.input} />
      {captionChanged && <button type="button" disabled={busy} className={`${ui.secondary} mt-3`} onClick={() => run(async () => { if (await putCaption()) toast({ title: 'Caption saved' }); })}>{busy ? 'Saving…' : 'Save caption'}</button>}
    </div>
  ) : (done || task.caption) && (
    <div><h2 className="mb-1.5 font-bold text-[#013399]">Caption</h2>{task.caption ? <p className="whitespace-pre-line break-words leading-relaxed">{task.caption}</p> : <p className={ui.muted}>No caption yet</p>}</div>
  );
  const decision = (
    <>
      {reviewing && task.brief && <details><summary className="min-h-[44px] cursor-pointer py-2.5 font-semibold text-[#013399]">What was asked for</summary><p className="whitespace-pre-line break-words leading-relaxed">{task.brief}</p></details>}
      {reviewing && asking && <div><label htmlFor="comment" className={ui.label}>What should change?</label><textarea id="comment" rows={3} maxLength={2000} autoFocus value={comment} onChange={e => { setComment(e.target.value); setError(''); }} className={ui.input} /></div>}
      {error && <Problem>{error}</Problem>}
      {reviewing && !asking && task.versions.length > 1 && <p className={`text-sm ${ui.muted}`}>Approving this version deletes the older ones.</p>}
    </>
  );
  const earlier = !done && <Earlier versions={task.versions.filter(v => v !== work || (task.status === 'cancelled'))} task={task} thumbs={thumbs} />;
  const actions = (manager && !done && task.status !== 'cancelled') || level === 'owner' ? (
    <div className="mt-auto lg:mt-0 flex flex-wrap gap-x-6 border-t border-[#D5DEEE] pt-3">
      {manager && !done && task.status !== 'cancelled' && <><Link to={`/tasks/${task.id}/edit`} className={ui.text}>Edit task</Link><button type="button" onClick={cancel} disabled={busy} className={ui.danger}>Cancel task</button></>}
      {level === 'owner' && <button type="button" onClick={remove} disabled={busy} className={ui.danger}>Delete task</button>}
    </div>
  ) : null;
  const notes = (
    <>
      {task.status === 'cancelled' && <Note><strong>This task was cancelled.</strong> There is nothing more to do.</Note>}
      {task.status === 'changes' && work && <Note><strong>Changes needed.</strong> <span className="whitespace-pre-line break-words">{work.comment}</span></Note>}
    </>
  );

  // A laptop shows the work on the left and everything you do with it on the right.
  if (wide) {
    return (
      <MediaPage title={task.title} sub={sub} back={done ? '/tasks/archive' : '/tasks'}>
        {notes}
        <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-10">
          <div className="flex min-w-0 flex-col gap-6">{files || brief || (plain && <p className={ui.muted}>No description.</p>)}{earlier}</div>
          <div className="sticky top-6 flex min-w-0 flex-col gap-5">
            {dates}{files && brief}{waiting}{captionPart}{decision}
            {bar && <div className="flex gap-2.5 [&>*]:flex-1 [&>*]:px-3">{bar}</div>}
            {actions}
          </div>
        </div>
      </MediaPage>
    );
  }
  return (
    <MediaPage title={task.title} sub={sub} back={done ? '/tasks/archive' : '/tasks'} bar={bar}>
      {notes}{dates}{brief}{waiting}{files}{captionPart}{decision}{earlier}{actions}
    </MediaPage>
  );
}

function Earlier({ versions, task, thumbs }: { versions: MediaVersion[]; task: MediaTask; thumbs: Record<string, string> }) {
  if (!versions.length) return null;
  return (
    <Section title="Earlier versions">
      {versions.map(v => (
        <details key={v.id} className="border-b border-[#D5DEEE]">
          <summary className="min-h-[48px] cursor-pointer py-3 font-semibold">Version {v.n} · {dayText(v.submitted_at.slice(0, 10))}</summary>
          <div className="flex flex-col gap-4 pb-4">
            {v.comment && <Note><strong>{v.reviewed_by}:</strong> <span className="whitespace-pre-line break-words">{v.comment}</span></Note>}
            <VersionFiles task={task} version={v} thumbs={thumbs} tile={src => <Tile task={task} src={src} large className="h-[180px] w-[144px]" />} />
          </div>
        </details>
      ))}
    </Section>
  );
}
