import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTasks, useThumbs } from '@/components/media/MediaGate';
import { firstFile, Loaded, MediaPage, Tile, ui } from '@/components/media/MediaUi';
import { teamFocus } from '@/components/team/TeamShell';
import { archive, latest, PROJECTS, type MediaProject } from '@/lib/mediaRules';

/** All approved work, by title, caption and project. */
export default function MediaArchive() {
  const q = useTasks();
  const [search, setSearch] = useState('');
  const [project, setProject] = useState<MediaProject | ''>('');
  const all = archive(q.data ?? [], '', '');
  const shown = archive(q.data ?? [], search, project);
  const thumbs = useThumbs(all.map(firstFile));
  return (
    <MediaPage title="Archive" sub="Approved work, with its caption">
      <Loaded q={q}>
        {all.length === 0 ? <p className={ui.muted}>Nothing approved yet. Finished work is kept here.</p> : (
          <>
            <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
              <div><label htmlFor="q" className={ui.label}>Search titles and captions</label><input id="q" type="search" value={search} onChange={e => setSearch(e.target.value)} className={ui.input} /></div>
              <div><label htmlFor="p" className={ui.label}>Project</label>
                <select id="p" value={project} onChange={e => setProject(e.target.value as MediaProject | '')} className={`${ui.input} min-h-[50px]`}>
                  <option value="">Every project</option>
                  {Object.entries(PROJECTS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
                </select>
              </div>
            </div>
            {shown.length === 0 ? <p className={ui.muted}>Nothing matches that search.</p> : (
              <ul className="grid grid-cols-2 gap-x-3.5 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">
                {shown.map(t => (
                  <li key={t.id}>
                    <Link to={`/tasks/${t.id}`} className={`flex flex-col gap-1.5 rounded-[10px] text-[15px] leading-snug ${teamFocus}`}>
                      <Tile task={t} src={thumbs[firstFile(t) ?? '']} large className="h-[190px] w-full lg:h-[230px]" />
                      <strong className="break-words">{t.title}</strong>
                      <span className="text-sm text-[#42557E]">{[latest(t)?.made_by, PROJECTS[t.project].name].filter(Boolean).join(' · ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Loaded>
    </MediaPage>
  );
}
