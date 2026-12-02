import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { TeamBrand, TeamFooter, TeamHead, teamFocus, teamFocusDark } from '@/components/team/TeamShell';

/**
 * team.turon.one/roles: how the team works and what each open role does.
 * Linked from the recruiting carousel ("Roles: team.turon.one/roles") and the
 * team page. Every Apply button goes to /apply, where the role is the first
 * question. Only launched projects are named here (TuronMUN, Turon Debate).
 * Text agreed with the President on 2026-12-02; update it here when roles change.
 */

const DEADLINE = '15 January 2027';
const REPLY_BY = '31 January';

const applyButton = 'inline-flex min-h-[48px] items-center justify-center rounded-full px-6 font-semibold transition-colors';
const applyGold = `${applyButton} bg-[#F6A81C] text-[#001644] hover:bg-[#FFC04D]`;
const applyNavy = `${applyButton} bg-[#001644] text-white hover:bg-[#013399]`;

const label = 'text-[13px] font-bold uppercase tracking-[0.08em] text-[#013399]';

type Role = {
  id: string;
  kicker?: string;
  title: string;
  tagline?: string;
  tasks: string[];
  time: string;
  lookingFor: string;
  /** Header band: gold (navy text) or maroon (white text); none = plain card. */
  band?: 'gold' | 'maroon';
};

const PRESIDENT_ASSOCIATE: Role = {
  id: 'president-associate',
  title: 'President Associate',
  tagline: "The President's right hand in Fergana.",
  tasks: [
    'Take responsibility for everything in Fergana when the President is away.',
    'Work closely with the Project Leads.',
    'Keep the projects on schedule.',
    'Report to the President.',
  ],
  time: '6–8 hours a week, more when the President is away · Full year 2027',
  lookingFor: 'Someone based in Fergana, organised and reliable, and confident making decisions while the President is away.',
  band: 'gold',
};

const DIRECTOR_ASSOCIATES: Role[] = [
  {
    id: 'media',
    kicker: 'Director Associate',
    title: 'Media',
    tasks: [
      'Run media in Fergana for every project.',
      'Supervise the media team.',
      'Make sure media deadlines are met.',
      'Work closely with the Media Director and report back to them.',
    ],
    time: '4–6 hours a week, more before events · Full year 2027',
    lookingFor: 'Someone based in Fergana who has run social media or design work before and can lead a small team to deadlines.',
  },
  {
    id: 'academics',
    kicker: 'Director Associate',
    title: 'Academics',
    tasks: [
      'Work under the Director of Academics.',
      'Help write study guides for TuronMUN committees and choose debate motions.',
      'Help prepare chairs, judges and participants.',
      'Check academic content for accuracy.',
    ],
    time: '3–5 hours a week, more before events · Full year 2027',
    lookingFor: 'Strong research and writing. MUN or debate experience helps.',
  },
  {
    id: 'operations',
    kicker: 'Director Associate',
    title: 'Operations',
    tasks: [
      'Plan the logistics of every event.',
      'Handle venues, schedules and supplies.',
      'Coordinate the volunteers.',
      'Work closely with the Operations Director and the finance and logistics team.',
    ],
    time: '4–6 hours a week, more in event weeks · Full year 2027',
    lookingFor: 'Someone based in Fergana who is good with plans, numbers and details, and calm on event day.',
  },
];

const PROJECT_LEADS: (Role & { about: string })[] = [
  {
    id: 'turonmun-lead',
    kicker: 'Project Lead',
    title: 'TuronMUN',
    about: 'Model UN. 8 conferences and 700+ delegates since 2024.',
    tasks: [
      'Run TuronMUN as its own project, from planning to event day.',
      'Set the timeline for the conference.',
      'Lead the TuronMUN team and make sure event day runs smoothly.',
      'Work with the Associates and report back to the Directors.',
    ],
    time: '6–8 hours a week during the season · Spring and summer 2027',
    lookingFor: 'MUN experience as a delegate, chair or organiser, and the ability to lead a team through a full season.',
    band: 'gold',
  },
  {
    id: 'turon-debate-lead',
    kicker: 'Project Lead',
    title: 'Turon Debate',
    about: 'Running since November 2026.',
    tasks: [
      'Run Turon Debate as its own project, from planning to event day.',
      'Set the timeline for the tournament.',
      'Lead the Turon Debate team and make sure event day runs smoothly.',
      'Work with the Associates and report back to the Directors.',
    ],
    time: '4–6 hours a week, more in tournament week · All year, one tournament every month',
    lookingFor: 'Debate experience, and someone who can keep a steady monthly rhythm.',
    band: 'maroon',
  },
];

const LEVELS = [
  { name: 'President', text: 'Leads the whole ecosystem.' },
  { name: 'Directors', text: 'Media, Academics and Operations. Each works across every project.' },
  { name: 'Project Leads', text: 'One per project. Owns it from planning to event day.' },
  { name: 'Team members', text: 'Work in one project, under its Project Lead.' },
  { name: 'Volunteers', text: 'One shared pool for the whole ecosystem, not tied to a project.' },
];

const Tasks = ({ items }: { items: string[] }) => (
  <ul className="list-disc space-y-2 pl-5 leading-relaxed marker:text-[#013399]">
    {items.map(t => <li key={t}>{t}</li>)}
  </ul>
);

const Details = ({ role }: { role: Role }) => (
  <dl className="space-y-3 leading-relaxed">
    <div><dt className="font-semibold">Time</dt><dd>{role.time}</dd></div>
    <div><dt className="font-semibold">We're looking for</dt><dd>{role.lookingFor}</dd></div>
  </dl>
);

const Open = ({ children, onDark }: { children: React.ReactNode; onDark?: boolean }) => (
  <span className={`inline-flex items-center rounded-xl border-[3px] border-dashed px-3.5 py-2 text-sm font-bold ${onDark ? 'border-[#F6A81C] text-[#F6A81C]' : 'border-[#013399] text-[#013399]'}`}>{children}</span>
);

/** The team at a glance. Open roles have a dashed outline, as on the recruiting posts. */
const StructureDiagram = () => (
  <figure className="mt-10 rounded-[28px] bg-[#013399] p-5 text-white sm:p-8">
    <figcaption className="sr-only">
      The Turon team: the President, with an open President Associate role; three Directors (Media, Academics, Operations), each with an open Associate role, working across every project; TuronMUN and Turon Debate, each with an open Project Lead role and team members; and one shared pool of volunteers.
    </figcaption>
    <div aria-hidden="true">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <span className="inline-flex items-center gap-3 rounded-2xl border-[3px] border-white px-6 py-3.5 font-vibe text-lg font-bold">
          <span className="h-4 w-4 rounded-full bg-[#F6A81C]" />President
        </span>
        <Open onDark>President Associate · open</Open>
      </div>
      <div className="mx-auto h-8 w-[3px] bg-white/50" />
      <div className="grid gap-3 sm:grid-cols-3">
        {['Media', 'Academics', 'Operations'].map(d => (
          <div key={d} className="flex flex-col gap-2 rounded-2xl bg-white p-4 text-[#001644]">
            <span className={label}>Director</span>
            <span className="font-vibe text-xl font-bold">{d}</span>
            <span className="self-start rounded-full border-2 border-dashed border-[#013399] px-3 py-1 text-sm font-bold text-[#013399]">+ Associate · open</span>
          </div>
        ))}
      </div>
      <div className="my-5 flex items-center gap-3">
        <span className="h-[3px] flex-1 bg-white/50" />
        <span className="text-center text-sm font-semibold text-[#D5DFF7]">Directors work across every project</span>
        <span className="h-[3px] flex-1 bg-white/50" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[{ name: 'TuronMUN', head: 'bg-[#F6A81C] text-[#001644]' }, { name: 'Turon Debate', head: 'bg-[#800032] text-white' }].map(p => (
          <div key={p.name} className="overflow-hidden rounded-2xl border-[3px] border-white">
            <div className={`px-5 py-3 font-vibe text-lg font-bold ${p.head}`}>{p.name}</div>
            <div className="flex flex-col items-start gap-2.5 p-5">
              <Open onDark>Project Lead · open</Open>
              <span className="font-semibold">Team members</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[3px] border-white px-5 py-4">
        <span className="font-vibe text-lg font-bold">Volunteers</span>
        <span className="text-[#D5DFF7]">One shared pool for the whole ecosystem</span>
      </div>
      <p className="mt-5 flex items-center gap-2.5 text-sm text-[#D5DFF7]">
        <span className="h-[18px] w-7 rounded-md border-[3px] border-dashed border-[#F6A81C]" />Open role: we're recruiting for it now
      </p>
    </div>
  </figure>
);

const ApplyLink = ({ className, children = 'Apply for this role' }: { className: string; children?: React.ReactNode }) => (
  <Link to="/apply" className={className}>{children}</Link>
);

export default function TeamRoles() {
  return (
    <div className="flex min-h-screen flex-col bg-white font-sans text-[#0D1E4A] antialiased">
      <TeamHead title="Roles · Turon Team" description={`What each open role on the Turon team does, and how to apply. Applications close ${DEADLINE}.`} />

      <header className="bg-[#013399] text-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 pt-4 sm:px-6">
          <TeamBrand dark />
          <ApplyLink className={`${applyGold} min-h-[44px] px-5 text-[15px] ${teamFocusDark}`}>Apply</ApplyLink>
        </div>
        <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pb-20">
          <Link to="/" className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md text-sm font-medium text-[#D5DFF7] hover:text-white ${teamFocusDark}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Meet the team
          </Link>
          <h1 className="mt-4 max-w-[14em] font-vibe text-[36px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[56px]">
            Roles and <span className="text-[#F6A81C]">responsibilities.</span>
          </h1>
          <p className="mt-5 max-w-[36em] text-[17px] leading-relaxed text-[#D5DFF7] sm:text-lg">
            Turon is a student-led ecosystem in Fergana. We bring quality opportunities to young people here, so they don't have to leave to find them. Our projects include TuronMUN and Turon Debate.
          </p>
          <nav aria-label="Open roles" className="mt-8 flex flex-wrap gap-3">
            {[['#president-associate', 'President Associate'], ['#director-associates', 'Director Associates'], ['#project-leads', 'Project Leads']].map(([href, text]) => (
              <a key={href} href={href} className={`inline-flex min-h-[44px] items-center rounded-full border-2 border-white px-4 text-[15px] font-semibold text-white hover:bg-white hover:text-[#013399] ${teamFocusDark}`}>{text}</a>
            ))}
          </nav>
        </div>
      </header>

      <main id="content" className="flex-1">
        <section aria-labelledby="how" className="mx-auto w-full max-w-5xl px-4 pt-16 sm:px-6 sm:pt-20">
          <p className={label}>How the team works</p>
          <h2 id="how" className="mt-3 max-w-[20em] font-vibe text-[28px] font-bold leading-[1.15] tracking-[-0.02em] sm:text-[38px]">
            One ecosystem. Directors across every project. A lead for each one.
          </h2>
          <StructureDiagram />
          <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {LEVELS.map(l => (
              <div key={l.name} className="rounded-2xl bg-[#F3F6FB] p-5">
                <dt className="font-vibe font-bold">{l.name}</dt>
                <dd className="mt-2 leading-relaxed">{l.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="open-roles" className="mx-auto w-full max-w-5xl px-4 pb-20 pt-16 sm:px-6 sm:pt-20">
          <p className={label}>Open roles</p>
          <h2 id="open-roles" className="mt-3 font-vibe text-[28px] font-bold tracking-[-0.02em] sm:text-[38px]">Find your role.</h2>

          {/* President Associate */}
          <article id="president-associate" aria-labelledby="pa-title" className="mt-9 scroll-mt-6 overflow-hidden rounded-[28px] border-2 border-[#DCE3F3]">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-[#F6A81C] px-6 py-6 text-[#001644] sm:px-8">
              <div>
                <h3 id="pa-title" className="font-vibe text-2xl font-extrabold tracking-[-0.01em] sm:text-[28px]">{PRESIDENT_ASSOCIATE.title}</h3>
                <p className="mt-1 font-semibold">{PRESIDENT_ASSOCIATE.tagline}</p>
              </div>
              <ApplyLink className={`${applyNavy} ${teamFocus}`} />
            </div>
            <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-2">
              <div>
                <h4 className={`${label} mb-3`}>What you'll do</h4>
                <Tasks items={PRESIDENT_ASSOCIATE.tasks} />
              </div>
              <div className="space-y-5">
                <div>
                  <h4 className={`${label} mb-2`}>Who you work with</h4>
                  <p className="leading-relaxed">You work closely with the President and the Project Leads, and report to the President.</p>
                </div>
                <Details role={PRESIDENT_ASSOCIATE} />
              </div>
            </div>
          </article>

          {/* Director Associates */}
          <div id="director-associates" className="mt-16 scroll-mt-6">
            <h3 className="font-vibe text-2xl font-extrabold tracking-[-0.01em]">Director Associates</h3>
            <p className="mt-2 max-w-[38em] text-lg leading-relaxed">Work under one Director. Like the Directors, your work reaches every project.</p>
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {DIRECTOR_ASSOCIATES.map(r => (
                <article key={r.id} id={r.id} aria-labelledby={`${r.id}-title`} className="flex scroll-mt-6 flex-col gap-5 rounded-3xl border-2 border-[#DCE3F3] p-6">
                  <div>
                    <p className={label}>{r.kicker}</p>
                    <h4 id={`${r.id}-title`} className="mt-1 font-vibe text-[22px] font-bold">{r.title}</h4>
                  </div>
                  <div>
                    <p className="mb-2.5 font-semibold">What you'll do</p>
                    <Tasks items={r.tasks} />
                  </div>
                  <Details role={r} />
                  <ApplyLink className={`${applyNavy} mt-auto self-start ${teamFocus}`}>Apply</ApplyLink>
                </article>
              ))}
            </div>
          </div>

          {/* Project Leads */}
          <div id="project-leads" className="mt-16 scroll-mt-6">
            <h3 className="font-vibe text-2xl font-extrabold tracking-[-0.01em]">Project Leads</h3>
            <p className="mt-2 max-w-[38em] text-lg leading-relaxed">Own one project from planning to event day, and lead its team members.</p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {PROJECT_LEADS.map(r => (
                <article key={r.id} id={r.id} aria-labelledby={`${r.id}-title`} className="flex scroll-mt-6 flex-col overflow-hidden rounded-3xl border-2 border-[#DCE3F3]">
                  <div className={`px-6 py-6 ${r.band === 'maroon' ? 'bg-[#800032] text-white' : 'bg-[#F6A81C] text-[#001644]'}`}>
                    <p className="text-[13px] font-bold uppercase tracking-[0.08em]">{r.kicker}</p>
                    <h4 id={`${r.id}-title`} className="mt-1 font-vibe text-[26px] font-bold">{r.title}</h4>
                    <p className="mt-1.5 font-medium">{r.about}</p>
                  </div>
                  <div className="flex flex-1 flex-col gap-5 p-6">
                    <div>
                      <p className="mb-2.5 font-semibold">What you'll do</p>
                      <Tasks items={r.tasks} />
                    </div>
                    <Details role={r} />
                    <ApplyLink className={`${applyNavy} mt-auto self-start ${teamFocus}`}>Apply</ApplyLink>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="apply-title" className="bg-[#013399] text-white">
          <div className="mx-auto grid w-full max-w-5xl items-start gap-10 px-4 py-16 sm:px-6 sm:py-20 md:grid-cols-2">
            <div>
              <h2 id="apply-title" className="font-vibe text-[32px] font-bold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
                You don't have to leave to <span className="text-[#F6A81C]">lead.</span>
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-[#D5DFF7]">Applications close <strong className="text-white">{DEADLINE}</strong>.</p>
              <ApplyLink className={`${applyGold} mt-7 ${teamFocusDark}`}>Apply now</ApplyLink>
            </div>
            <ol className="space-y-3.5">
              {[
                `Choose a role and apply at team.turon.one/apply by ${DEADLINE.replace(' 2027', '')}.`,
                'A short interview with the President, 15–20 minutes.',
                `Hear back by ${REPLY_BY}.`,
              ].map((step, i) => (
                <li key={step} className="flex items-start gap-4 rounded-2xl border-2 border-white/30 px-5 py-4 leading-relaxed">
                  <span className="font-vibe font-extrabold text-[#F6A81C]">{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <TeamFooter />
    </div>
  );
}
