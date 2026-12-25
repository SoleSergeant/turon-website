import React, { useCallback, useEffect, useState } from 'react';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { useAuth } from '@/hooks/useAuth';
import { errorMessage } from '@/lib/program';
import { commentPart, deleteComment, groupPage, myGroups, placeStudent, setAttendance, setPartLead } from '@/lib/research';
import {
  LAST_WEEK, MAY_MISS, PARTS_BY_WEEK, TEAM_NUMBERS, WEEKS, firstName, leadOf, missed, nameList, nextSession, partInfo, partOf, partState, sessionTime, teamTitle, toRead,
  type GroupPage, type GroupStudent, type PaperPart, type PaperTeam,
} from '@/lib/researchSchool';
import { Failed, Loading, Note, Now, PAPER_THEME, Paper, Row, Tg } from './Paper';
import { Files } from './ResearchFiles';
import { Margin } from './SchoolHome';
import { Pictures } from './useSchool';
import { useResearchPaths } from './paths';

/** research.turon.one/group: a group leader's week. Parts to read, who came, teams. The Research Lead can open every group. */
export default function ResearchGroup() {
  const { user, loading, logout } = useAuth();
  const { group: path } = useResearchPaths();
  const [groups, setGroups] = useState<{ id: string; name: string; mine: boolean }[] | null>(null);
  const [data, setData] = useState<GroupPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const userId = user?.id;

  const open = useCallback(async (id: string) => { setData(await groupPage(id)); }, []);
  const start = useCallback(async () => {
    setError(null);
    try {
      const g = await myGroups();
      setGroups(g);
      const first = g.find(x => x.mine) ?? g[0];
      if (first) await open(first.id);
    } catch (err) { setError(errorMessage(err)); }
  }, [open]);
  useEffect(() => { setGroups(null); setData(null); if (userId) void start(); }, [userId, start]);

  /** Runs a change, then shows what the site has now. */
  const act = async (f: () => Promise<unknown>) => {
    setProblem(null);
    try { await f(); } catch (err) { setProblem(errorMessage(err)); }
    if (data) await open(data.id).catch(err => setProblem(errorMessage(err)));
  };

  let body: React.ReactNode;
  if (loading) body = <Loading />;
  else if (!user) body = <Row><h1 className="sm">My group</h1><div className="top14"><ProgramSignIn t={PAPER_THEME} returnTo={path} title="Sign in" intro="Use the email you gave the Research lead." /></div></Row>;
  else if (error) body = <Failed message={error} retry={start} />;
  else if (!groups || (groups.length > 0 && !data)) body = <Loading />;
  else if (!data) body = (
    <Row><h1 className="sm">You don’t lead a group yet</h1>
      <p className="lead top14">You’re signed in as {user.email}. If you should have a group, ask the Research lead to add this email.</p>
      <div className="bs"><button type="button" className="t" onClick={() => void logout()}>Sign out</button></div></Row>
  );
  else body = (
    <>
      {problem && <Row tight><p className="err" role="alert">{problem}</p></Row>}
      <Group key={data.id} data={data} act={act} setData={setData} others={groups.length > 1 && (
        <div className="fld"><label className="f" htmlFor="which-group">Group</label>
          <select id="which-group" value={data.id} onChange={e => { setProblem(null); void open(e.target.value).catch(err => setProblem(errorMessage(err))); }}>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
      )} account={<Note q="Not you?">You’re signed in as {user.email}. <button type="button" className="t" onClick={() => void logout()}>Sign out</button></Note>} />
    </>
  );
  return <Paper title="My group" signedIn={!!user} noindex inside={data ? [{ path, label: 'My group' }] : undefined}>{body}</Paper>;
}

type Act = (f: () => Promise<unknown>) => Promise<void>;

function Group({ data, act, setData, others, account }: { data: GroupPage; act: Act; setData: (d: GroupPage) => void; others: React.ReactNode; account: React.ReactNode }) {
  const queue = toRead(data.teams);
  const over = data.week > LAST_WEEK;
  const next = over ? null : nextSession(data.sessions);
  const alone = data.students.filter(s => !data.teams.some(t => t.id === s.team_id));
  const noPermission = data.students.filter(s => !s.permission);
  return (
    <>
      <Row margin={account}>
        {others}
        <h1 className="sm">{data.name}{over ? ', finished' : data.week > 0 ? `, week ${data.week}` : ''}</h1>
        {queue.length > 0
          ? <Now title={`Read ${queue.length} ${queue.length === 1 ? 'part' : 'parts'}`} text="The teams are waiting for your comments. The oldest is first." />
          : <Now title="Nothing to read now" text={next ? `Next: week ${next.week}, ${WEEKS[next.week - 1]}, ${sessionTime(next.starts_at!)}.` : 'Parts appear here when a team sends them.'}>
              {next?.join_url && <Tg href={next.join_url}>Join the session</Tg>}{data.group_url && <Tg className="t" href={data.group_url}>Open the group chat</Tg>}
            </Now>}
        {noPermission.length > 0 && <p><b>No parent’s permission yet:</b> {nameList(noPermission.map(s => s.name))}. They can’t take part in the survey without it.</p>}
      </Row>
      {queue.map(x => <Review key={`${x.team.id}-${x.part.part}-${x.part.version}`} team={x.team} part={x.part} setData={setData} act={act} />)}
      {data.week > 0 && <Attended data={data} act={act} />}
      <Row margin={<>
        <Note q="How to split the work">Each student leads one part. Everyone writes the question, the abstract, the conclusion and the references.</Note>
        <Note q="Your part">Ask questions and point at problems. The words stay the students’.</Note>
        <Note q="Where to write">In the group chat, never in private. A Turon coordinator is there too.</Note>
      </>}>
        <h2>Teams</h2>
        {data.students.length === 0 && <p>Students appear here when the Research lead adds them to your group.</p>}
        {alone.length > 0 && <div className="part"><header><h3>Without a team</h3><span>3–4 students in each team</span></header>{alone.map(s => <TeamPick key={s.id} s={s} data={data} act={act} />)}</div>}
        {data.teams.filter(t => t.members.length > 0).map(t => <Team key={t.id} team={t} data={data} act={act} setData={setData} />)}
      </Row>
      <Row><Files sessions={data.sessions} files={data.files} /></Row>
    </>
  );
}

const TeamPick = ({ s, data, act }: { s: GroupStudent; data: GroupPage; act: Act }) => (
  <div className="pickrow"><label htmlFor={`team-${s.id}`}>{s.name}<small>{[s.grade && `Grade ${s.grade}`, s.school].filter(Boolean).join(', ')}</small></label>
    <select id={`team-${s.id}`} value={data.teams.find(t => t.id === s.team_id)?.no ?? ''} onChange={e => { const no = e.target.value; void act(() => placeStudent(s.id, data.id, no ? Number(no) : null)); }}>
      <option value="">No team</option>{TEAM_NUMBERS.map(n => <option key={n} value={n}>Team {n}</option>)}</select></div>
);

function Team({ team, data, act, setData }: { team: PaperTeam; data: GroupPage; act: Act; setData: (d: GroupPage) => void }) {
  return (
    <details className="team">
      <summary>Team {team.no}: {partOf(team, 'question').body.trim() || nameList(team.members.map(m => firstName(m.name)))}</summary>
      <h3>Students</h3>
      {data.students.filter(s => s.team_id === team.id).map(s => <TeamPick key={s.id} s={s} data={data} act={act} />)}
      <h3 className="gap">Who leads what</h3>
      {PARTS_BY_WEEK.filter(i => i.led).map(i => (
        <div className="pickrow" key={i.id}><label htmlFor={`lead-${team.id}-${i.id}`}>{i.title}<small>Week {i.week}</small></label>
          <select id={`lead-${team.id}-${i.id}`} value={leadOf(team, i.id)?.id ?? ''} onChange={e => { const v = e.target.value; void act(() => setPartLead(team.id, i.id, v || null)); }}>
            <option value="">Nobody yet</option>{team.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
      ))}
      <h3 className="gap">The paper so far</h3>
      {PARTS_BY_WEEK.map(i => {
        const p = partOf(team, i.id);
        return (
          <article className="part" key={i.id}><header><h3>{i.title}</h3><span className={p.status === 'done' ? 'ok' : ''}>{partState(p, i, data.week)}</span></header>
            {p.body.trim() && <p className="said">{p.body}</p>}<Pictures paths={p.images} alt={`${i.title}, picture`} />
            {p.comments.length > 0 && <div className="told"><Mine part={p} act={act} /></div>}
            {p.body.trim() && p.status !== 'sent' && <CommentForm team={team} part={p} setData={setData} act={act} />}
          </article>
        );
      })}
    </details>
  );
}

const Mine = ({ part, act }: { part: PaperPart; act: Act }) => (
  <Margin comments={part.comments}>{c => c.mine && <> <button type="button" className="t" onClick={() => void act(() => deleteComment(c.id))}>Delete<span className="vh"> this comment</span></button></>}</Margin>
);

/** A part a team sent: read it, then "Looks good" or ask for a change. */
function Review({ team, part, setData, act }: { team: PaperTeam; part: PaperPart; setData: (d: GroupPage) => void; act: Act }) {
  const info = partInfo(part.part)!;
  const lead = leadOf(team, part.part);
  return (
    <Row tight margin={<><Mine part={part} act={act} /><Note q="What goes here">{info.goes}</Note></>}>
      <article className="part cur">
        <header><h3><span>{info.title}</span></h3><span>{info.led && lead ? firstName(lead.name) : 'Everyone'}, team {team.no}</span></header>
        {part.part !== 'question' && <p className="by">{teamTitle(team)}</p>}
        <p className="said reading">{part.body}</p>
        <Pictures paths={part.images} alt={`${info.title}, picture`} />
        <CommentForm team={team} part={part} setData={setData} act={act} decide />
      </article>
    </Row>
  );
}

function CommentForm({ team, part, setData, act, decide }: { team: PaperTeam; part: PaperPart; setData: (d: GroupPage) => void; act: Act; decide?: boolean }) {
  const [open, setOpen] = useState(!!decide);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `c-${team.id}-${part.part}`;
  const send = async (decision: 'comment' | 'done' | 'changes') => {
    if (decision !== 'done' && !text.trim()) { setProblem(decision === 'changes' ? 'Write what to change first.' : 'Write a comment first.'); document.getElementById(id)?.focus(); return; }
    setBusy(true); setProblem(null);
    try { const d = await commentPart({ team: team.id, part: part.part, body: text, decision, version: part.version }); setText(''); setOpen(!!decide); setData(d); }
    catch (err) { const m = errorMessage(err); setProblem(m); if (/while you were reading|already answered/.test(m)) await act(async () => { throw new Error(m); }); }
    setBusy(false);
  };
  if (!open) return <button type="button" className="t" onClick={() => setOpen(true)}>Write a comment<span className="vh"> on {partInfo(part.part)!.title}, team {team.no}</span></button>;
  return (
    <div className="fld top14">
      <label className="f" htmlFor={id}>Your comment<span className="vh"> on {partInfo(part.part)!.title}, team {team.no}</span></label>
      <textarea id={id} className="small-box" maxLength={2000} value={text} onChange={e => setText(e.target.value)} aria-invalid={!!problem} aria-describedby={problem ? `${id}-e` : undefined} />
      {problem && <p className="err" id={`${id}-e`} role="alert">{problem}</p>}
      <div className="bs">{decide ? <>
        <button type="button" className="b" disabled={busy} onClick={() => void send('done')}>Looks good</button>
        <button type="button" className="b o" disabled={busy} onClick={() => void send('changes')}>Ask for a change</button>
      </> : <button type="button" className="b o" disabled={busy} onClick={() => void send('comment')}>Send the comment</button>}</div>
    </div>
  );
}

function Attended({ data, act }: { data: GroupPage; act: Act }) {
  const last = Math.min(data.week, LAST_WEEK);
  const [week, setWeek] = useState(last);
  const [busy, setBusy] = useState(false);
  const of = (s: GroupStudent) => s.attendance[week];
  const open = data.students.filter(s => of(s) === undefined);
  const out = data.students.filter(s => of(s) === false);
  const often = data.students.filter(s => missed(s.attendance) > MAY_MISS);
  const mark = async (f: () => Promise<unknown>) => { setBusy(true); await act(f); setBusy(false); };
  return (
    <Row margin={<Note q="Someone missed it?">Write in the group the same day. Most people who leave a course miss two sessions first.</Note>}>
      <h2>Who came?</h2>
      <div className="fld"><label className="f" htmlFor="att-week">Session</label>
        <select id="att-week" value={week} onChange={e => setWeek(Number(e.target.value))}>{WEEKS.slice(0, last).map((w, i) => <option key={w} value={i + 1}>Week {i + 1}: {w}</option>)}</select></div>
      <div className="att">{data.students.map(s => (
        <label className="ch" key={s.id}><input type="checkbox" checked={of(s) === true} disabled={busy} onChange={e => { const on = e.target.checked; void mark(() => setAttendance(s.id, week, on ? true : null)); }} />
          <span>{s.name}{of(s) === false && <small> missed</small>}</span></label>
      ))}</div>
      <p className="cnt" role="status">{open.length === data.students.length ? 'Not marked yet.' : `${data.students.length - open.length - out.length} of ${data.students.length} came.`}{out.length > 0 && ` Missed: ${nameList(out.map(s => firstName(s.name)))}.`}</p>
      {open.length > 0 && open.length < data.students.length && <div className="bs"><button type="button" className="b o" disabled={busy} onClick={() => void mark(async () => { for (const s of open) await setAttendance(s.id, week, false); })}>The other {open.length} missed it</button></div>}
      {often.length > 0 && <p className="top14"><b>Missed more than one session:</b> {nameList(often.map(s => s.name))}. Talk to them about the certificate.</p>}
    </Row>
  );
}
