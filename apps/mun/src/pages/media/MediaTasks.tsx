import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useMedia, useTasks, useThumbs } from '@/components/media/MediaGate';
import { firstFile, Loaded, MediaPage, Note, Section, TaskRow, ui } from '@/components/media/MediaUi';
import NotificationSetup from '@/components/media/NotificationSetup';
import { driveStatus } from '@/lib/media';
import { manages, openGroups } from '@/lib/mediaRules';

/** team.turon.one/tasks: a member's own tasks; everyone's for the Head, Director and owners. */
export default function MediaTasks() {
  const { level, id } = useMedia();
  const manager = manages(level);
  const q = useTasks();
  const groups = openGroups(q.data ?? [], level, id);
  const thumbs = useThumbs(groups.flatMap(g => g.tasks.map(firstFile)));
  const drive = useQuery({ queryKey: ['media', 'drive'], queryFn: driveStatus, enabled: level === 'owner', staleTime: 60_000 });
  const open = groups.reduce((n, g) => n + g.tasks.length, 0);

  return (
    <MediaPage title={manager ? 'Media tasks' : 'My tasks'} sub={q.data && `${open} open ${open === 1 ? 'task' : 'tasks'}`}>
      {drive.data && drive.data.state !== 'ok' && (
        <Note>{drive.data.state === 'full' ? 'Google Drive is full' : 'Google Drive isn’t connected'}, so nobody can submit work. <Link to="/tasks/drive" className="font-semibold text-[#013399] underline underline-offset-2">Open Google Drive settings</Link></Note>
      )}
      <NotificationSetup compact />
      {manager && <Link to="/tasks/new" className={`${ui.primary} w-full lg:w-auto lg:self-start`}>New task</Link>}
      <Loaded q={q}>
        {groups.map(g => (
          <Section key={g.title} title={g.title}>
            <ul>{g.tasks.map(t => <TaskRow key={t.id} task={t} src={thumbs[firstFile(t) ?? '']} />)}</ul>
          </Section>
        ))}
        {open === 0 && <p className={ui.muted}>{manager ? 'No open tasks. Give someone the next one.' : 'Nothing to do right now. New tasks appear here.'}</p>}
      </Loaded>
    </MediaPage>
  );
}
