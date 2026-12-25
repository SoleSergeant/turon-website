import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { useAuth } from '@/hooks/useAuth';
import { draftKey, dropDraft, readDraft, writeDraft } from '@/hooks/useFormAutosave';
import { CONSENT_PROBLEM } from '@/lib/consent';
import { HUB_URL } from '@/lib/domains';
import {
  applyToRound, errorMessage, fetchCurrentRound, fetchMyApplications, updateMyApplication, updateMyProfile,
  type MyApplication, type ProgramRound, type Question,
} from '@/lib/program';
import { roundState, visibleAnswers } from '@/lib/programRules';
import {
  EMPTY_DRAFT, GRADES, REGIONS, STEP_TITLES, firstProblem, stepProblems, stepQuestions, stepsOf, wordCount,
  type ResearchDraft, type StepId,
} from '@/lib/researchForm';
import { tashkentDateTime } from '@/lib/tashkentTime';
import { Failed, Loading, Note, Now, PAPER_THEME, Paper, Row, Tg } from './Paper';
import { useResearchPaths } from './paths';

type User = { id: string; email?: string };

/**
 * research.turon.one/apply: the School's application in four short steps. Nobody signs in before
 * the last one; answers stay on this device until then. ?edit changes a sent application.
 */
export default function ResearchApply() {
  const { user, loading: authLoading } = useAuth();
  const { me } = useResearchPaths();
  const editing = new URLSearchParams(useLocation().search).has('edit');
  const [round, setRound] = useState<ProgramRound | null>();
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false); // signing in on the last step must not reset the form
  const userId = user?.id;

  const load = useCallback(async () => {
    setError(null);
    try {
      const [r, a] = await Promise.all([fetchCurrentRound('research'), userId ? fetchMyApplications('research') : Promise.resolve(null)]);
      setRound(r);
      setApps(a);
    } catch (err) { setError(errorMessage(err)); }
  }, [userId]);
  useEffect(() => { if (!authLoading) void load(); }, [authLoading, load]);

  const mine = apps?.find(a => a.is_current) ?? null;
  let body: React.ReactNode;
  if (error && !started.current) body = <Failed message={error} retry={load} />;
  else if (!started.current && (authLoading || round === undefined || (user && !apps))) body = <Loading />;
  else if (mine && !(editing && mine.is_open && mine.status === 'pending')) return <Navigate to={me} replace />;
  else if (!round || roundState(round) !== 'open') body = <NotOpen round={round ?? null} />;
  else {
    started.current = true;
    body = <Form round={round} user={user as User | null} existing={mine} ready={!user || !!apps} />;
  }
  return <Paper title="Apply" signedIn={!!user}>{body}</Paper>;
}

export function NotOpen({ round }: { round: ProgramRound | null }) {
  const { at } = useResearchPaths();
  const state = roundState(round);
  const [title, text] = state === 'upcoming' ? [`Applications open on ${tashkentDateTime(round!.opens_at!)}`, 'For the Research School, grades 8–11. The form takes about 10 minutes.']
    : state === 'closed' ? ['Applications for the School are closed', 'The competition comes next. Anyone from grade 8 up can enter it.']
    : ['Applications aren’t open yet', 'Dates aren’t set yet. We’ll post them on Telegram first.'];
  return (
    <Row margin={<Note q="Want to be ready?">Think of one thing in your village, school or town you’d like to understand.</Note>}>
      <h1 className="sm">Apply to the Research School</h1>
      <Now title={title} text={text}><Tg>{state === 'closed' ? 'Tell me when it opens' : 'Follow on Telegram'}</Tg><a className="t" href={at('about')}>See how it works</a></Now>
    </Row>
  );
}

const NOTES: Record<StepId, React.ReactNode> = {
  about: <><Note q="No rush">Your answers are saved on this device as you type.</Note><Note q="How do you choose?">Curiosity and effort. Not grades, not English.</Note></>,
  write: <><Note q="What are you looking for?">A real question of yours. “Why is the canal always full of litter?” beats a big speech.</Note><Note q="Grammar?">We don’t score it.</Note></>,
  choose: <Note q="What if I miss one?">You can miss one session. We share the recording afterwards.</Note>,
  check: <><Note q="Under 18?">If we accept you, you’ll get a link for a parent to give permission.</Note><Note q="After you send it">You can still change your answers until applications close.</Note></>,
};

interface Saved { data: ResearchDraft; step: number }
const fromApplication = (a: MyApplication): ResearchDraft => {
  const m = a.members.find(x => x.is_me);
  return { name: m?.full_name ?? '', grade: m?.grade ?? '', school: m?.school ?? '', region: m?.city ?? '', answers: a.answers };
};

function Form({ round, user, existing, ready }: { round: ProgramRound; user: User | null; existing: MyApplication | null; ready: boolean }) {
  const { apply, me } = useResearchPaths();
  const navigate = useNavigate();
  const form = `research:${round.id}`;
  const guest = draftKey(form, 'guest');
  const key = existing ? null : draftKey(form, user?.id ?? 'guest');

  const [restored] = useState<Saved | null>(() => (existing ? null : (user && readDraft<Saved>(draftKey(form, user.id))) || readDraft<Saved>(guest)));
  const [d, setD] = useState<ResearchDraft>(() => (existing ? fromApplication(existing) : { ...EMPTY_DRAFT, ...restored?.data }));
  const steps = stepsOf(round.questions, d.answers);
  const [at, setAt] = useState(() => (existing ? steps.length : Math.min(restored?.step ?? 1, steps.length)));
  const [kept, setKept] = useState(!!restored);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(!!existing);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const step = steps[Math.min(at, steps.length) - 1];

  // Kept on this device. After signing in the draft belongs to the account, not to the next visitor.
  const sent = useRef(false);
  const text = JSON.stringify({ data: d, step: at });
  const empty = text === JSON.stringify({ data: EMPTY_DRAFT, step: 1 });
  useEffect(() => {
    if (!key || sent.current || empty) return;
    writeDraft(key, JSON.parse(text));
    if (key !== guest) dropDraft(guest);
  }, [key, guest, text, empty]);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const go = (n: number) => {
    setErrors({}); setProblem(null); setAt(n);
    requestAnimationFrame(() => { window.scrollTo(0, 0); titleRef.current?.focus({ preventScroll: true }); });
  };
  const showErrors = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  };
  const clear = (k: string) => { if (errors[k]) setErrors(({ [k]: _fixed, ...rest }) => rest); };
  const set = (k: 'name' | 'grade' | 'school' | 'region') => (v: string) => { setD(x => ({ ...x, [k]: v })); clear(k); };
  const answer = (id: string, v: string) => { clear(id); setD(x => ({ ...x, answers: { ...x.answers, [id]: v } })); };
  const startAgain = () => { if (key) dropDraft(key); dropDraft(guest); setD(EMPTY_DRAFT); setKept(false); go(1); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step !== 'check') {
      const found = stepProblems(step, d, round.questions);
      if (Object.keys(found).length) showErrors(found); else go(at + 1);
      return;
    }
    if (!user || busy) return;
    const bad = firstProblem(d, round.questions);
    if (bad) { go(steps.indexOf(bad) + 1); showErrors(stepProblems(bad, d, round.questions)); return; }
    if (!consent) { showErrors({ consent: CONSENT_PROBLEM }); return; }
    setBusy(true); setProblem(null);
    try {
      const answers = visibleAnswers(round.questions, d.answers);
      const mine = existing?.members.find(m => m.is_me);
      const profile = { full_name: d.name.trim(), email: user.email ?? '', phone: mine?.phone ?? '', telegram: mine?.telegram ?? '', school: d.school.trim(), grade: d.grade, city: d.region };
      if (existing) {
        await updateMyProfile(existing.my_member_id, profile);
        await updateMyApplication(existing.id, null, answers);
      } else await applyToRound(round.id, null, answers, profile);
      sent.current = true;
      if (key) dropDraft(key);
      dropDraft(guest);
      navigate(me, { replace: true });
    } catch (err) {
      setProblem(errorMessage(err));
      setBusy(false);
    }
  };

  const rows: [string, string, StepId][] = [
    ['Name', d.name, 'about'], ['Grade', d.grade, 'about'], ['School', d.school, 'about'], ['Region', d.region, 'about'],
    ...(['write', 'choose'] as const).flatMap(s => stepQuestions(round.questions, s, d.answers).map(q => [q.label, d.answers[q.id] ?? '', s] as [string, string, StepId])),
  ];
  const back = at > 1 && <button type="button" className="t" onClick={() => go(at - 1)}>Back</button>;

  return (
    <Row margin={NOTES[step]}>
      <h1 className="sm" ref={titleRef} tabIndex={-1}>{existing ? 'Change your application' : 'Apply to the Research School'}</h1>
      <p className="prog top14">Step {steps.indexOf(step) + 1} of {steps.length}: {STEP_TITLES[step]}</p>
      <div className="bar" aria-hidden><i style={{ width: `${((steps.indexOf(step) + 1) / steps.length) * 100}%` }} /></div>
      {kept && step !== 'check' && <p className="small">We kept your answers on this device. <button type="button" className="t" onClick={startAgain}>Not yours? Start again</button></p>}
      <form onSubmit={submit} noValidate>
        {step === 'about' && <>
          <Text id="name" label="Your full name" value={d.name} onChange={set('name')} error={errors.name} autoComplete="name" max={120} />
          <Select id="grade" label="Grade" options={GRADES} value={d.grade} onChange={set('grade')} error={errors.grade} />
          <div aria-live="polite">
            {d.grade === 'Finished school' && <Now title="The School is for grades 8–11" text="The competition is open to you, with no upper age limit."><Tg>Tell me when it opens</Tg></Now>}
            {d.grade === '7 or below' && <Now title="You can join from grade 8" text="We’d love to see you then. You can already come and watch the live final." />}
          </div>
          <Text id="school" label="School" value={d.school} onChange={set('school')} error={errors.school} autoComplete="organization" max={160} />
          <Select id="region" label="Region" options={REGIONS} value={d.region} onChange={set('region')} error={errors.region} />
        </>}
        {(step === 'write' || step === 'choose') && stepQuestions(round.questions, step, d.answers).map(q => (
          <Answer key={q.id} q={q} value={d.answers[q.id] ?? ''} onChange={v => answer(q.id, v)} error={errors[q.id]} />
        ))}
        {step === 'check' && <>
          <dl>{rows.map(([label, value, s]) => (
            <div key={label}><dt>{label}</dt><dd className="whitespace-pre-line">{value || 'Not answered'}</dd>
              <button type="button" className="t" aria-label={`Change: ${label}`} onClick={() => go(steps.indexOf(s) + 1)}>Change</button></div>
          ))}</dl>
          {user && <>
            <div className="top14">
              <label className="ch">
                <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} aria-invalid={!!errors.consent} aria-describedby={errors.consent ? 'consent-e' : undefined} />
                <span>I’m 16 or older, or my parent or guardian agrees that I send this. <a href={`${HUB_URL}/privacy`} target="_blank" rel="noopener noreferrer">How we use your details</a></span>
              </label>
              {errors.consent && <p className="err" id="consent-e">{errors.consent}</p>}
            </div>
            <p className="small">Signed in as {user.email}.</p>
          </>}
        </>}
        {problem && <p className="err" role="alert">{problem}</p>}
        <div className="bs">
          {step !== 'check' ? <button className="b">Continue</button>
            : user && <button className="b" disabled={busy || !ready}>{busy ? 'Sending…' : existing ? 'Save changes' : 'Send application'}</button>}
          {back}
        </div>
      </form>
      {step === 'check' && !user && (
        <div className="gap">
          <ProgramSignIn t={PAPER_THEME} returnTo={apply} title="Sign in to send it"
            intro="So you can come back, change your answers and see our reply. New here? Google works at once. With email, open the link we send in this browser." />
        </div>
      )}
    </Row>
  );
}

const Err = ({ id, text }: { id: string; text?: string }) => (text ? <p className="err" id={`${id}-e`}>{text}</p> : null);

function Text({ id, label, value, onChange, error, autoComplete, max }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; autoComplete?: string; max: number }) {
  return (
    <div className="fld"><label className="f" htmlFor={id}>{label}</label>
      <input id={id} value={value} maxLength={max} autoComplete={autoComplete} onChange={e => onChange(e.target.value)} className={error ? 'bad' : ''} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} />
      <Err id={id} text={error} /></div>
  );
}
function Select({ id, label, options, value, onChange, error }: { id: string; label: string; options: string[]; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <div className="fld"><label className="f" htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={e => onChange(e.target.value)} className={error ? 'bad' : ''} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined}>
        <option value="">Choose</option>
        {/* A value saved before the list changed stays selectable. */}
        {(value && !options.includes(value) ? [value, ...options] : options).map(o => <option key={o}>{o}</option>)}
      </select>
      <Err id={id} text={error} /></div>
  );
}
function Answer({ q, value, onChange, error }: { q: Question; value: string; onChange: (v: string) => void; error?: string }) {
  const id = `q-${q.id}`;
  const label = <>{q.label}{!q.required && ' (optional)'}</>;
  if (q.type === 'choice') {
    return (
      <fieldset className="fld f" aria-describedby={error ? `${id}-e` : undefined}><legend>{label}</legend>
        {q.help && <p className="help">{q.help}</p>}
        {(q.options ?? []).map((o, i) => (
          <label className="ch" key={o}><input type="radio" name={id} checked={value === o} onChange={() => onChange(o)} aria-invalid={!!error && i === 0} /><span>{o}</span></label>
        ))}
        <Err id={id} text={error} />
      </fieldset>
    );
  }
  const about = [q.help && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined;
  const shared = { id, value, 'aria-invalid': !!error, 'aria-describedby': about, className: error ? 'bad' : '' };
  const words = wordCount(value);
  return (
    <div className="fld"><label className="f" htmlFor={id}>{label}</label>
      {q.help && <p className="help" id={`${id}-h`}>{q.help}</p>}
      {q.type === 'long'
        ? <><textarea {...shared} maxLength={5000} onChange={e => onChange(e.target.value)} /><p className="cnt">{words} {words === 1 ? 'word' : 'words'}</p></>
        : <input {...shared} maxLength={500} onChange={e => onChange(e.target.value)} />}
      <Err id={id} text={error} /></div>
  );
}
