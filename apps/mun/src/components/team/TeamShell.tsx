import React from 'react';
import { TEAM_URL } from '@/lib/domains';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

/** The Turon hub mark: ring, three projects, gold centre. `currentColor` is the ring. */
export const TeamMark = ({ className = 'h-7 w-7' }: { className?: string }) => (
  <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
    <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="2.5" />
    <circle cx="16" cy="5" r="3" fill="currentColor" />
    <circle cx="6.5" cy="21.5" r="3" fill="currentColor" />
    <circle cx="25.5" cy="21.5" r="3" fill="currentColor" />
    <circle cx="16" cy="16" r="4.5" fill="#F6A81C" />
  </svg>
);

export const teamFocusDark = 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#F6A81C] focus-visible:ring-offset-2 focus-visible:ring-offset-[#013399]';
export const teamFocus = 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#013399] focus-visible:ring-offset-2 focus-visible:ring-offset-white';

/** First thing the Tab key reaches: jumps over the header to `<main id="content">`. */
export const TeamSkip = () => <a href="#content" className="skip-link">Skip to content</a>;

/** Fonts, icons and colours for every page on team.turon.one. */
export const TeamHead = ({ title, description }: { title: string; description: string }) => {
  // One address per page for search engines: team.turon.one/<page>.
  const { pathname } = useLocation();
  const canonical = `${TEAM_URL}${pathname}`;
  return (
  <Helmet>
    <title>{title}</title>
    <meta name="description" content={description} />
    <link rel="canonical" href={canonical} />
    <meta property="og:url" content={canonical} />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={description} />
    <meta name="theme-color" content="#013399" />
    <link rel="icon" type="image/svg+xml" href="/hub/assets/favicon.svg" />
    <link rel="apple-touch-icon" href="/hub/assets/apple-touch-icon.png" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700;800&display=swap" />
  </Helmet>
  );
};

/** The wordmark link: "turon team", back to the team page. */
export const TeamBrand = ({ dark }: { dark?: boolean }) => (
  <Link to="/" className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-md ${dark ? `text-white ${teamFocusDark}` : `text-[#013399] ${teamFocus}`}`}>
    <TeamMark />
    <span className="font-vibe text-xl font-extrabold tracking-[-0.02em]">turon</span>
    <span className={`text-[15px] ${dark ? 'text-[#C9D6F5]' : 'text-[#42557E]'}`}>team</span>
    <span className="sr-only">, home</span>
  </Link>
);

export const TeamFooter = () => (
  <footer className="bg-[#001644] text-sm text-[#C9D6F5]">
    <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 sm:px-6">
      <p className="flex min-h-[44px] items-center gap-2.5 text-white">
        <TeamMark className="h-6 w-6" />
        <span><span className="font-semibold">Turon</span> · Fergana, Uzbekistan</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-5">
        <Link to="/dashboard" className="inline-flex min-h-[44px] items-center rounded text-[#C9D6F5] underline-offset-2 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6A81C]">Team dashboard</Link>
        <a href="https://turon.one" className="inline-flex min-h-[44px] items-center rounded text-[#C9D6F5] underline-offset-2 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6A81C]">turon.one</a>
      </div>
    </div>
  </footer>
);
