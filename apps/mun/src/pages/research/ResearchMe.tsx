import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { useAuth } from '@/hooks/useAuth';
import { errorMessage, fetchCurrentRound, fetchMyApplications, leaveTeam, type MyApplication, type ProgramRound } from '@/lib/program';
import { matchAnswers, roundState } from '@/lib/programRules';
import { myGroups, myResearchPlace, mySchool, researchStep } from '@/lib/research';
import { sessionOf, sessionTime, type School } from '@/lib/researchSchool';
import { thingsToDo, type ResearchPlace } from '@/lib/researchForm';
import { tashkentDateTime } from '@/lib/tashkentTime';
import { Failed, Loading, MAIL, Note, Now, PAPER_THEME, Paper, Row, Tg } from './Paper';
import { NotOpen } from './ResearchApply';
import { SchoolHome } from './SchoolHome';
import { useInside } from './useSchool';
import { useResearchPaths } from './paths';

interface Data { round: ProgramRound | null; app: MyApplication | null; place: ResearchPlace | null; school: School | null; leads: boolean }

/** research.turon.one/me: "My paper". What follows an application, then the team's paper through the School's eight weeks. */
export default function ResearchMe() {
  const { user, loading: authLoading, logout } = useAuth();
  const { me, group, print } = useResearchPaths();
  const inside = useInside();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = user?.id;

  const load = useCallback(async () => {
    setError(null);
    try {
      const [round, apps] = await Promise.all([fetchCurrentRound('research'), fetchMyApplications('research')]);
      // The last result stays here until the next round opens.
      const app = apps.find(a => a.is_current) ?? (roundState(round) === 'open' ? null : apps[0] ?? null);
      const place = app?.status === 'accepted' && app.is_current ? await myResearchPlace() : null;
      const accepted = apps.some(a => a.status === 'accepted');
      const [school, groups] = await Promise.all([accepted ? mySchool() : null, myGroups()]);
      setData({ round, app, place, school, leads: groups.some(g => g.mine) });
    } catch (err) { setError(errorMessage(err)); }
  }, []);
  useEffect(() => { if (userId) void load(); else setData(null); }, [userId, load]);

  // The School's own page from week 1 on; afterwards it stays, to read, until the next application is sent.
  const inSchool = !!(data?.app && data.app.status === 'accepted' && data.school && (data.place ? data.school.week >= 1 : data.school.team));
  const account = user && <>
    {data?.leads && <Note q="You lead a group"><Link className="t" to={group}>Open my group</Link></Note>}
    {!inSchool && data?.school?.team && !data.school.is_current && <Note q="Your paper from last time"><Link className="t" to={print}>Open it</Link></Note>}
    <Note q="Not you?">You’re signed in as {user.email}. <button type="button" className="t" onClick={() => void logout()}>Sign out</button></Note>
  </>;
  let body: React.ReactNode;
  if (authLoading) body = <Loading />;
  else if (!user) body = (
    <Row margin={<Note q="One page for everyone">Your application, and later your paper, both live here.</Note>}>
      <h1 className="sm">My paper</h1>
      <div className="top14"><ProgramSignIn t={PAPER_THEME} returnTo={me} title="Sign in" intro="Use the account you applied with." /></div>
    </Row>
  );
  else if (error) body = <Failed message={error} retry={load} />;
  else if (!data) body = <Loading />;
  // One sign-in opens the right page: a group leader without an application gets their group.
  else if (!data.app && data.leads) return <Navigate to={group} replace />;
  else if (!data.app) body = roundState(data.round) === 'open' ? <NotApplied round={data.round!} account={account} /> : <NotOpen round={data.round} />;
  else if (inSchool) body = (
    <SchoolHome school={data.school!} account={account}
      todo={data.place && thingsToDo(data.place).length > 0 ? <Checklist place={data.place} setPlace={place => setData({ ...data, place })} left /> : null} />
  );
  else body = <Status app={data.app} round={data.round} place={data.place} school={data.school} account={account} reload={load} setPlace={place => setData({ ...data, place })} />;

  return <Paper title="My paper" signedIn={!!user} current="me" noindex inside={inSchool ? inside : undefined}>{body}</Paper>;
}

const NotApplied = ({ round, account }: { round: ProgramRound; account: React.ReactNode }) => {
  const { apply, at } = useResearchPaths();
  return (
    <Row margin={account}>
      <h1 className="sm">You haven’t applied yet</h1>
      <Now title="Applications for the Research School are open" text={`For grades 8–11. It takes about 10 minutes. Open until ${tashkentDateTime(round.closes_at!)}.`}>
        <Link className="b" to={apply}>Apply to the School</Link><a className="t" href={at('about')}>See how it works</a>
      </Now>
    </Row>
  );
};

function Status({ app, round, place, school, account, reload, setPlace }: {
  app: MyApplication; round: ProgramRound | null; place: ResearchPlace | null; school: School | null; account: React.ReactNode; reload: () => Promise<void>; setPlace: (p: ResearchPlace) => void;
}) {
  const { apply, at } = useResearchPaths();
  const me = app.members.find(m => m.is_me);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const withdraw = async () => {
    setBusy(true); setProblem(null);
    try { await leaveTeam(app.id); await reload(); } catch (err) { setProblem(errorMessage(err)); }
    setBusy(false);
  };
  const sent = (
    <details className="sent">
      <summary>What you sent</summary>
      <dl>
        {[['Name', me?.full_name], ['Grade', me?.grade], ['School', me?.school], ['Region', me?.city]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        {matchAnswers(app.is_current && round ? round.questions : [], app.answers).map(x => <div key={x.label}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}
      </dl>
    </details>
  );

  if (app.status === 'accepted') {
    if (place) return <Accepted place={place} school={school} setPlace={setPlace} account={account} sent={sent} />;
    return <Row margin={account}><h1 className="sm">You had a place in {app.round_name ?? 'an earlier School'}</h1><p className="lead top14">Nothing to do now. We’ll post what comes next on Telegram.</p>{sent}</Row>;
  }
  if (app.status === 'waitlisted') return (
    <Row margin={<><Note q="What are my chances?">We can’t say, and we won’t guess. Places do open when people don’t confirm.</Note><Note q="If no place opens">You can enter the competition without the School.</Note>{account}</>}>
      <h1 className="sm">You’re on the waiting list</h1>
      <Now title="Nothing to do now" text="If someone can’t take their place, we’ll offer it to you here and by email."><Tg>Follow on Telegram</Tg><a className="t" href={at('claims')}>See example claims</a></Now>
      {sent}
    </Row>
  );
  if (app.status === 'rejected') return (
    <Row margin={<><Note q="Can I apply again?">Yes, for the next School.</Note>{account}</>}>
      <h1 className="sm">We couldn’t offer you a place this time</h1>
      <p className="lead top14">It isn’t a judgement of your question, which we hope you’ll still answer.</p>
      <Now title="You can still do research with us" text="The competition has no limit on entries, and you don’t need the School first."><Tg>Tell me when it opens</Tg><a className="t" href={at('claims')}>See example claims</a></Now>
      {sent}
    </Row>
  );
  return (
    <Row margin={<>
      <Note q="Changed your mind?">You can withdraw, no reason needed. {app.is_open && !asking && <button type="button" className="t" onClick={() => setAsking(true)}>Withdraw my application</button>}
        {!app.is_open && <>Write to <a className="t" href={`mailto:${MAIL}`}>{MAIL}</a>.</>}</Note>{account}</>}>
      <h1 className="sm">We have your application</h1>
      {asking && (
        <Now title="Withdraw your application?" text="We’ll delete your answers. You can apply again while applications are open.">
          <button type="button" className="b" disabled={busy} onClick={() => void withdraw()}>Yes, withdraw it</button>
          <button type="button" className="t" onClick={() => setAsking(false)}>Keep it</button>
          {problem && <p className="err" role="alert">{problem}</p>}
        </Now>
      )}
      {!asking && (
        <Now title="Nothing to do now" text={app.is_open ? `We’ll reply here and by email after applications close. You can change your answers until ${tashkentDateTime(app.closes_at!)}.` : 'Applications have closed. We’ll reply here and by email.'}>
          {app.is_open && <Link className="b" to={`${apply}?edit`}>Change my answers</Link>}
          <Tg className={app.is_open ? 't' : 'b'}>Follow on Telegram</Tg>
        </Now>
      )}
      <h2>What happens next</h2>
      <ol className="rules"><li>We read your answers for curiosity and effort.</li><li>We reply to everyone, yes or no.</li><li>If you have a place, you’ll see a short list of things to do here.</li></ol>
      {sent}
    </Row>
  );
}

const Tick = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" aria-hidden="true"><path d="M4 13l5 5L20 6" /></svg>;

function Accepted({ place, school, setPlace, account, sent }: { place: ResearchPlace; school: School | null; setPlace: (p: ResearchPlace) => void; account: React.ReactNode; sent: React.ReactNode }) {
  const todo = thingsToDo(place);
  const first = school ? sessionOf(school.sessions, 1) : null;
  const when = first?.starts_at ? `Week 1 is in Fergana on ${sessionTime(first.starts_at)}${first.place ? `, ${first.place}` : ''}.` : null;
  return (
    <Row margin={<><Note q="Can’t come to Fergana?">Tell us early. We’ll look for a way together. <a className="t" href={`mailto:${MAIL}`}>Write to us</a></Note>{account}</>}>
      <h1 className="sm">You have a place</h1>
      <div aria-live="polite">
        {todo.length > 0
          ? <Now title={`${todo.length} ${todo.length === 1 ? 'thing' : 'things'} to do before week 1`} text={<>{place.confirm_by ? `It takes a few minutes. Please finish by ${tashkentDateTime(place.confirm_by)}, or we may offer the place to someone who is waiting.` : 'It takes a few minutes.'}{when && <><br />{when}</>}</>} />
          : <Now title="You’re ready" text={when ?? (place.group_url ? 'Week 1 is in Fergana. We’ll send the address and the time to the group.' : 'Week 1 is in Fergana. The link to your group will appear here.')} />}
      </div>
      <Checklist place={place} setPlace={setPlace} />
      {sent}
    </Row>
  );
}

/** I commit, a parent's permission, the Telegram group. `left`: only what is still to do. */
function Checklist({ place, setPlace, left }: { place: ResearchPlace; setPlace: (p: ResearchPlace) => void; left?: boolean }) {
  const { at } = useResearchPaths();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const link = `${window.location.origin}${at(`parent/${place.parent_code}`)}`;
  const step = async (s: Parameters<typeof researchStep>[0]) => {
    setBusy(true); setProblem(null);
    try { setPlace(await researchStep(s)); } catch (err) { setProblem(errorMessage(err)); }
    setBusy(false);
  };
  // Blocked clipboard (some in-app browsers): the link itself is on the page to copy by hand.
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); document.querySelector<HTMLInputElement>('#parent-link')?.select(); } };
  const li = (done: boolean, title: string, text: React.ReactNode, actions?: React.ReactNode) => (
    left && done ? null : <li><span className={`box${done ? ' y' : ''}`}>{done && <Tick />}</span><div><h3>{title}{done && <span className="vh"> (done)</span>}</h3><p>{text}</p>{actions}</div></li>
  );
  const parentDone = !!(place.adult_at || place.parent_agreed_at);

  return (
    <>
      {problem && <p className="err" role="alert">{problem}</p>}
      <ul className="todo">
        {li(!!place.committed_at, 'Say you’re in', 'One weekend session a week for 8 weeks. You can miss one and still get the certificate.',
          !place.committed_at && <div className="bs"><button type="button" className="b" disabled={busy} onClick={() => void step('commit')}>I commit</button></div>)}
        {li(parentDone, 'Ask a parent for permission',
          place.adult_at ? 'You’re 18 or older, so you don’t need it.' : place.parent_agreed_at ? 'We have it.'
            : place.parent_withdrawn_at ? 'Your parent took their permission back. Talk to them, or write to us. The same link works again.'
            : 'Send this link to a parent. They need no account, and it takes a minute.',
          place.adult_at ? <button type="button" className="t" disabled={busy} onClick={() => void step('minor')}>I’m under 18</button>
            : !place.parent_agreed_at && <>
              <input id="parent-link" className="link" readOnly value={link} aria-label="Link for your parent" onFocus={e => e.target.select()} />
              <div className="bs">
                <button type="button" className="b" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy the link'}</button>
                <Tg className="b o" href={`https://t.me/share/url?url=${encodeURIComponent(link)}`}>Send on Telegram</Tg>
                <button type="button" className="t" disabled={busy} onClick={() => void step('adult')}>I’m 18 or older</button>
              </div>
            </>)}
        {li(!!(place.group_url && place.group_opened_at), 'Join your group',
          place.group_url ? 'Your workshop group on Telegram, with your group leader and a Turon coordinator.' : 'The link to your Telegram group will appear here before week 1.',
          place.group_url && <div className="bs"><Tg className={place.group_opened_at ? 't' : 'b'} href={place.group_url} onClick={() => { if (!place.group_opened_at) void step('group'); }}>{place.group_opened_at ? 'Open the group' : 'Join on Telegram'}</Tg></div>)}
      </ul>
    </>
  );
}
