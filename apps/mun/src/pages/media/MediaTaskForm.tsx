import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { useMedia, useTasks } from '@/components/media/MediaGate';
import { Loaded, MediaPage, Problem, ui } from '@/components/media/MediaUi';
import { fetchPeople, saveTask, type TaskInput } from '@/lib/media';
import { manages, PROJECTS, today } from '@/lib/mediaRules';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';

const EMPTY: TaskInput = { title: '', brief: '', project: 'turon', assignee: '', deadline: '' };

/** New task, and editing one (/tasks/:id/edit). */
export default function MediaTaskForm() {
  const { id } = useParams();
  const { level } = useMedia();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { toast } = useToast();
  const people = useQuery({ queryKey: ['media', 'people'], queryFn: fetchPeople, refetchOnMount: 'always', enabled: manages(level) });
  const tasks = useTasks();
  const task = tasks.data?.find(t => t.id === id);
  const [f, setF] = useState<TaskInput | null>(id ? null : EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (task && !f) setF({ title: task.title, brief: task.brief, project: task.project, assignee: task.assignee, deadline: task.deadline }); }, [task, f]);

  if (!manages(level)) return <Navigate to="/tasks" replace />;
  const back = id ? `/tasks/${id}` : '/tasks';
  const set = (k: keyof TaskInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => { setF({ ...f!, [k]: e.target.value }); setError(''); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !f) return;
    setBusy(true); setError('');
    try {
      const saved = await saveTask(id ?? null, f);
      await cache.invalidateQueries({ queryKey: ['media'] });
      const who = people.data?.find(p => p.id === f.assignee)?.name;
      toast({ title: id ? 'Saved' : 'Task given', description: !id || f.assignee !== task?.assignee ? `${who} gets a notification.` : undefined });
      navigate(id ? `/tasks/${saved}` : '/tasks', { replace: true });
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <MediaPage narrow title={id ? 'Edit task' : 'New task'} back={back} bar={f && people.data?.length ? <button type="submit" form="task" disabled={busy} className={ui.primary}>{busy ? 'Saving…' : id ? 'Save' : 'Give task'}</button> : undefined}>
      <Loaded q={people.isPending || people.isError ? people : id ? tasks : { isPending: false, isError: false, error: null, refetch: () => {} }}>
        {id && tasks.data && !task ? <p>This task was deleted. <Link to="/tasks" className={ui.text}>All tasks</Link></p>
          : people.data?.length === 0 ? <p>Add the media team first. <Link to="/tasks/people" className={ui.text}>Open Team</Link></p>
          : f && (
            <CheckedForm id="task" onSubmit={submit} className="flex flex-col gap-5">
              <div><label htmlFor="t-title" className={ui.label}>What is it?</label><input id="t-title" required value={f.title} onChange={set('title')} maxLength={120} className={ui.input} /><FieldProblem of="t-title" /></div>
              <div><label htmlFor="t-brief" className={ui.label}>What to make</label><textarea id="t-brief" required rows={5} value={f.brief} onChange={set('brief')} maxLength={4000} className={ui.input} /><FieldProblem of="t-brief" /></div>
              <div>
                <label htmlFor="t-who" className={ui.label}>Who does it</label>
                <select id="t-who" required value={people.data?.some(p => p.id === f.assignee) ? f.assignee : ''} onChange={set('assignee')} className={`${ui.input} min-h-[50px]`}>
                  <option value="">Choose a person</option>
                  {people.data?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <FieldProblem of="t-who" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="t-project" className={ui.label}>Project</label>
                  <select id="t-project" value={f.project} onChange={set('project')} className={`${ui.input} min-h-[50px]`}>
                    {Object.entries(PROJECTS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
                  </select>
                </div>
                <div className="min-w-0"><label htmlFor="t-day" className={ui.label}>Deadline</label><input id="t-day" type="date" required min={id ? undefined : today()} value={f.deadline} onChange={set('deadline')} className={`${ui.input} min-h-[50px] appearance-none`} /><FieldProblem of="t-day" /></div>
              </div>
              {error && <Problem>{error}</Problem>}
            </CheckedForm>
          )}
      </Loaded>
    </MediaPage>
  );
}
