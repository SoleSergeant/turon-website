import React, { useCallback, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Link2, X } from 'lucide-react';
import { TeamBrand, TeamFooter, TeamHead, TeamSkip, teamFocus, teamFocusDark } from '@/components/team/TeamShell';
import { TEAM_ROLES, applyHref, findRole, type TeamRole } from '@/lib/teamRoles';

/**
 * team.turon.one/roles: how the team works and what each open role does.
 * The org chart is the menu: every open role in it (and in the short list
 * under it) opens that role's details in a panel (a bottom sheet on phones).
 * /roles#<slug> opens a role directly, so one role can be shared; old
 * anchors (#media, #academics, …) still work. Each Apply goes to
 * /apply?role=<slug>, which starts the join form with that role picked.
 * Role text lives in `lib/teamRoles.ts` (agreed with the President on
 * 2026-12-02); only launched projects are named (TuronMUN, Turon Debate).
 */

const DEADLINE = '15 January 2027';
const REPLY_BY = '31 January';
const ROLES_URL = 'https://team.turon.one/roles';

const applyButton = 'inline-flex min-h-[48px] items-center justify-center rounded-full px-6 font-semibold transition-colors';
const applyGold = `${applyButton} bg-[#F6A81C] text-[#001644] hover:bg-[#FFC04D]`;
const applyNavy = `${applyButton} bg-[#001644] text-white hover:bg-[#013399]`;

const label = 'text-[13px] font-bold uppercase tracking-[0.08em] text-[#013399]';

const LEVELS = [
  { name: 'President', text: 'Leads the whole ecosystem.' },
  { name: 'Directors', text: 'Media, Academics and Operations. Each works across every project.' },
  { name: 'Project Leads', text: 'One per project. Owns it from planning to event day.' },
  { name: 'Team members', text: 'Work in one project, under its Project Lead.' },
  { name: 'Volunteers', text: 'One shared pool for the whole ecosystem, not tied to a project.' },
];

const role = (slug: string) => TEAM_ROLES.find(r => r.slug === slug)!;

// ── The chart ───────────────────────────────────────────────────────────

/**
 * An open role in the chart: a dashed button with the role's full name.
 * `branch` hangs it under the person it works with (a white card), with a
 * small connector line; otherwise it sits on the blue (project leads).
 */
const OpenRole = ({ r, onOpen, branch }: { r: TeamRole; onOpen: (r: TeamRole) => void; branch?: boolean }) => (
  <button
    type="button"
    onClick={() => onOpen(r)}
    aria-haspopup="dialog"
    className={`group relative grid grid-cols-[1fr_auto] items-center gap-x-3 rounded-xl border-2 border-dashed px-3.5 py-2.5 text-left transition-colors ${
      branch
        ? `ml-5 w-[calc(100%-1.25rem)] border-[#E59A0E] bg-[#FFF6E5] text-[#7A4E00] hover:border-solid hover:bg-[#F6A81C] hover:text-[#001644] ${teamFocus}`
        : `w-full border-[#F6A81C] bg-[#F6A81C]/10 text-[#F6A81C] hover:border-solid hover:bg-[#F6A81C] hover:text-[#001644] ${teamFocusDark}`
    }`}
  >
    {branch && <span aria-hidden className="absolute -left-[18px] -top-3 h-[calc(50%+12px)] w-3 rounded-bl-md border-b-2 border-l-2 border-[#DCE3F3]" />}
    <span className="text-[15px] font-bold leading-snug">{r.name}</span>
    <span className="col-start-1 text-[13px] font-medium">Open role</span>
    <ArrowRight aria-hidden className="col-start-2 row-span-2 row-start-1 h-5 w-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
  </button>
);

const Person = ({ kicker, name, children }: { kicker: string; name: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 text-[#001644]">
    <div>
      <span className={label}>{kicker}</span>
      <p className="mt-0.5 font-vibe text-xl font-bold">{name}</p>
    </div>
    {children}
  </div>
);

/** The team at a glance. Every open role is a button that opens its details. */
const StructureChart = ({ onOpen }: { onOpen: (r: TeamRole) => void }) => (
  <div className="mt-10 rounded-[28px] bg-[#013399] p-4 text-white sm:p-8">
    <div className="mx-auto max-w-md">
      <Person kicker="Leads the ecosystem" name="President">
        <OpenRole r={role('president-associate')} onOpen={onOpen} branch />
      </Person>
    </div>
    <p className="mb-3 mt-6 text-center text-[13px] font-bold uppercase tracking-[0.08em] text-[#D5DFF7]">Directors · each has an associate</p>
    <div className="grid gap-3 md:grid-cols-3">
      {(['media-associate', 'academics-associate', 'operations-associate'] as const).map(slug => (
        <Person key={slug} kicker="Director" name={role(slug).title}>
          <OpenRole r={role(slug)} onOpen={onOpen} branch />
        </Person>
      ))}
    </div>
    <div className="my-5 flex items-center gap-3">
      <span className="h-[2px] flex-1 bg-white/40" />
      <span className="text-center text-sm font-semibold text-[#D5DFF7]">Directors work across every project</span>
      <span className="h-[2px] flex-1 bg-white/40" />
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      {[{ slug: 'turonmun-lead', head: 'bg-[#F6A81C] text-[#001644]' }, { slug: 'debate-lead', head: 'bg-[#800032] text-white' }].map(p => (
        <div key={p.slug} className="overflow-hidden rounded-2xl border-2 border-white/85">
          <p className={`px-5 py-3 font-vibe text-lg font-bold ${p.head}`}>{role(p.slug).title}</p>
          <div className="flex flex-col items-start gap-3 p-4">
            <OpenRole r={role(p.slug)} onOpen={onOpen} />
            <span className="font-semibold">Team members</span>
          </div>
        </div>
      ))}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-white/85 px-5 py-4">
      <span className="font-vibe text-lg font-bold">Volunteers</span>
      <span className="text-[#D5DFF7]">One shared pool for the whole ecosystem</span>
    </div>
    <p className="mt-5 flex items-center gap-2.5 text-sm text-[#D5DFF7]">
      <span aria-hidden className="h-[18px] w-7 shrink-0 rounded-md border-2 border-dashed border-[#F6A81C]" />
      Open role, recruiting now. Choose one to see what it involves and apply.
    </p>
  </div>
);

// ── The list ────────────────────────────────────────────────────────────

const GROUPS: { id: string; title: string; text: string; group: TeamRole['group'] }[] = [
  { id: 'president', title: 'President Associate', text: 'Works with the President.', group: 'president' },
  { id: 'director-associates', title: 'Director Associates', text: 'Work under one Director. Like the Directors, your work reaches every project.', group: 'director' },
  { id: 'project-leads', title: 'Project Leads', text: 'Own one project from planning to event day, and lead its team members.', group: 'lead' },
];

const RoleRow = ({ r, onOpen }: { r: TeamRole; onOpen: (r: TeamRole) => void }) => (
  <li>
    <button
      type="button"
      onClick={() => onOpen(r)}
      aria-haspopup="dialog"
      className={`group grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 rounded-2xl border-2 border-[#DCE3F3] px-5 py-4 text-left transition-colors hover:border-[#013399] ${teamFocus}`}
    >
      <span className="font-vibe text-[17px] font-bold text-[#001644]">{r.name}</span>
      <ArrowRight aria-hidden className="row-span-3 h-5 w-5 text-[#013399] transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
      <span className="leading-relaxed text-[#42557E]">{r.pitch}</span>
      <span className="text-sm font-semibold tabular-nums text-[#013399]">{r.hours} · {r.period}</span>
    </button>
  </li>
);

// ── The panel ───────────────────────────────────────────────────────────

const BAND: Record<TeamRole['band'], string> = {
  blue: 'bg-[#013399] text-white',
  gold: 'bg-[#F6A81C] text-[#001644]',
  maroon: 'bg-[#800032] text-white',
};

function RolePanel({ r, onClose, onMove }: { r: TeamRole; onClose: () => void; onMove: (r: TeamRole) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const i = TEAM_ROLES.indexOf(r);
  const prev = TEAM_ROLES[i - 1];
  const next = TEAM_ROLES[i + 1];
  const dark = r.band !== 'gold';

  // Slide in once, focus the close button, lock the page behind.
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true));
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { cancelAnimationFrame(id); document.body.style.overflow = before; };
  }, []);
  useEffect(() => { closeBtn.current?.focus(); setCopied(false); panel.current?.querySelector('[data-scroll]')?.scrollTo({ top: 0 }); }, [r.slug]);

  // Esc closes, ← → move between roles, Tab stays inside the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      const typing = (e.target as HTMLElement)?.closest('input, textarea');
      if (!typing && e.key === 'ArrowLeft' && prev) onMove(prev);
      if (!typing && e.key === 'ArrowRight' && next) onMove(next);
      if (e.key === 'Tab' && panel.current) {
        const items = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, onMove, prev, next]);

  const copyLink = async () => {
    const link = `${ROLES_URL}#${r.slug}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', link);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div aria-hidden onClick={onClose} className={`absolute inset-0 bg-[#001644]/50 transition-opacity duration-200 motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-panel-title"
        className={`absolute flex flex-col bg-white shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none
          inset-x-0 bottom-0 max-h-[90dvh] rounded-t-[24px] ${shown ? 'translate-y-0' : 'translate-y-full'}
          sm:inset-x-auto sm:inset-y-0 sm:right-0 sm:max-h-none sm:w-[460px] sm:rounded-none sm:translate-y-0 ${shown ? 'sm:translate-x-0' : 'sm:translate-x-full'}`}
      >
        <div className={`relative rounded-t-[24px] px-6 pb-5 pt-6 sm:rounded-none ${BAND[r.band]}`}>
          <span aria-hidden className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-current opacity-30 sm:hidden" />
          <p className="text-[13px] font-bold uppercase tracking-[0.08em] opacity-80">{r.kicker}</p>
          <h2 id="role-panel-title" className="mt-1 pr-12 font-vibe text-[26px] font-bold leading-tight">{r.title}</h2>
          <p className="mt-1.5 font-medium opacity-95">{r.pitch}</p>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/20 hover:bg-white/35 ${dark ? teamFocusDark : teamFocus}`}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div data-scroll className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div>
            <h3 className={`${label} mb-3`}>What you'll do</h3>
            <ul className="list-disc space-y-2 pl-5 leading-relaxed marker:text-[#013399]">
              {r.tasks.map(t => <li key={t}>{t}</li>)}
            </ul>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 rounded-2xl bg-[#F3F6FB] px-5 py-4 leading-relaxed">
            <dt className="font-semibold">Time</dt><dd>{r.time}</dd>
            <dt className="font-semibold">Period</dt><dd>{r.period}</dd>
            <dt className="font-semibold">Reports to</dt><dd>{r.reportsTo}</dd>
          </dl>
          <div>
            <h3 className={`${label} mb-2`}>We're looking for</h3>
            <p className="leading-relaxed">{r.lookingFor}</p>
          </div>
        </div>

        <div className="space-y-3 border-t border-[#DCE3F3] px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          <div className="flex gap-2">
            <Link to={applyHref(r)} className={`${applyNavy} flex-1 ${teamFocus}`}>Apply for this role</Link>
            <button type="button" onClick={copyLink} className={`${applyButton} gap-2 border-2 border-[#DCE3F3] px-4 text-[#013399] hover:border-[#013399] ${teamFocus}`}>
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
          <p className="text-sm text-[#42557E]" aria-live="polite">Applications close {DEADLINE}.</p>
          <div className="flex justify-between gap-3 text-sm font-semibold">
            <button type="button" disabled={!prev} onClick={() => prev && onMove(prev)} className={`inline-flex min-h-[44px] items-center gap-1 rounded-md text-[#013399] disabled:invisible ${teamFocus}`}>
              <ArrowLeft className="h-4 w-4" aria-hidden />{prev?.name}
            </button>
            <button type="button" disabled={!next} onClick={() => next && onMove(next)} className={`inline-flex min-h-[44px] items-center gap-1 rounded-md text-right text-[#013399] disabled:invisible ${teamFocus}`}>
              {next?.name}<ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────

export default function TeamRoles() {
  const location = useLocation();
  const navigate = useNavigate();
  const open = findRole(location.hash);
  const opener = useRef<HTMLElement | null>(null);

  const show = useCallback((r: TeamRole) => {
    if (!open) opener.current = document.activeElement as HTMLElement | null;
    navigate({ hash: r.slug }, { replace: true });
  }, [navigate, open]);

  const close = useCallback(() => {
    navigate({ hash: '' }, { replace: true });
    requestAnimationFrame(() => opener.current?.focus());
  }, [navigate]);

  return (
    <div className="flex min-h-screen flex-col bg-white font-sans text-[#0D1E4A] antialiased">
      <TeamSkip />
      <TeamHead
        title={open ? `${open.name} · Turon Team` : 'Roles · Turon Team'}
        description={open ? `${open.pitch} ${open.hours}, ${open.period}. Applications close ${DEADLINE}.` : `What each open role on the Turon team does, and how to apply. Applications close ${DEADLINE}.`}
      />

      <header className="bg-[#013399] text-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 pt-4 sm:px-6">
          <TeamBrand dark />
          <Link to="/apply" className={`${applyGold} min-h-[44px] px-5 text-[15px] ${teamFocusDark}`}>Apply</Link>
        </div>
        <div className="mx-auto w-full max-w-5xl px-4 pb-14 pt-10 sm:px-6 sm:pb-16">
          <Link to="/" className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md text-sm font-medium text-[#D5DFF7] hover:text-white ${teamFocusDark}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Meet the team
          </Link>
          <h1 className="mt-4 max-w-[14em] font-vibe text-[36px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[56px]">
            Roles and <span className="text-[#F6A81C]">responsibilities.</span>
          </h1>
          <p className="mt-5 max-w-[36em] text-[17px] leading-relaxed text-[#D5DFF7] sm:text-lg">
            Turon is a student-led ecosystem in Fergana. We bring quality opportunities to young people here, so they don't have to leave to find them. Our projects include TuronMUN and Turon Debate.
          </p>
          <p className="mt-6 inline-flex rounded-full bg-white/10 px-4 py-2 text-[15px] font-semibold">
            6 open roles · Applications close {DEADLINE}
          </p>
        </div>
      </header>

      <main id="content" tabIndex={-1} className="flex-1 outline-none">
        <section aria-labelledby="how" className="mx-auto w-full max-w-5xl px-4 pt-14 sm:px-6 sm:pt-16">
          <p className={label}>Open roles</p>
          <h2 id="how" className="mt-3 max-w-[20em] font-vibe text-[28px] font-bold leading-[1.15] tracking-[-0.02em] sm:text-[38px]">
            Choose a role to see what it involves.
          </h2>
          <p className="mt-3 max-w-[40em] text-lg leading-relaxed text-[#42557E]">
            The chart shows how the team works. Each open role sits under the person it works with.
          </p>
          <StructureChart onOpen={show} />
        </section>

        <section aria-labelledby="find" className="mx-auto w-full max-w-5xl px-4 pt-14 sm:px-6 sm:pt-16">
          <h2 id="find" className="font-vibe text-2xl font-extrabold tracking-[-0.01em]">All open roles</h2>
          <div className="mt-6 grid gap-8 md:grid-cols-3">
            {GROUPS.map(g => (
              <div key={g.id} id={g.id} className="scroll-mt-6">
                <h3 className="font-vibe text-lg font-bold">{g.title}</h3>
                <p className="mt-1 leading-relaxed text-[#42557E]">{g.text}</p>
                <ul className="mt-4 space-y-3">
                  {TEAM_ROLES.filter(r => r.group === g.group).map(r => <RoleRow key={r.slug} r={r} onOpen={show} />)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="levels" className="mx-auto w-full max-w-5xl px-4 pb-20 pt-14 sm:px-6 sm:pt-16">
          <h2 id="levels" className="font-vibe text-2xl font-extrabold tracking-[-0.01em]">How the team works</h2>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {LEVELS.map(l => (
              <div key={l.name} className="rounded-2xl bg-[#F3F6FB] p-5">
                <dt className="font-vibe font-bold">{l.name}</dt>
                <dd className="mt-2 leading-relaxed">{l.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="apply-title" className="bg-[#013399] text-white">
          <div className="mx-auto grid w-full max-w-5xl items-start gap-10 px-4 py-16 sm:px-6 sm:py-20 md:grid-cols-2">
            <div>
              <h2 id="apply-title" className="font-vibe text-[32px] font-bold leading-[1.08] tracking-[-0.02em] sm:text-[48px]">
                You don't have to leave to <span className="text-[#F6A81C]">lead.</span>
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-[#D5DFF7]">Applications close <strong className="text-white">{DEADLINE}</strong>.</p>
              <Link to="/apply" className={`${applyGold} mt-7 ${teamFocusDark}`}>Apply now</Link>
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

      {open && <RolePanel r={open} onClose={close} onMove={show} />}
    </div>
  );
}
