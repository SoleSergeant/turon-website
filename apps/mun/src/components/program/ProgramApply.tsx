import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, Hourglass, Loader2, LogOut, Pencil, UserMinus, Users, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  applyToRound, fetchCurrentRound, fetchMyApplications, joinTeam, leaveTeam, removeTeamMember, updateMyApplication, updateMyProfile,
  type MyApplication, type Profile, type ProgramMember, type ProgramProject, type ProgramRound, type ProgramStatus, type Question,
  errorMessage,
} from '@/lib/program';
import { APPLICANT_STATUS, formatWhen, normaliseCode, roundState, visibleAnswers, visibleQuestions } from '@/lib/programRules';
import GuardianConsent from '@/components/GuardianConsent';
import { CONSENT_PROBLEM, consentMissing } from '@/lib/consent';
import { draftKey, readDraft, useDraft } from '@/hooks/useFormAutosave';
import ProgramSignIn from './ProgramSignIn';
import type { ApplyTheme } from './theme';
import LoadFailed from '@/components/LoadFailed';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import { confirmAction } from '@/components/admin/ConfirmDialog';

export interface ApplyCopy {
  /** Under the title, before signing in. */
  intro: string;
  /** "School" or "School or university". */
  schoolLabel: string;
  /** Telegram link for "follow for updates" when the round isn't open. */
  updatesUrl?: string;
}

interface Props {
  project: ProgramProject;
  name: string;
  t: ApplyTheme;
  /** This page's path, for the sign-in return (e.g. /apply or /vibe/apply). */
  returnTo: string;
  copy: ApplyCopy;
  /** Answers a new application starts with (team.turon.one: the role from /apply?role=…). */
  prefill?: (questions: Question[]) => Record<string, string>;
}

const STATUS_ICON: Record<ProgramStatus, typeof Clock> = { pending: Clock, accepted: CheckCircle2, waitlisted: Hourglass, rejected: XCircle };
const STATUS_TONE: Record<ProgramStatus, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-900',
  accepted: 'border-green-200 bg-green-50 text-green-900',
  waitlisted: 'border-orange-200 bg-orange-50 text-orange-900',
  rejected: 'border-slate-200 bg-slate-50 text-slate-800',
};

const emptyProfile = (name = '', email = ''): Profile => ({ full_name: name, email, phone: '', telegram: '', school: '', grade: '', city: '' });
const profileOf = (m: ProgramMember | undefined, fallbackEmail: string): Profile => ({
  full_name: m?.full_name ?? '', email: fallbackEmail || m?.email || '', phone: m?.phone ?? '', telegram: m?.telegram ?? '',
  school: m?.school ?? '', grade: m?.grade ?? '', city: m?.city ?? '',
});
const trimProfile = (p: Profile): Profile => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, (v ?? '').trim()])) as unknown as Profile;
const phoneProblem = (p: Profile) => p.phone.replace(/\D/g, '').length < 7 && 'Please enter a phone number we can call.';

/** Sign in → apply (or join a team) → status. Shared by vibe.turon.one/apply and research.turon.one/apply. */
export default function ProgramApply({ project, name, t, returnTo, copy, prefill }: Props) {
  const { user, loading: authLoading, logout } = useAuth();
  const [round, setRound] = useState<ProgramRound | null>(null);
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const r = await fetchCurrentRound(project);
      setRound(r);
      setApps(user ? await fetchMyApplications(project) : null);
    } catch (err) {
      setLoadError(errorMessage(err) || 'Something went wrong. Please reload the page.');
    } finally {
      setLoading(false);
    }
  }, [project, user]);

  useEffect(() => { if (!authLoading) load(); }, [authLoading, load]);

  const state = roundState(round);
  const mine = useMemo(() => (round && apps ? apps.find(a => a.round_id === round.id) ?? null : null), [apps, round]);
  const teams = project === 'vibe' && (round?.team_max ?? 1) > 1;

  const closesLine = round && state === 'open' && round.closes_at ? `Applications close ${formatWhen(round.closes_at)}.` : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className={`${t.heading} text-3xl sm:text-4xl`}>Apply to {name}</h1>
        {round && <p className={`mt-2 text-base ${t.muted}`}>{round.name}{closesLine ? ` · ${closesLine}` : ''}</p>}
        {!user && !authLoading && <p className={`mt-3 max-w-xl text-base leading-relaxed ${t.muted}`}>{copy.intro}</p>}
      </div>

      {loading || authLoading ? (
        <div className="flex justify-center py-16"><Loader2 className={`h-7 w-7 animate-spin ${t.accentText}`} aria-label="Loading" /></div>
      ) : loadError ? (
        <LoadFailed what="the application form" onRetry={() => { setLoading(true); load(); }} />
      ) : !user ? (
        state === 'open' || showSignIn ? (
          <ProgramSignIn t={t} returnTo={returnTo} intro={state === 'open' ? 'Sign in or create an account to start your application.' : 'Sign in to see your application.'} />
        ) : (
          <ClosedCard t={t} round={round} state={state} updatesUrl={copy.updatesUrl} onSignIn={() => setShowSignIn(true)} />
        )
      ) : mine ? (
        <StatusView t={t} app={mine} round={round!} teams={teams} open={state === 'open'} userEmail={user.email ?? ''} schoolLabel={copy.schoolLabel} reload={load} />
      ) : state === 'open' ? (
        <NewApplication t={t} round={round!} teams={teams} prefill={prefill} draft={draftKey(`${project}:${round!.id}`, user.id)} userName={user.user_metadata?.full_name ?? ''} userEmail={user.email ?? ''} schoolLabel={copy.schoolLabel} reload={load} />
      ) : (
        <ClosedCard t={t} round={round} state={state} updatesUrl={copy.updatesUrl} />
      )}

      {user && !authLoading && (
        <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${t.muted}`}>
          <span className="break-all">Signed in as {user.email}</span>
          <button type="button" onClick={() => logout()} className={`inline-flex items-center gap-1 font-medium ${t.link}`}>
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </p>
      )}
    </div>
  );
}

function ClosedCard({ t, round, state, updatesUrl, onSignIn }: {
  t: ApplyTheme; round: ProgramRound | null; state: ReturnType<typeof roundState>; updatesUrl?: string; onSignIn?: () => void;
}) {
  const title = state === 'upcoming' ? 'Applications are not open yet' : state === 'closed' ? 'Applications are closed' : 'Applications are not open';
  const text = state === 'upcoming' && round?.opens_at
    ? `Applications open ${formatWhen(round.opens_at)}.`
    : state === 'closed'
      ? 'This round has closed. Follow us for the next one.'
      : 'We will announce the dates soon.';
  return (
    <div className={t.card}>
      <h2 className={`${t.heading} text-xl`}>{title}</h2>
      <p className={`mt-2 ${t.muted}`}>{text}</p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {updatesUrl && <a href={updatesUrl} target="_blank" rel="noopener noreferrer" className={t.primary}>Get updates on Telegram</a>}
        {onSignIn && <button type="button" onClick={onSignIn} className={t.secondary}>Already applied? Sign in</button>}
      </div>
    </div>
  );
}

// ── Form pieces ─────────────────────────────────────────────────────────

function ProfileFields({ t, value, onChange, schoolLabel }: { t: ApplyTheme; value: Profile; onChange: (p: Profile) => void; schoolLabel: string }) {
  const field = (key: keyof Profile, label: string, opts: { required?: boolean; readOnly?: boolean; type?: string; auto?: string; hint?: string; placeholder?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'] } = {}) => (
    <label className="block text-sm">
      <span className={t.label}>{label}{opts.required && <span className={t.accentText}> *</span>}</span>
      <input
        id={`profile-${key}`}
        required={opts.required}
        readOnly={opts.readOnly}
        type={opts.type ?? 'text'}
        value={value[key]}
        onChange={e => onChange({ ...value, [key]: e.target.value })}
        autoComplete={opts.auto}
        inputMode={opts.inputMode}
        placeholder={opts.placeholder}
        className={t.input}
      />
      {opts.hint && <span className={`mt-1 block text-xs ${t.muted}`}>{opts.hint}</span>}
      <FieldProblem of={`profile-${key}`} />
    </label>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {field('full_name', 'Full name', { required: true, auto: 'name' })}
      {field('email', 'Email', { readOnly: true, type: 'email', auto: 'email', hint: 'From your account' })}
      {field('phone', 'Phone', { required: true, type: 'tel', auto: 'tel', placeholder: '+998 90 123 45 67', inputMode: 'tel' })}
      {field('telegram', 'Telegram username', { placeholder: '@username' })}
      {field('school', schoolLabel, { required: true, auto: 'organization' })}
      {field('grade', 'Grade or year')}
      {field('city', 'City', { auto: 'address-level2' })}
    </div>
  );
}

/**
 * The questions this applicant is asked: the ones for everyone first, then
 * each group asked only after a certain answer (on team.turon.one: a role's
 * own questions), under "For <answer>". Groups appear as soon as the answer
 * is picked and disappear when it changes.
 */
function AnswerFields({ t, questions, value, onChange }: { t: ApplyTheme; questions: Question[]; value: Record<string, string>; onChange: (a: Record<string, string>) => void }) {
  const shown = visibleQuestions(questions, value);
  if (!shown.length) return null;
  const everyone = shown.filter(q => !q.show_if);
  const groups: { answer: string; qs: Question[] }[] = [];
  for (const q of shown) {
    if (!q.show_if) continue;
    const answer = (value[q.show_if.question] ?? '').trim();
    const g = groups.find(x => x.answer === answer);
    if (g) g.qs.push(q); else groups.push({ answer, qs: [q] });
  }
  return (
    <div className="space-y-5">
      <QuestionList t={t} questions={everyone} value={value} onChange={onChange} />
      {groups.map(g => (
        <section key={g.answer} aria-label={`For ${g.answer}`} className="space-y-5 border-t border-black/10 pt-5">
          <div>
            <h3 className={`${t.label} text-base`}>For {g.answer}</h3>
            <p className={`text-xs ${t.muted}`}>Because you chose {g.answer}.</p>
          </div>
          <QuestionList t={t} questions={g.qs} value={value} onChange={onChange} />
        </section>
      ))}
    </div>
  );
}

function QuestionList({ t, questions, value, onChange }: { t: ApplyTheme; questions: Question[]; value: Record<string, string>; onChange: (a: Record<string, string>) => void }) {
  const set = (id: string, v: string) => onChange({ ...value, [id]: v });
  return (
    <>
      {questions.map(q => {
        const id = `q-${q.id}`;
        const label = <>{q.label}{q.required && <span className={t.accentText}> *</span>}</>;
        const help = q.help ? <span id={`${id}-help`} className={`mt-1 block text-xs ${t.muted}`}>{q.help}</span> : null;
        if (q.type === 'choice') {
          return (
            <fieldset key={q.id} aria-describedby={q.help ? `${id}-help` : undefined}>
              <legend className={`${t.label} text-sm`}>{label}</legend>
              {help}
              <div className="mt-2 space-y-2">
                {(q.options ?? []).map(o => (
                  <label key={o} className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${value[q.id] === o ? 'border-current' : 'border-black/10'} ${t.body}`}>
                    <input type="radio" name={id} value={o} checked={value[q.id] === o} onChange={() => set(q.id, o)} required={q.required} className="h-5 w-5 shrink-0" />
                    {o}
                  </label>
                ))}
              </div>
              <FieldProblem of={id} />
            </fieldset>
          );
        }
        return (
          <label key={q.id} htmlFor={id} className="block text-sm">
            <span className={t.label}>{label}</span>
            {q.type === 'long'
              ? <textarea id={id} rows={5} value={value[q.id] ?? ''} onChange={e => set(q.id, e.target.value)} required={q.required} aria-describedby={q.help ? `${id}-help` : undefined} className={t.input} />
              : <input id={id} value={value[q.id] ?? ''} onChange={e => set(q.id, e.target.value)} required={q.required} aria-describedby={q.help ? `${id}-help` : undefined} className={t.input} />}
            {help}
            <FieldProblem of={id} />
          </label>
        );
      })}
    </>
  );
}

function useAction(t: ApplyTheme) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(errorMessage(err) || 'Something went wrong. Please try again.');
      requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const errorBox = <div ref={ref} aria-live="polite">{error && <p role="alert" className={t.error}>{error}</p>}</div>;
  return { busy, run, setError, errorBox };
}

// ── New application / join a team ───────────────────────────────────────

function NewApplication({ t, round, teams, userName, userEmail, schoolLabel, reload, prefill, draft }: {
  /** Where this browser keeps the answers until they are sent. */
  draft: string;
  t: ApplyTheme; round: ProgramRound; teams: boolean; userName: string; userEmail: string; schoolLabel: string; reload: () => Promise<void>;
  prefill?: (questions: Question[]) => Record<string, string>;
}) {
  const [saved] = useState(() => readDraft<{ mode: 'apply' | 'join'; profile: Profile; teamName: string; answers: Record<string, string>; code: string }>(draft));
  const [mode, setMode] = useState<'apply' | 'join'>(teams && saved?.mode === 'join' ? 'join' : 'apply');
  const [profile, setProfile] = useState<Profile>({ ...emptyProfile(userName, userEmail), ...saved?.profile, email: userEmail });
  const [teamName, setTeamName] = useState(saved?.teamName ?? '');
  // The role in the link (/apply?role=…) wins over the one in the draft.
  const [answers, setAnswers] = useState<Record<string, string>>(() => ({ ...saved?.answers, ...prefill?.(round.questions) }));
  const [code, setCode] = useState(saved?.code ?? '');
  const dropDraft = useDraft(draft, { mode, profile, teamName, answers, code });
  const [consent, setConsent] = useState(false);
  const { busy, run, setError, errorBox } = useAction(t);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => mode === 'apply'
      ? applyToRound(round.id, teams ? teamName.trim() : null, visibleAnswers(round.questions, answers), trimProfile(profile))
      : joinTeam(normaliseCode(code), trimProfile(profile)));
    if (ok) { dropDraft(); await reload(); }
  };

  return (
    <CheckedForm
      onSubmit={submit}
      className="space-y-6"
      check={() => ({
        'profile-phone': phoneProblem(profile),
        'team-code': normaliseCode(code).length !== 6 && 'The team code has 6 characters.',
        'guardian-consent': consentMissing(consent) && CONSENT_PROBLEM,
      })}
    >
      {saved && <p role="status" className={`text-sm ${t.muted}`}>We kept the answers you typed in this browser. You can carry on.</p>}
      {teams && (
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-black/10 bg-white p-1" role="group" aria-label="How do you want to apply?">
          {([['apply', 'Start a team'], ['join', 'Join a team']] as const).map(([m, label]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(null); }}
              className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition-colors ${mode === m ? t.tabOn : t.tabOff} ${t.focus}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {teams && (
        <p className={`text-sm ${t.muted}`}>
          {mode === 'apply'
            ? `Apply alone or as the team captain. You get a code to share, and up to ${round.team_max - 1} teammate${round.team_max === 2 ? '' : 's'} join with it.`
            : 'Your captain applies first and gives you a 6-character code.'}
        </p>
      )}

      {mode === 'join' && (
        <div className={t.card}>
          <label className="block text-sm">
            <span className={t.label}>Team code<span className={t.accentText}> *</span></span>
            <input id="team-code" required value={code} onChange={e => setCode(normaliseCode(e.target.value))} autoCapitalize="characters" autoComplete="off" spellCheck={false}
              placeholder="ABC234" maxLength={8} className={`${t.input} font-mono text-lg uppercase tracking-[0.3em]`} />
            <FieldProblem of="team-code" />
          </label>
        </div>
      )}

      <section className={t.card} aria-labelledby="about-you">
        <h2 id="about-you" className={`${t.heading} mb-4 text-lg`}>About you</h2>
        <ProfileFields t={t} value={profile} onChange={setProfile} schoolLabel={schoolLabel} />
      </section>

      {mode === 'apply' && (teams || round.questions.length > 0) && (
        <section className={t.card} aria-labelledby="application">
          <h2 id="application" className={`${t.heading} mb-4 text-lg`}>{teams ? 'Your team' : 'Your application'}</h2>
          <div className="space-y-5">
            {teams && (
              <label className="block text-sm">
                <span className={t.label}>Team name<span className={t.accentText}> *</span></span>
                <input id="team-name" required value={teamName} onChange={e => setTeamName(e.target.value)} maxLength={60} className={t.input} />
                <span className={`mt-1 block text-xs ${t.muted}`}>Applying alone? Use your own name or your idea's name.</span>
                <FieldProblem of="team-name" />
              </label>
            )}
            <AnswerFields t={t} questions={round.questions} value={answers} onChange={setAnswers} />
          </div>
        </section>
      )}

      <GuardianConsent checked={consent} onChange={setConsent} className={`text-sm ${t.body}`} linkClass={t.link} />

      {errorBox}
      <button type="submit" disabled={busy} className={`${t.primary} w-full sm:w-auto`}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} {mode === 'apply' ? 'Send application' : 'Join the team'}
      </button>
    </CheckedForm>
  );
}

// ── After applying ──────────────────────────────────────────────────────

function StatusView({ t, app, round, teams, open, userEmail, schoolLabel, reload }: {
  t: ApplyTheme; app: MyApplication; round: ProgramRound; teams: boolean; open: boolean; userEmail: string; schoolLabel: string; reload: () => Promise<void>;
}) {
  const me = app.members.find(m => m.is_me) ?? app.members.find(m => m.id === app.my_member_id);
  const isCaptain = app.is_captain ?? !!me?.is_captain;
  const editable = open && app.status === 'pending';
  const [editing, setEditing] = useState<'answers' | 'profile' | null>(null);
  const [profile, setProfile] = useState<Profile>(profileOf(me, userEmail));
  const [teamName, setTeamName] = useState(app.team_name ?? '');
  const [answers, setAnswers] = useState<Record<string, string>>(app.answers ?? {});
  const [copied, setCopied] = useState(false);
  const { busy, run, setError, errorBox } = useAction(t);
  const info = APPLICANT_STATUS[app.status] ?? APPLICANT_STATUS.pending;
  const Icon = STATUS_ICON[app.status] ?? Clock;
  const teamMax = app.team_max ?? round.team_max;
  const full = app.members.length >= teamMax;

  const startEdit = (what: 'answers' | 'profile') => {
    setError(null);
    setProfile(profileOf(me, userEmail));
    setTeamName(app.team_name ?? '');
    setAnswers(app.answers ?? {});
    setEditing(what);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing === 'profile') {
      if (!me) { setError('Could not find your details. Please reload the page.'); return; }
      if (await run(() => updateMyProfile(me.id, trimProfile(profile)))) { setEditing(null); await reload(); }
    } else {
      if (await run(() => updateMyApplication(app.id, teams ? teamName.trim() : null, visibleAnswers(round.questions, answers)))) { setEditing(null); await reload(); }
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(app.join_code ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the code is on screen */ }
  };

  const remove = async (m: ProgramMember) => {
    if (!(await confirmAction(`${m.full_name} will need the team code to join again.`, { title: `Remove ${m.full_name}?`, confirmLabel: 'Remove', danger: true }))) return;
    if (await run(() => removeTeamMember(m.id))) await reload();
  };
  const leave = async () => {
    const sure = isCaptain
      ? confirmAction('You can apply again while applications are open.', { title: 'Withdraw your application?', confirmLabel: 'Withdraw', danger: true })
      : confirmAction('You will need the team code to join again.', { title: 'Leave this team?', confirmLabel: 'Leave', danger: true });
    if (!(await sure)) return;
    if (await run(() => leaveTeam(app.id))) await reload();
  };

  if (editing) {
    return (
      <CheckedForm onSubmit={save} className="space-y-6" check={() => ({ 'profile-phone': phoneProblem(profile) })}>
        <section className={t.card}>
          <h2 className={`${t.heading} mb-4 text-lg`}>{editing === 'profile' ? 'Your details' : teams ? 'Your team' : 'Your application'}</h2>
          {editing === 'profile' ? (
            <ProfileFields t={t} value={profile} onChange={setProfile} schoolLabel={schoolLabel} />
          ) : (
            <div className="space-y-5">
              {teams && (
                <label className="block text-sm">
                  <span className={t.label}>Team name<span className={t.accentText}> *</span></span>
                  <input id="team-name" required value={teamName} onChange={e => setTeamName(e.target.value)} maxLength={60} className={t.input} />
                  <FieldProblem of="team-name" />
                </label>
              )}
              <AnswerFields t={t} questions={round.questions} value={answers} onChange={setAnswers} />
            </div>
          )}
        </section>
        {errorBox}
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="submit" disabled={busy} className={t.primary}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Save changes</button>
          <button type="button" onClick={() => setEditing(null)} className={t.secondary}>Cancel</button>
        </div>
      </CheckedForm>
    );
  }

  return (
    <div className="space-y-6">
      <div role="status" className={`flex items-start gap-3 rounded-2xl border p-4 sm:p-5 ${STATUS_TONE[app.status] ?? STATUS_TONE.pending}`}>
        <Icon className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
        <div>
          <p className="text-lg font-semibold">{info.title}</p>
          <p className="mt-0.5 text-sm">{app.status === 'pending' && !open ? 'We have your application. Applications are closed now, so it can no longer be changed.' : info.text}</p>
        </div>
      </div>

      {teams && (
        <section className={t.card} aria-labelledby="team-title">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${t.muted}`}>Team</p>
              <h2 id="team-title" className={`${t.heading} mt-1 break-words text-xl`}>{app.team_name || 'Your team'}</h2>
            </div>
            <span className={`inline-flex shrink-0 items-center gap-1 text-sm ${t.muted}`}><Users className="h-4 w-4" aria-hidden />{app.members.length}/{teamMax}</span>
          </div>

          {isCaptain && editable && app.join_code && !full && (
            <div className={`${t.panel} mt-4`}>
              <p className={`text-sm ${t.body}`}>Share this code with your teammates. They sign in here and choose Join a team.</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className={t.code} aria-label={`Team code ${app.join_code.split('').join(' ')}`}>{app.join_code}</span>
                <button type="button" onClick={copyCode} className={`inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold ${t.link}`}>
                  {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? 'Copied' : 'Copy code'}
                </button>
              </div>
            </div>
          )}

          <ul className="mt-4 divide-y divide-black/5">
            {app.members.map(m => (
              <li key={m.id} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className={`truncate font-medium ${t.body}`}>
                    {m.full_name}{m.is_me && <span className={`font-normal ${t.muted}`}> (you)</span>}
                  </p>
                  <p className={`truncate text-xs ${t.muted}`}>{[m.is_captain ? 'Captain' : null, m.school].filter(Boolean).join(' · ')}</p>
                </div>
                {isCaptain && editable && !m.is_captain && (
                  <button type="button" onClick={() => remove(m)} disabled={busy} className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 ${t.danger}`}>
                    <UserMinus className="h-4 w-4" aria-hidden /> Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={t.card} aria-labelledby="details-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="details-title" className={`${t.heading} text-lg`}>Your details</h2>
          {editable && me && (
            <button type="button" onClick={() => startEdit('profile')} className={`inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold ${t.link}`}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </button>
          )}
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {([['Name', me?.full_name], ['Email', me?.email], ['Phone', me?.phone], ['Telegram', me?.telegram], [schoolLabel, me?.school], ['Grade or year', me?.grade], ['City', me?.city]] as [string, string | undefined][])
            .filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="min-w-0"><dt className={t.muted}>{k}</dt><dd className={`break-words font-medium ${t.body}`}>{v}</dd></div>
            ))}
        </dl>
      </section>

      {isCaptain && round.questions.length > 0 && (
        <section className={t.card} aria-labelledby="answers-title">
          <div className="flex items-center justify-between gap-3">
            <h2 id="answers-title" className={`${t.heading} text-lg`}>Your answers</h2>
            {editable && (
              <button type="button" onClick={() => startEdit('answers')} className={`inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold ${t.link}`}>
                <Pencil className="h-4 w-4" aria-hidden /> Edit
              </button>
            )}
          </div>
          <dl className="mt-3 space-y-4 text-sm">
            {visibleQuestions(round.questions, app.answers ?? {}).map(q => (
              <div key={q.id}>
                <dt className={t.muted}>{q.label}</dt>
                <dd className={`mt-0.5 whitespace-pre-line break-words ${t.body}`}>{app.answers?.[q.id] || '—'}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {isCaptain && teams && editable && round.questions.length === 0 && (
        <button type="button" onClick={() => startEdit('answers')} className={`inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold ${t.link}`}>
          <Pencil className="h-4 w-4" aria-hidden /> Rename the team
        </button>
      )}

      {errorBox}

      {editable && (!isCaptain || app.members.length <= 1) && (
        <button type="button" onClick={leave} disabled={busy} className={t.danger}>
          {isCaptain ? 'Withdraw my application' : 'Leave this team'}
        </button>
      )}
      {editable && isCaptain && app.members.length > 1 && (
        <p className={`text-xs ${t.muted}`}>To withdraw, remove your teammates first.</p>
      )}
    </div>
  );
}
