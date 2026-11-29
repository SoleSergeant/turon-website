import React from 'react';
import { Helmet } from 'react-helmet-async';
import { ArrowLeft } from 'lucide-react';
import { useContent } from '@/content/store';
import ProgramApply from '@/components/program/ProgramApply';
import { RESEARCH_THEME } from '@/components/program/theme';
import { useResearchPaths } from './paths';

/** The T-funnel mark from apps/research (white T, teal dot). */
const Mark = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className="h-7 w-7 shrink-0">
    <path d="M8 7h48v11H40l-4 24h-8l-4-24H8z" fill="#fff" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
    <circle cx="32" cy="53" r="7.5" fill="#3BC9DB" />
  </svg>
);

const headerFocus = 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#3BC9DB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141B4D]';

/**
 * research.turon.one/apply: individual applications to Turon Research.
 * The look follows apps/research/assets/research.css (navy + teal). Links back
 * to the static site are plain <a>, since that site isn't part of this app.
 */
export default function ResearchApply() {
  const general = useContent('general');
  const { apply, home } = useResearchPaths();

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F5FA] font-sans text-[#1A2156] antialiased">
      <Helmet>
        <title>Apply · Turon Research</title>
        <meta name="description" content="Apply to Turon Research." />
        <meta name="theme-color" content="#141B4D" />
        <link rel="icon" type="image/svg+xml" href="/research/assets/favicon.svg" />
        <link rel="apple-touch-icon" href="/research/assets/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700;800&display=swap" />
      </Helmet>

      <header className="bg-[#141B4D]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <a href={home} aria-label="Turon Research, home" className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-md font-vibe text-lg font-extrabold tracking-[-0.02em] text-white ${headerFocus}`}>
            <Mark /><span>turon</span> <span className="-ml-1 font-medium text-[#3BC9DB]">research</span>
          </a>
          <a href={home} className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm font-medium text-[#D3D7F7] hover:text-white ${headerFocus}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> <span className="hidden min-[380px]:inline">About the programme</span><span className="min-[380px]:hidden">Back</span>
          </a>
        </div>
        <div aria-hidden className="h-1 bg-gradient-to-r from-[#33409A] via-[#283480] to-[#0B7285]" />
      </header>

      <main id="content" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8 sm:pt-12">
        <ProgramApply
          project="research"
          name="Turon Research"
          t={RESEARCH_THEME}
          returnTo={apply}
          copy={{
            intro: 'Open to school students. Apply on your own: sign in, tell us about yourself and answer a few questions.',
            schoolLabel: 'School',
            updatesUrl: general.telegram_url,
          }}
        />
      </main>

      <footer className="bg-[#141B4D] text-sm text-[#D3D7F7]">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-6">
          <Mark />
          <p><span className="font-semibold text-white">Turon Research</span> · Fergana, Uzbekistan</p>
        </div>
      </footer>
    </div>
  );
}
