import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useContent } from '@/content/store';
import ProgramApply from '@/components/program/ProgramApply';
import { TEAM_THEME } from '@/components/program/theme';
import { applyHref, findRole, preselectRole } from '@/lib/teamRoles';
import { TeamBrand, TeamFooter, TeamHead, TeamSkip, teamFocusDark } from '@/components/team/TeamShell';

/**
 * team.turon.one/apply: "Join the team". One person per application; the role
 * is the first question of the form, which Owners edit at /admin/form.
 * /apply?role=<slug> (the Apply buttons on /roles) starts the form with that
 * role picked, and keeps it through sign-in (`lib/teamRoles.ts`).
 */
export default function TeamApply() {
  const general = useContent('general');
  const [params] = useSearchParams();
  const role = findRole(params.get('role'));

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F6FB] font-sans text-[#0D1E4A] antialiased">
      <TeamSkip />
      <TeamHead title="Join the team · Turon Team" description="Apply to join the Turon team: a project team, media, academics, operations or volunteering." />

      <header className="bg-[#013399]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <TeamBrand dark />
          <Link to={role ? `/roles#${role.slug}` : '/'} className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm font-medium text-[#D5DFF7] hover:text-white ${teamFocusDark}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> <span className="hidden min-[380px]:inline">{role ? `Back to ${role.name}` : 'Meet the team'}</span><span className="min-[380px]:hidden">Back</span>
          </Link>
        </div>
      </header>

      <main id="content" tabIndex={-1} className="mx-auto min-h-[100dvh] w-full max-w-3xl flex-1 outline-none px-4 pb-16 pt-8 sm:pt-12">
        <ProgramApply
          project="team"
          name="the Turon team"
          t={TEAM_THEME}
          returnTo={applyHref(role)}
          prefill={role ? qs => preselectRole(qs, role.slug) : undefined}
          copy={{
            intro: 'Sign in, tell us about yourself, choose the role you want and answer a few questions. We read every application.',
            schoolLabel: 'School or university',
            updatesUrl: general.telegram_url,
          }}
        />
      </main>

      <TeamFooter />
    </div>
  );
}
