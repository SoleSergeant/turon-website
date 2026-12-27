import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useContent } from '@/content/store';
import ProgramApply from '@/components/program/ProgramApply';
import { VIBE_THEME } from '@/components/program/theme';
import { useVibePath } from './paths';

/** vibe.turon.one/apply (and /vibe/apply on the app host): team applications for Vibe Turon. */
export default function VibeApply() {
  const v = useContent('vibe');
  const general = useContent('general');
  const path = useVibePath();
  const telegram = v.telegram_url || general.telegram_url;

  return (
    <div className="flex min-h-screen flex-col bg-vibe-violet-50 font-sans text-vibe-navy-900 antialiased">
      <a href="#content" className="skip-link">Skip to content</a>
      <Helmet>
        <title>{`Apply · ${v.name}`}</title>
        <meta name="description" content={`Apply to ${v.name}, alone or as a team.`} />
        <meta name="theme-color" content="#011F5C" />
        <link rel="icon" type="image/svg+xml" href="/vibe/favicon.svg" />
        <link rel="apple-touch-icon" href="/vibe/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@600;700;800&display=swap" />
      </Helmet>

      <header className="border-b border-vibe-navy/10 bg-white">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <Link to={path('/')} aria-label={`${v.name} home`} className={`rounded-lg ${VIBE_THEME.focus}`}>
            <img src="/vibe/mark.svg" alt="" width={107} height={107} className="h-10 w-10" />
          </Link>
          <Link to={path('/')} className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-vibe-navy-800 hover:text-vibe-violet-700 ${VIBE_THEME.focus}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> About {v.name}
          </Link>
        </div>
      </header>

      <main id="content" tabIndex={-1} className="mx-auto min-h-[100dvh] w-full max-w-3xl flex-1 outline-none px-4 pb-16 pt-8 sm:pt-12">
        <ProgramApply
          project="vibe"
          name={v.name}
          t={VIBE_THEME}
          returnTo={path('/apply')}
          copy={{
            intro: 'Apply alone or with a team of up to four. The captain applies first and shares a code with the rest of the team.',
            schoolLabel: 'School or university',
            updatesUrl: telegram,
          }}
        />
      </main>

      <footer className="bg-vibe-navy-900 text-sm text-white/70">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-6">
          <img src="/vibe/mark-white.svg" alt="" width={107} height={107} loading="lazy" className="h-8 w-8" />
          <p><span className="font-semibold text-white">{v.name}</span> · Fergana, Uzbekistan</p>
        </div>
        <div aria-hidden className="flex h-1.5"><span className="flex-[3] bg-vibe-navy" /><span className="flex-1 bg-vibe-violet" /></div>
      </footer>
    </div>
  );
}
