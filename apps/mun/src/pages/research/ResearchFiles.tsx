import React from 'react';
import { WEEKS, nextSession, sessionTime, type School } from '@/lib/researchSchool';
import { Note, Row, Tg } from './Paper';
import { SchoolPage } from './useSchool';
import { useResearchPaths } from './paths';

/** Sessions and the starter pack; the group leader's page shows the same lists. */
export function Files({ sessions, files }: Pick<School, 'sessions' | 'files'>) {
  const next = nextSession(sessions);
  const dated = sessions.filter(s => s.starts_at || s.recording_url || s.slides_url);
  return (
    <>
      <h2 className="gap">Sessions</h2>
      {dated.length === 0 ? <p>The dates will appear here.</p> : (
        <ul className="claims">{dated.map(s => (
          <li key={s.week}><div><h3>Week {s.week}: {WEEKS[s.week - 1]}</h3><p className="by">{[s.starts_at && sessionTime(s.starts_at), s.place].filter(Boolean).join(', ')}</p></div>
            <div className="bs flat">
              {s === next && s.join_url && <Tg className="b" href={s.join_url}>Join</Tg>}
              {s.recording_url && <Tg className="t" href={s.recording_url}>Recording<span className="vh"> of week {s.week}</span></Tg>}
              {s.slides_url && <Tg className="t" href={s.slides_url}>Slides<span className="vh"> of week {s.week}</span></Tg>}
            </div></li>
        ))}</ul>
      )}
      {files.length > 0 && <><h2 className="gap">Starter pack</h2><ul className="claims">{files.map(f => <li key={f.url}><Tg className="t" href={f.url}>{f.title}</Tg></li>)}</ul></>}
    </>
  );
}

export default function ResearchFiles() {
  const { files } = useResearchPaths();
  return (
    <SchoolPage title="Sessions and files" returnTo={files}>
      {school => (
        <Row margin={<>
          <Note q="Missed a session?">Watch the recording before the next one, and tell your group leader.</Note>
          <Note q="Weak internet?">Ask in your Telegram group. Recordings and slides go there too.</Note>
        </>}>
          <h1 className="sm">Sessions and files</h1>
          <Files sessions={school.sessions} files={school.files} />
        </Row>
      )}
    </SchoolPage>
  );
}
