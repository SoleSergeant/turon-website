import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { photoStyle, type TeamMember } from '@/lib/teamPhoto';
import { TeamBrand, TeamFooter, TeamHead, TeamSkip, teamFocus, teamFocusDark } from '@/components/team/TeamShell';
import { groupMembers, groupOf, initials, type TeamGroup } from '@/components/team/teamGroups';
import { TeamAccountLink, useMyTeamRecord } from '@/components/team/TeamAccountLink';
import { useLaunched } from '@/hooks/useLaunch';

const joinButton = 'inline-flex min-h-[48px] items-center justify-center rounded-full bg-[#F6A81C] px-6 font-semibold text-[#001644] transition-colors hover:bg-[#FFC04D]';

const PAST = { key: 'Contributed', note: 'People who were on the team before. Turon exists because of them.', accent: '#8C9BBA', ink: '#42557E', onDark: '#C9D6F5' } satisfies TeamGroup;

const Photo = ({ m, className, past }: { m: TeamMember; className: string; past?: boolean }) => (
  <div className={`overflow-hidden bg-[#E3EAF7] ${className}`}>
    {m.photo_url ? (
      <img src={m.photo_url} alt="" loading="lazy" decoding="async" className={`h-full w-full object-cover ${past ? 'grayscale' : ''}`} style={photoStyle(m)} />
    ) : (
      <span aria-hidden="true" className="flex h-full w-full items-center justify-center font-vibe text-2xl font-bold text-[#42557E]">{initials(m.name)}</span>
    )}
  </div>
);

const PersonCard = ({ m, group, past }: { m: TeamMember; group: TeamGroup; past?: boolean }) => {
  const body = (
    <>
      <Photo m={m} past={past} className="mb-3 aspect-square rounded-xl" />
      <p className="font-semibold leading-snug text-[#0D1E4A]">{m.name}</p>
      {m.role && <p className="mt-0.5 text-sm leading-snug" style={{ color: past ? '#42557E' : group.ink }}>{m.role}</p>}
    </>
  );
  return (
    <li className={`rounded-2xl bg-white p-3.5 ${past ? 'opacity-90' : ''}`}>
      {m.link_url ? (
        <a href={m.link_url} target="_blank" rel="noopener noreferrer" className={`block rounded-lg ${teamFocus}`}>{body}</a>
      ) : body}
    </li>
  );
};

/** Hero: everyone's photos in one grid, a project-coloured ring on each. */
const FaceWall = ({ people }: { people: { m: TeamMember; group: TeamGroup }[] }) => {
  const tiles = people.slice(0, 24);
  const cols = tiles.length >= 18 ? 'grid-cols-6' : tiles.length >= 8 ? 'grid-cols-4 sm:grid-cols-5' : 'grid-cols-3 sm:grid-cols-4';
  return (
    <ul className={`grid gap-2 sm:gap-2.5 ${cols}`} aria-label="Everyone on the team">
      {tiles.map(({ m, group }) => (
        <li key={m.id} className="relative aspect-square overflow-hidden rounded-xl bg-white/10 sm:rounded-2xl" style={{ boxShadow: `inset 0 0 0 2px ${group.onDark}` }}>
          {m.photo_url ? (
            <img src={m.photo_url} alt={m.name} loading="lazy" decoding="async" className="h-full w-full object-cover" style={photoStyle(m)} />
          ) : (
            <span className="flex h-full w-full items-center justify-center font-vibe text-sm font-bold text-white sm:text-base" title={m.name}>
              <span aria-hidden="true">{initials(m.name)}</span><span className="sr-only">{m.name}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};

/**
 * team.turon.one: everyone on the Turon team. One hero about the whole team
 * (counts + a wall of faces), then tabs that filter photo cards by group:
 * Leadership, each project's team, Volunteers, Contributed (former members).
 * People are edited at team.turon.one/admin → Team list.
 */
export default function TeamHome() {
  const { data: members = [], isLoading, isError } = useQuery({
    queryKey: ['team_members'],
    queryFn: async () => {
      // RLS only returns visible rows to the public.
      const { data, error } = await supabase.from('team_members')
        .select('id, name, role, team, photo_url, link_url, sort_order, is_past, photo_x, photo_y, photo_zoom')
        .order('sort_order').order('name');
      if (error) throw error;
      return (data || []) as TeamMember[];
    },
  });
  const [tab, setTab] = useState('Everyone');
  // Members on the list get "My record" instead of the Join buttons at the top.
  const me = useMyTeamRecord();

  // Vibe Turon stays off this page until it is launched (Admin → Website text → Project launch).
  const vibeLaunched = useLaunched('vibe');
  const projects = vibeLaunched ? 'TuronMUN, Turon Debate and Vibe Turon' : 'TuronMUN and Turon Debate';
  const groups = useMemo(
    () => groupMembers(members).filter(g => vibeLaunched || g.group.key !== 'Vibe Turon'),
    [members, vibeLaunched],
  );
  const past = useMemo(() => members.filter(m => m.is_past), [members]);
  const everyone = groups.flatMap(g => g.people.map(m => ({ m, group: g.group })));
  const volunteers = groups.find(g => g.group.key === 'Volunteers')?.people.length ?? 0;

  const sections = [...groups, ...(past.length ? [{ group: PAST, people: past }] : [])];
  const tabs = ['Everyone', ...sections.map(s => s.group.key)];
  const shown = tab === 'Everyone' ? sections : sections.filter(s => s.group.key === tab);

  const counts = [
    { n: everyone.length, label: everyone.length === 1 ? 'person' : 'people' },
    ...(volunteers ? [{ n: volunteers, label: volunteers === 1 ? 'volunteer' : 'volunteers' }] : []),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F6FB] font-sans text-[#0D1E4A] antialiased">
      <TeamSkip />
      <TeamHead title="Turon Team" description={`The students behind ${projects}, and how to join them.`} />

      <header className="overflow-hidden bg-gradient-to-br from-[#0E41A5] via-[#013399] to-[#001644] text-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pt-4 sm:px-6">
          <TeamBrand dark />
          <nav aria-label="Team site" className="flex items-center gap-5">
            <TeamAccountLink record={me} />
            {!me && <Link to="/apply" className={`${joinButton} hidden min-h-[44px] px-5 text-[15px] sm:inline-flex ${teamFocusDark}`}>Join the team</Link>}
          </nav>
        </div>

        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-10 px-4 pb-14 pt-8 sm:px-6 sm:pb-16 sm:pt-10">
          <div className="min-w-0 flex-[1_1_360px]">
            <h1 className="font-vibe text-[34px] font-bold leading-[1.1] tracking-[-0.03em] sm:text-[44px]">
              One team.<br />One ecosystem<span className="text-[#F6A81C]">.</span>
            </h1>
            <p className="mt-4 max-w-[28em] text-[17px] leading-relaxed text-[#D5DFF7] sm:text-lg">
              Students from Fergana who run {projects}, plus the volunteers who make every event happen.
            </p>
            {isLoading && <div aria-hidden className="mt-7 h-[58px]" />}
            {everyone.length > 0 && (
              <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-4">
                {counts.map(c => (
                  <div key={c.label} className="flex flex-col-reverse">
                    <dt className="text-sm text-[#C9D6F5]">{c.label}</dt>
                    <dd className="font-vibe text-3xl font-bold text-[#F6A81C]">{c.n}</dd>
                  </div>
                ))}
              </dl>
            )}
            {!me && (
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                <Link to="/apply" className={`${joinButton} ${teamFocusDark}`}>Join the team</Link>
                <Link to="/roles" className={`inline-flex min-h-[44px] items-center rounded-md font-semibold text-white underline decoration-[#F6A81C] decoration-2 underline-offset-4 hover:text-[#F6A81C] ${teamFocusDark}`}>See the open roles</Link>
              </div>
            )}
          </div>
          {isLoading && (
            <div aria-hidden className="min-w-0 flex-[1_1_400px]">
              <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                {Array.from({ length: 24 }, (_, i) => <div key={i} className="aspect-square rounded-xl bg-white/10 sm:rounded-2xl" />)}
              </div>
            </div>
          )}
          {everyone.length > 0 && (
            <div className="min-w-0 flex-[1_1_400px]">
              <FaceWall people={everyone} />
            </div>
          )}
        </div>
      </header>

      <main id="content" tabIndex={-1} className="flex-1 outline-none">
        {isLoading ? (
          <p role="status" className="mx-auto min-h-screen max-w-6xl px-4 py-16 text-[#42557E] sm:px-6">Loading the team…</p>
        ) : isError ? (
          <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-[#42557E] sm:px-6">The team list didn't load. Reloading the page usually fixes it.</p>
        ) : sections.length === 0 ? (
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <p className="text-lg">The team will be introduced here soon.</p>
            <p className="mt-2 text-[#42557E]">Want to be part of it? <Link to="/apply" className={`rounded font-semibold text-[#013399] underline underline-offset-2 ${teamFocus}`}>Apply to join</Link>.</p>
          </div>
        ) : (
          <>
            <div className="sticky top-0 z-10 border-b border-[#D5DEEE] bg-white/95 backdrop-blur">
              <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
                <div role="tablist" aria-label="Show" className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-0.5">
                  {tabs.map(t => {
                    const on = t === tab;
                    return (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        aria-controls="team-list"
                        onClick={() => setTab(t)}
                        className={`min-h-[44px] shrink-0 rounded-full border px-4 text-[15px] font-medium transition-colors ${teamFocus} ${on ? 'border-[#013399] bg-[#013399] text-white' : 'border-[#D5DEEE] bg-white text-[#0D1E4A] hover:border-[#013399]'}`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
                <Link to="/apply" className={`${joinButton} min-h-[44px] shrink-0 px-4 text-[15px] sm:hidden ${teamFocus}`}>Join</Link>
              </div>
            </div>

            <div id="team-list" role="tabpanel" className="mx-auto w-full max-w-6xl px-4 pb-20 pt-10 sm:px-6">
              {shown.map(({ group, people }) => {
                const isPast = group === PAST;
                return (
                  <section key={group.key} aria-labelledby={`g-${group.key}`} className="mb-12 last:mb-0">
                    <div className="mb-1.5 flex items-center gap-2.5">
                      <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: group.accent }} />
                      <h2 id={`g-${group.key}`} className="font-vibe text-[22px] font-bold tracking-[-0.02em]">{group.key}</h2>
                    </div>
                    {group.note && <p className="mb-5 text-[15px] text-[#42557E]">{group.note}</p>}
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))] sm:gap-4">
                      {people.map(m => <PersonCard key={m.id} m={m} group={isPast ? PAST : groupOf(m.team)} past={isPast} />)}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}

        <section className="bg-[#013399] text-white">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-14 sm:px-6">
            <div className="min-w-0 flex-[1_1_360px]">
              <h2 className="font-vibe text-[26px] font-bold leading-tight tracking-[-0.02em] sm:text-3xl">Want to be on this page?</h2>
              <p className="mt-2 max-w-[32em] text-[17px] leading-relaxed text-[#D5DFF7]">Pick the role you want on the form: a project team, media, academics, operations or volunteering. We read every application.</p>
            </div>
            <Link to="/apply" className={`${joinButton} ${teamFocusDark}`}>Join the team</Link>
          </div>
        </section>
      </main>

      <TeamFooter />
    </div>
  );
}
