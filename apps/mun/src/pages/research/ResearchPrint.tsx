import React from 'react';
import { Link } from 'react-router-dom';
import { PARTS, leadOf, nameList, partOf, teamTitle, type PaperTeam } from '@/lib/researchSchool';
import { Row } from './Paper';
import { Pictures, SchoolPage } from './useSchool';
import { useResearchPaths } from './paths';

/** The parts laid out as one paper, with who wrote what. */
export function WholePaper({ team }: { team: PaperTeam }) {
  const parts = PARTS.filter(p => p.id !== 'question' && partOf(team, p.id).body.trim());
  const led = PARTS.filter(p => p.led && leadOf(team, p.id) && partOf(team, p.id).body.trim());
  return (
    <article className="whole top14">
      <h1 className="sm">{teamTitle(team)}</h1>
      <p className="by top14">{nameList(team.members.map(m => m.name))}<br />Turon Research School</p>
      {parts.length === 0 && <p>Nothing is written yet.</p>}
      {parts.map(p => <section key={p.id}><h2>{p.title}</h2><p className="said">{partOf(team, p.id).body}</p><Pictures paths={partOf(team, p.id).images} alt={`${p.title}, picture`} /></section>)}
      {led.length > 0 && <section><h2>Who wrote what</h2><p>{led.map(p => `${p.title}: ${leadOf(team, p.id)!.name}`).join('. ')}. The whole team wrote the rest.</p></section>}
    </article>
  );
}

export default function ResearchPrint() {
  const { me, print } = useResearchPaths();
  return (
    <SchoolPage title="The whole paper" returnTo={print}>
      {school => (
        <Row>
          <div className="bs noprint"><Link className="t" to={me}>Back to my page</Link>{school.team && <button type="button" className="b o" onClick={() => window.print()}>Print or save as PDF</button>}</div>
          {school.team ? <WholePaper team={school.team} /> : <h1 className="sm">You don’t have a team yet</h1>}
        </Row>
      )}
    </SchoolPage>
  );
}
