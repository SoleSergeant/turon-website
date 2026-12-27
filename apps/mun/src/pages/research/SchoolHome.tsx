import React from 'react';
import { Link } from 'react-router-dom';
import {
  LAST_WEEK, MAY_MISS, PARTS_BY_WEEK, WEEKS, came, canWrite, dueText, firstName, leadOf, missed, nameList, nextSession, partOf, partState, sessionTime, shortDate, taskNow, teamTitle,
  type PaperTeam, type PartComment, type PartInfo, type School,
} from '@/lib/researchSchool';
import { Note, Now, Row, Tg } from './Paper';
import { Pictures } from './useSchool';
import { useResearchPaths } from './paths';

/** What the group leader wrote, by hand in the margin. */
export const Margin = ({ comments, children }: { comments: PartComment[]; children?: (c: PartComment) => React.ReactNode }) => (
  <>{comments.map(c => <Note key={c.id} q={`${c.author}, ${shortDate(c.at)}`}><span className="said">{c.body}</span>{children?.(c)}</Note>)}</>
);

const names = (parts: PartInfo[]) => nameList(parts.map(p => p.title));

/** The dashboard from week 1 on: the student's own paper, one task on top, comments in the margin. */
export function SchoolHome({ school, account, todo }: { school: School; account: React.ReactNode; todo: React.ReactNode }) {
  const { files, print } = useResearchPaths();
  const { team, week } = school;
  const over = week > LAST_WEEK || !school.is_current;
  const next = over ? null : nextSession(school.sessions);
  const out = missed(school.attendance), inn = came(school.attendance);
  return (
    <>
      <Row margin={<>
        {school.group && <Note q={`Your group: ${school.group.name}`}>{school.group.leader ? `${school.group.leader} leads it.` : ''} Write in the Telegram group, not in private.</Note>}
        <Note q="Someone not writing?">Tell your group leader early. That’s what they’re for.</Note>
        {account}
      </>}>
        <h1 className="sm">{team ? teamTitle(team) : over ? 'The Research School' : `Week ${week}: ${WEEKS[week - 1]}`}</h1>
        {team && <p className="by top14">{nameList(team.members.map(m => m.name))}</p>}
        <Ruler week={week} over={over} />
        <TaskBox school={school} />
        {todo && <><h2>Still to do</h2>{todo}</>}
        {next && (
          <div className="part">
            <header><h3>Week {next.week}: {WEEKS[next.week - 1]}</h3><span>{sessionTime(next.starts_at!)}</span></header>
            <p>{next.place ?? 'Online, 90 minutes.'}</p>
            <div className="bs">{next.join_url && <Tg className="b o" href={next.join_url}>Join the session</Tg>}<Link className="t" to={files}>Recordings and slides</Link></div>
          </div>
        )}
        {inn + out > 0 && <p className="small top14">You’ve joined {inn} of {inn + out} {inn + out === 1 ? 'session' : 'sessions'}.{!over && (out > MAY_MISS ? ' That’s more than one missed. Talk to your group leader about the certificate.' : out === MAY_MISS ? ' You can’t miss another one and still get the certificate.' : ' You can miss one and still get the certificate.')}</p>}
      </Row>
      {team && <Row tight><h2>Your team’s paper</h2></Row>}
      {team && PARTS_BY_WEEK.map(info => <Part key={info.id} team={team} info={info} school={school} over={over} />)}
      {team && <Row><div className="bs"><Link className="b o" to={print}>See it as a finished paper</Link></div></Row>}
    </>
  );
}

const Ruler = ({ week, over }: { week: number; over: boolean }) => (
  <div className="weeks" role="img" aria-label={over ? 'The School has finished' : `Week ${week} of ${LAST_WEEK}`}>
    {WEEKS.map((w, i) => <i key={w} className={over || i + 1 < week ? 'done' : i + 1 === week ? 'at' : ''} />)}<span>{over ? 'Finished' : `Week ${week} of ${LAST_WEEK}`}</span>
  </div>
);

function TaskBox({ school }: { school: School }) {
  const { write, print } = useResearchPaths();
  const t = taskNow(school);
  const due = dueText(school.sessions, school.week);
  if (t.kind === 'finished') return <Now title={school.team ? 'Your paper is finished' : 'The School has finished'} text={school.team ? 'It stays here for good. You can save it as a PDF.' : 'Thank you for taking part.'}>{school.team && <Link className="b" to={print}>Open the paper</Link>}</Now>;
  if (t.kind === 'no-team') return <Now title="Your team will appear here" text="Your group leader puts the teams together. Your team’s paper starts on this page." />;
  if (t.kind === 'answer') return <Now title={`Answer the comments on ${t.part.title}`} text="Read them next to your text, change it and send it again."><Link className="b" to={write(t.part.id)}>Open {t.part.title}</Link></Now>;
  if (t.kind === 'write') return (
    <div className="now"><p className="due">{t.late ? `From week ${t.part.week}. Please finish it first` : due}</p>
      <h2>{t.part.id === 'question' || t.part.id === 'references' ? `Write the ${t.part.title.toLowerCase()}` : `Write ${t.part.led && leadOf(school.team!, t.part.id)?.is_me ? 'your' : 'the'} ${t.part.title} part`}</h2><p>{t.part.ask}</p>
      <div className="bs"><Link className="b" to={write(t.part.id)}>Write {t.part.title}</Link></div></div>
  );
  if (t.kind === 'waiting') return <Now title="Your group leader is reading" text={`${names(t.parts)} ${t.parts.length === 1 ? 'is' : 'are'} with your group leader. Comments will appear in the margin.`} />;
  if (t.kind === 'team') return <Now title="Your part is done" text={`Your team is still working on ${names(t.parts)}. Read it and tell them what you think.`} />;
  return <Now title={school.week >= 6 ? 'Make it better' : 'Nothing to write now'} text={school.week >= 6 ? 'Read the whole paper together. Check every number and every source before closing day.' : 'Every part so far is done.'}><Link className="b" to={print}>Read the whole paper</Link></Now>;
}

function Part({ team, info, school, over }: { team: PaperTeam; info: PartInfo; school: School; over: boolean }) {
  const { write } = useResearchPaths();
  const p = partOf(team, info.id), lead = leadOf(team, info.id), mine = canWrite(team, info.id) && !over;
  // A part opens in its week; sources are collected from week 2 on.
  const open = mine && (info.week <= school.week || !!p.body.trim() || (info.id === 'references' && school.week >= 2));
  const current = !over && info.week === school.week;
  const who = !info.led ? 'Everyone' : lead ? (lead.is_me ? 'You' : firstName(lead.name)) : 'Nobody yet';
  return (
    <Row tight margin={p.comments.length > 0 && <Margin comments={p.comments} />}>
      <article className={`part${current ? ' cur' : ''}`} id={`part-${info.id}`}>
        <header><h3><span>{info.title}</span></h3><span className={p.status === 'done' ? 'ok' : ''}>{who}, {over && p.status !== 'done' ? (p.body.trim() ? 'written' : 'empty') : partState(p, info, school.week).toLowerCase()}</span></header>
        {p.body.trim() ? <p className="said">{p.body}</p> : open && <div className="blank" aria-hidden="true" />}
        <Pictures paths={p.images} alt={`${info.title}, picture`} />
        {open && <Link className="t" to={write(info.id)} aria-label={`${p.body.trim() ? 'Open' : 'Start'} ${info.title}`}>{p.body.trim() ? 'Open' : 'Start'}</Link>}
      </article>
    </Row>
  );
}
