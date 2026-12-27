import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { formatMonth, period, rolePhrase, serviceLength, serviceLines, serviceSpan, type TeamRecord } from '@/lib/teamRecord';
import { verifyLetter } from '@/lib/teamRecordApi';
import { TEAM_THEME } from '@/components/program/theme';
import { MemberFrame, MemberSpinner } from '@/components/team/TeamMemberFrame';
import { RecordQr } from '@/components/team/RecordQr';
import { useLaunched } from '@/hooks/useLaunch';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';

/** The public service record: what the member's link, QR code and letter open. */
function PublicRecord({ r }: { r: TeamRecord }) {
  const vibe = useLaunched('vibe');
  const lines = serviceLines(r);
  const span = serviceSpan(r);
  const length = serviceLength(r);
  const tenure = span.from
    ? r.is_past ? `On the team ${formatMonth(span.from)} – ${formatMonth(span.to) || 'unknown'}` : `Member since ${formatMonth(span.from)}`
    : '';

  return (
    <>
      <div className="bg-[#013399] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-8 pt-6 sm:px-6">
          <p className="text-[15px] text-[#C9D6F5]">Service record · {r.is_past ? 'former member of the Turon team' : 'Turon team'}</p>
          <h1 className="mt-1 font-vibe text-[30px] font-bold leading-tight tracking-[-0.03em] sm:text-4xl">{r.name}</h1>
          <p className="mt-2 text-lg text-[#E4EBFB]">{rolePhrase(lines[lines.length - 1])}</p>
          {tenure && <p className="mt-1 text-[15px] text-[#C9D6F5]">{tenure}{length && ` · ${length}`}</p>}
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6">
        <p className="flex items-start gap-2 font-semibold text-[#1B6B3A]">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          This record comes from Turon's team list, so it's genuine. It also confirms any Turon letter of service with code {r.verify_code}.
        </p>

        <section className="border-t border-[#D5DEEE] pt-5">
          <h2 className="mb-4 font-vibe text-lg font-bold tracking-[-0.02em] text-[#013399]">Roles on the team</h2>
          <ol className="divide-y divide-[#E3EAF7] border-y border-[#E3EAF7]">
            {lines.map((l, i) => (
              <li key={i} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-6">
                <span className="shrink-0 text-sm tabular-nums text-[#42557E] sm:w-56">{period(l).replace('now', 'present') || 'Dates not recorded'}</span>
                <span className="font-medium">{rolePhrase(l)}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="flex flex-col gap-5 border-t border-[#D5DEEE] pt-5 sm:flex-row sm:items-center">
          <RecordQr code={r.verify_code} className="h-28 w-28 rounded-lg p-2 ring-1 ring-[#D5DEEE]" />
          <div className="max-w-[34em] text-[15px] leading-relaxed text-[#42557E]">
            <p>
              Turon is a student-led ecosystem in Fergana, Uzbekistan. It runs TuronMUN (Model United Nations conferences)
              {vibe ? ', Turon Debate and Vibe Turon' : ' and Turon Debate'} so that young people in the region have good opportunities close to home.
            </p>
            <p className="mt-2">This page always shows the team's current record. Questions: contact@turon.one.</p>
          </div>
        </section>
      </div>
    </>
  );
}

/**
 * team.turon.one/verify/CODE: a member's public service record. Members share
 * the link or the QR code (dashboard, letter); anyone can open it. Shows only
 * what verify_team_letter() returns: name, status, roles and dates.
 */
export default function TeamVerify() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(code);
  const clean = code.trim().toUpperCase();
  const { data: r, isLoading, isError } = useQuery({ queryKey: ['verify-letter', clean], queryFn: () => verifyLetter(clean), enabled: clean.length >= 6 });

  return (
    <MemberFrame title={r ? `${r.name} · Service record · Turon Team` : 'Service record · Turon Team'}>
      {/* Records are shared by link; keep them out of search results. */}
      <Helmet><meta name="robots" content="noindex" /></Helmet>
      {r ? <PublicRecord r={r} /> : (
        <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
          <h1 className={`${TEAM_THEME.heading} text-3xl`}>Check a service record</h1>
          <p className="mt-2 text-[#42557E]">Enter the code from a Turon letter of service, or scan its QR code.</p>

          <CheckedForm
            className="mt-6 flex flex-wrap gap-3"
            check={() => ({ code: !input.trim() ? 'Please type the code from the letter.' : input.trim().length < 6 && 'That code is too short.' })}
            onSubmit={() => navigate(`/verify/${encodeURIComponent(input.trim().toUpperCase())}`)}
          >
            <label htmlFor="code" className="sr-only">Code</label>
            <input id="code" value={input} onChange={e => setInput(e.target.value)} autoComplete="off" spellCheck={false} placeholder="e.g. 3FA9C21B7D" className={`${TEAM_THEME.input} max-w-xs font-mono uppercase`} />
            <button type="submit" className={TEAM_THEME.primary}>Check</button>
          <div className="basis-full"><FieldProblem of="code" /></div>
          </CheckedForm>

          <div className="mt-8" aria-live="polite">
            {!clean ? null : clean.length < 6 ? (
              <p className="text-[#42557E]">That code is too short.</p>
            ) : isLoading ? <MemberSpinner /> : isError ? (
              <p role="alert" className="text-[#42557E]">The check didn't go through. Please try again.</p>
            ) : (
              <div className={TEAM_THEME.card}>
                <p className="flex items-center gap-2 font-semibold text-[#8A1C1C]"><XCircle className="h-5 w-5" aria-hidden /> No record has this code</p>
                <p className="mt-2 text-[#42557E]">Check that the code matches the letter exactly. If it does, write to contact@turon.one.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </MemberFrame>
  );
}
