import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { formatMonth, memberSince, period, rolePhrase, serviceLines } from '@/lib/teamRecord';
import { verifyLetter } from '@/lib/teamRecordApi';
import { TEAM_THEME } from '@/components/program/theme';
import { MemberFrame, MemberSpinner } from '@/components/team/TeamMemberFrame';

/**
 * team.turon.one/verify/CODE: anyone (a university, an employer) checks a
 * letter of service. Shows only what the letter says: name, dates, roles.
 */
export default function TeamVerify() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(code);
  const clean = code.trim().toUpperCase();
  const { data: r, isLoading, isError } = useQuery({ queryKey: ['verify-letter', clean], queryFn: () => verifyLetter(clean), enabled: clean.length >= 6 });

  const lines = r ? serviceLines(r) : [];
  const since = r ? memberSince(r) : null;

  return (
    <MemberFrame title="Check a letter of service · Turon">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <h1 className={`${TEAM_THEME.heading} text-3xl`}>Check a letter of service</h1>
        <p className="mt-2 text-[#42557E]">Enter the code printed at the bottom of a Turon letter of service.</p>

        <form className="mt-6 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); const c = input.trim().toUpperCase(); if (c) navigate(`/verify/${encodeURIComponent(c)}`); }}>
          <label htmlFor="code" className="sr-only">Code</label>
          <input id="code" value={input} onChange={e => setInput(e.target.value)} autoComplete="off" spellCheck={false} placeholder="e.g. 3FA9C21B7D" className={`${TEAM_THEME.input} max-w-xs font-mono uppercase`} />
          <button type="submit" className={TEAM_THEME.primary}>Check</button>
        </form>

        <div className="mt-8" aria-live="polite">
          {!clean ? null : clean.length < 6 ? (
            <p className="text-[#42557E]">That code is too short.</p>
          ) : isLoading ? <MemberSpinner /> : isError ? (
            <p role="alert" className="text-[#42557E]">The check didn't go through. Please try again.</p>
          ) : !r ? (
            <div className={TEAM_THEME.card}>
              <p className="flex items-center gap-2 font-semibold text-[#8A1C1C]"><XCircle className="h-5 w-5" aria-hidden /> No letter has this code</p>
              <p className="mt-2 text-[#42557E]">Check that the code matches the letter exactly. If it does, write to contact@turon.one.</p>
            </div>
          ) : (
            <div className={TEAM_THEME.card}>
              <p className="flex items-center gap-2 font-semibold text-[#1B6B3A]"><CheckCircle2 className="h-5 w-5" aria-hidden /> This is a genuine Turon letter</p>
              <dl className="mt-4 divide-y divide-[#E3EAF7] border-y border-[#E3EAF7]">
                <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6"><dt className="text-sm text-[#42557E] sm:w-40">Name</dt><dd className="font-semibold">{r.name}</dd></div>
                <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6"><dt className="text-sm text-[#42557E] sm:w-40">Status</dt><dd>{r.is_past ? 'Former member' : 'Current member'}</dd></div>
                {since && <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6"><dt className="text-sm text-[#42557E] sm:w-40">On the team</dt><dd>{r.is_past ? `${formatMonth(since)} – ${formatMonth(r.left_on) || 'unknown'}` : `Since ${formatMonth(since)}`}</dd></div>}
                <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6">
                  <dt className="text-sm text-[#42557E] sm:w-40">Roles</dt>
                  <dd><ul className="space-y-1">{lines.map((l, i) => <li key={i}>{rolePhrase(l)}{period(l) && <span className="text-[#42557E]">, {period(l).replace('now', 'present')}</span>}</li>)}</ul></dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-[#42557E]">This shows the team's current record. Questions: contact@turon.one.</p>
            </div>
          )}
        </div>
      </div>
    </MemberFrame>
  );
}
