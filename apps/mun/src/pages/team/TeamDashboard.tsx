import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, FileText } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { photoStyle } from '@/lib/teamPhoto';
import { TEAM_URL } from '@/lib/domains';
import { formatMonth, period, rolePhrase, serviceLength, serviceLines, serviceSpan, verifyPath, type TeamRecord } from '@/lib/teamRecord';
import { RecordQr, recordUrl } from '@/components/team/RecordQr';
import { fetchMyRecord } from '@/lib/teamRecordApi';
import { groupOf, initials } from '@/components/team/teamGroups';
import { teamFocus } from '@/components/team/TeamShell';
import { fetchMe } from '@/lib/media';
import { MemberFrame, MemberSignIn, MemberSpinner } from '@/components/team/TeamMemberFrame';

const host = TEAM_URL.replace(/^https:\/\//, '');

/** A section: heading on a rule, then its content. */
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-t border-[#D5DEEE] pt-5">
    <h2 className="mb-4 font-vibe text-lg font-bold tracking-[-0.02em] text-[#013399]">{title}</h2>
    {children}
  </section>
);

/** A note with a gold edge, for things the member should know. */
const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-r-lg border-l-4 border-[#F6A81C] bg-[#FFF8EA] px-4 py-3 text-[15px] leading-relaxed text-[#0D1E4A]">{children}</p>
);

function Record({ r }: { r: TeamRecord }) {
  const lines = serviceLines(r);
  const span = serviceSpan(r);
  const since = span.from;
  const length = serviceLength(r);
  const [copied, setCopied] = useState(false);
  const copyLink = () => {
    navigator.clipboard?.writeText(recordUrl(r.verify_code)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }).catch(() => {});
  };
  const group = groupOf(r.team);
  const anyDates = lines.some(l => l.started_on || l.ended_on);
  const pageStatus = !r.is_visible ? 'Hidden from the team page.' : r.is_past ? 'Listed under "Contributed" on the team page.' : `Shown on ${host} under ${r.team}.`;

  return (
    <>
      <div className="bg-[#013399] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-8 pt-6 sm:px-6">
          <p className="text-[15px] text-[#C9D6F5]">{r.is_past ? 'Former member of the Turon team' : 'Turon team'}</p>
          <h1 className="mt-1 font-vibe text-[30px] font-bold leading-tight tracking-[-0.03em] sm:text-4xl">{r.name}</h1>
          <p className="mt-2 text-lg text-[#E4EBFB]">{rolePhrase(lines[lines.length - 1])}</p>
          {since && (
            <p className="mt-1 text-[15px] text-[#C9D6F5]">
              {r.is_past ? `On the team ${formatMonth(since)} – ${formatMonth(span.to) || 'unknown'}` : `Member since ${formatMonth(since)}`}
              {length && ` · ${length}`}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6">
        <Section title="Service record">
          {!anyDates && <div className="mb-4"><Note>Your dates aren't recorded yet. Ask the President to add when you joined in the Team list, so they show here and on your letter.</Note></div>}
          <ol className="divide-y divide-[#E3EAF7] border-y border-[#E3EAF7]">
            {lines.map((l, i) => (
              <li key={i} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-6">
                <span className="shrink-0 text-sm tabular-nums text-[#42557E] sm:w-56">{period(l) || 'Dates not recorded'}</span>
                <span className="font-medium">{rolePhrase(l)}{l.current && <span className="ml-2 text-sm font-normal text-[#8A5A00]">now</span>}</span>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Share your record">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <RecordQr code={r.verify_code} className="h-32 w-32 rounded-lg p-2 ring-1 ring-[#D5DEEE]" />
            <div className="min-w-0">
              <p className="max-w-[34em] leading-relaxed text-[#42557E]">
                Your service record has a public page. Anyone with the link or the QR code can see your name, your roles and your dates on the team, checked by Turon. Put it in an application or a CV.
              </p>
              <p className="mt-2 break-all font-medium">
                <Link to={verifyPath(r.verify_code)} className={`rounded text-[#013399] underline underline-offset-2 ${teamFocus}`}>{host}{verifyPath(r.verify_code)}</Link>
              </p>
              <button type="button" onClick={copyLink} className={`mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#013399] px-5 font-semibold text-[#013399] hover:bg-[#013399]/5 ${teamFocus}`}>
                {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
              </button>
            </div>
          </div>
        </Section>

        <Section title="Letter of service">
          <p className="mb-4 max-w-[36em] leading-relaxed text-[#42557E]">
            A one-page letter confirming your time on the team and the roles you've held, signed for the team{r.president ? ` by ${r.president}, President` : ''}. Print it or save it as a PDF for applications.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/dashboard/letter" className={`inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#013399] px-6 font-semibold text-white hover:bg-[#001644] ${teamFocus}`}>
              <FileText className="h-5 w-5" aria-hidden /> Open the letter
            </Link>
            <p className="text-sm text-[#42557E]">Its QR code opens your public record, so anyone can check it.</p>
          </div>
        </Section>

        <Section title="On the team page">
          <div className="flex items-center gap-4">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#E3EAF7]" style={{ boxShadow: `inset 0 0 0 2px ${group.accent}` }}>
              {r.photo_url
                ? <img src={r.photo_url} alt="" className="h-full w-full object-cover" style={photoStyle({ photo_x: r.photo_x ?? 50, photo_y: r.photo_y ?? 50, photo_zoom: r.photo_zoom ?? 1 })} />
                : <span aria-hidden="true" className="flex h-full w-full items-center justify-center font-vibe text-xl font-bold text-[#7D8FB8]">{initials(r.name)}</span>}
            </div>
            <div>
              <p className="font-semibold">{r.name}</p>
              <p className="text-sm" style={{ color: group.ink }}>{r.role || '—'}</p>
              <p className="mt-1 text-sm text-[#42557E]">{pageStatus} To change your photo or role, message the President.</p>
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}

function Dashboard() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['my-service-record', user?.id], queryFn: fetchMyRecord, staleTime: 60_000 });
  const records = data ?? [];
  // The media team's tasks: a full page load, so the phone can add them to the Home Screen as their own app.
  const media = useQuery({ queryKey: ['media', 'me', user?.id], queryFn: fetchMe, staleTime: 60_000 }).data;

  return (
    <MemberFrame title="Dashboard · Turon Team">
      {media && (
        <p className="bg-[#FFF1D2]"><span className="mx-auto block max-w-3xl px-4 py-2 sm:px-6">You’re on the media team. <Link reloadDocument to="/tasks" className={`inline-flex min-h-[44px] items-center rounded font-semibold text-[#013399] underline underline-offset-2 ${teamFocus}`}>Open media tasks</Link></span></p>
      )}
      {isLoading ? <MemberSpinner /> : isError ? (
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <p role="alert" className="text-[#42557E]">Your record didn't load. <button type="button" onClick={() => refetch()} className={`rounded font-semibold text-[#013399] underline ${teamFocus}`}>Try again</button></p>
        </div>
      ) : records.length === 0 ? (
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <h1 className="font-vibe text-3xl font-bold tracking-[-0.03em] text-[#013399]">We couldn't find you on the team list</h1>
          <p className="mt-3 max-w-[36em] leading-relaxed text-[#42557E]">
            You're signed in as <span className="break-all font-medium text-[#0D1E4A]">{user?.email}</span>. If you're on the team, ask the President to add this email to your entry in the Team list, then reload this page.
          </p>
          <p className="mt-4 text-[#42557E]">Not on the team yet? <Link to="/apply" className={`rounded font-semibold text-[#013399] underline underline-offset-2 ${teamFocus}`}>Apply to join</Link>.</p>
        </div>
      ) : (
        records.map(r => <Record key={r.id ?? r.verify_code} r={r} />)
      )}
    </MemberFrame>
  );
}

/** team.turon.one/dashboard: a team member's service record (migration 082). */
export default function TeamDashboard() {
  return <MemberSignIn returnTo="/dashboard"><Dashboard /></MemberSignIn>;
}
