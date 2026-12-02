import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { TEAM_URL } from '@/lib/domains';
import { formatMonth, period, rolePhrase, serviceLength, serviceLines, serviceSpan, verifyPath, type TeamRecord } from '@/lib/teamRecord';
import { RecordQr } from '@/components/team/RecordQr';
import { fetchMyRecord } from '@/lib/teamRecordApi';
import { TeamHead, TeamMark, teamFocus } from '@/components/team/TeamShell';
import { MemberSignIn, MemberSpinner } from '@/components/team/TeamMemberFrame';

const host = TEAM_URL.replace(/^https:\/\//, '');
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** The letter itself: one A4 page, plain text, no pronouns (we don't know them). */
function Letter({ r }: { r: TeamRecord }) {
  const lines = serviceLines(r);
  const span = serviceSpan(r);
  const since = span.from;
  const length = serviceLength(r);
  const dated = lines.filter(l => period(l));

  const tenure = r.is_past
    ? since && span.to ? `${r.name} was on the team from ${formatMonth(since)} to ${formatMonth(span.to)}${length ? ` (${length})` : ''}.` : null
    : since ? `${r.name} joined the team in ${formatMonth(since)}${length && length !== 'less than a month' ? ` and has served for ${length}` : ''}.` : null;

  return (
    <article className="mx-auto w-full max-w-[210mm] bg-white px-8 py-10 text-[15px] leading-relaxed text-[#0D1E4A] shadow-sm ring-1 ring-[#D5DEEE] sm:px-14 sm:py-14 print:max-w-none print:px-[16mm] print:py-[14mm] print:shadow-none print:ring-0">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#013399] pb-5">
        <div className="flex items-center gap-2.5 text-[#013399]">
          <TeamMark className="h-9 w-9" />
          <span className="font-vibe text-2xl font-extrabold tracking-[-0.02em]">turon</span>
        </div>
        <p className="text-right text-xs leading-5 text-[#42557E]">Turon · Fergana, Uzbekistan<br />turon.one · contact@turon.one</p>
      </header>

      <p className="mt-8 text-[#42557E]">{today()}</p>
      <h1 className="mt-6 font-vibe text-xl font-bold tracking-[-0.02em] text-[#013399]">Letter of service</h1>
      <p className="mt-5">To whom it may concern,</p>

      <p className="mt-4">
        This letter confirms that <strong>{r.name}</strong> {r.is_past ? 'was' : 'is'} a member of the Turon team. Turon is a student-led
        ecosystem in Fergana, Uzbekistan, that runs TuronMUN (Model United Nations conferences), Turon Debate and Vibe Turon,
        so that young people in the region have good opportunities close to home.
      </p>
      {tenure && <p className="mt-4">{tenure}</p>}

      <p className="mt-4">{lines.length > 1 ? `Roles held on the team:` : 'Role on the team:'}</p>
      <ul className="mt-2 space-y-1 pl-5 [list-style:square]">
        {lines.map((l, i) => (
          <li key={i}>
            <span className="font-medium">{rolePhrase(l)}</span>
            {period(l) && <span className="text-[#42557E]">, {period(l).replace('now', 'present')}</span>}
          </li>
        ))}
      </ul>
      {dated.length === 0 && <p className="mt-2 text-sm text-[#42557E] print:hidden">(Dates aren't recorded yet. Ask the President to add them before you use this letter.)</p>}

      <p className="mt-4">We are grateful for {r.name}'s work and happy to answer any questions about it at contact@turon.one.</p>

      <div className="mt-10">
        <p>Sincerely,</p>
        <div className="mt-10 w-64 border-t border-[#0D1E4A]" />
        <p className="mt-2 font-semibold">{r.president || 'The Turon team'}</p>
        {r.president && <p className="text-[#42557E]">President, Turon</p>}
      </div>

      <footer className="mt-12 flex items-center gap-4 border-t border-[#D5DEEE] pt-4 text-xs leading-5 text-[#42557E] print:break-inside-avoid">
        <RecordQr code={r.verify_code} className="h-20 w-20" />
        <p>
          Check that this letter is genuine: scan the code, or open <span className="font-medium text-[#0D1E4A]">{host}{verifyPath(r.verify_code)}</span>.
          It shows {r.name}'s service record as Turon holds it. Code {r.verify_code}.
        </p>
      </footer>
    </article>
  );
}

function LetterPage() {
  const { user } = useAuth();
  const { data, isLoading, isError } = useQuery({ queryKey: ['my-service-record', user?.id], queryFn: fetchMyRecord, staleTime: 60_000 });
  const r = data?.[0];

  return (
    <div className="min-h-screen bg-[#F3F6FB] font-sans print:bg-white">
      <TeamHead title={r ? `Letter of service · ${r.name}` : 'Letter of service · Turon'} description="Letter of service, Turon team." />
      <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 py-4 print:hidden">
        <Link to="/dashboard" className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-1 text-sm font-medium text-[#013399] ${teamFocus}`}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to the dashboard
        </Link>
        {r && (
          <button type="button" onClick={() => window.print()} className={`inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#013399] px-5 font-semibold text-white hover:bg-[#001644] ${teamFocus}`}>
            <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
          </button>
        )}
      </div>
      <main className="px-4 pb-12 print:p-0">
        {isLoading ? <MemberSpinner /> : isError ? (
          <p role="alert" className="mx-auto max-w-xl py-12 text-[#42557E]">The letter didn't load. Reloading the page usually fixes it.</p>
        ) : !r ? (
          <p className="mx-auto max-w-xl py-12 text-[#42557E]">We couldn't find you on the team list. <Link to="/dashboard" className={`rounded font-semibold text-[#013399] underline ${teamFocus}`}>Back to the dashboard</Link></p>
        ) : <Letter r={r} />}
      </main>
    </div>
  );
}

/** team.turon.one/dashboard/letter: the member's printable letter of service. */
export default function TeamLetter() {
  return <MemberSignIn returnTo="/dashboard/letter"><LetterPage /></MemberSignIn>;
}
