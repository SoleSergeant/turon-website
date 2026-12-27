/** The frame of Turon Research's app pages, the same as the static ones (scripts/research-pages.mjs). */
import React from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useLocation } from 'react-router-dom';
import { HUB_URL } from '@/lib/domains';
import type { ApplyTheme } from '@/components/program/theme';
import { useResearchPaths } from './paths';
import '../../../../research/assets/research.css';

export const TELEGRAM = 'https://t.me/TuronMUN';
export const MAIL = 'contact@turon.one';

const Mark = () => (
  <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <path d="M8 7h48v11H40l-4 24h-8l-4-24H8z" fill="#fff" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
    <circle cx="32" cy="53" r="7.5" fill="#3BC9DB" />
  </svg>
);

export type Inside = { path: string; label: string }[];
export function Paper({ title, signedIn, current, noindex, inside, children }: {
  title: string; signedIn?: boolean; current?: 'help' | 'me'; noindex?: boolean; children: React.ReactNode;
  /** The menu of someone who is in the School; the public pages stay in the footer. */
  inside?: Inside;
}) {
  const { at, home, help, me } = useResearchPaths();
  const { pathname } = useLocation();
  const logo = <a className="logo" href={home} aria-label="Turon Research, home"><Mark /><span>turon <b>research</b></span></a>;
  return (
    <div className="wrap">
      <Helmet>
        <title>{`${title} · Turon Research`}</title>
        <meta name="theme-color" content="#013399" />
        {noindex && <meta name="robots" content="noindex" />}
        <link rel="icon" type="image/svg+xml" href="/research/assets/favicon.svg" />
      </Helmet>
      <a className="skip" href="#content">Skip to content</a>
      <header className="top">
        {logo}
        <nav className="main" aria-label="Main">
          {inside ? inside.map(x => <Link key={x.path} to={x.path} aria-current={pathname.replace(/\/$/, '') === x.path ? 'page' : undefined}>{x.label}</Link>) : <>
            <a href={at('about')}>About</a><a href={at('claims')}>Claims</a><a href={at('papers')}>Papers</a>
            <Link to={help} aria-current={current === 'help' ? 'page' : undefined}>Help out</Link>
            <Link to={me} className="me" aria-current={current === 'me' ? 'page' : undefined}>{signedIn ? 'My paper' : 'Sign in'}</Link>
          </>}
        </nav>
      </header>
      <main id="content">{children}</main>
      <footer className="foot">
        {logo}<span>Fergana, Uzbekistan</span>
        <div>
          {inside && <a href={at('about')}>About</a>}<a href={at('parents')}>For parents</a>
          <a href={TELEGRAM} target="_blank" rel="noopener noreferrer">Telegram</a>
          <a href="https://www.instagram.com/turon.mun/" target="_blank" rel="noopener noreferrer">Instagram</a>
          <a href={`mailto:${MAIL}`}>{MAIL}</a>
          <a href={`${HUB_URL}/privacy`}>Privacy</a>
        </div>
      </footer>
    </div>
  );
}

/** A sheet with its margin. */
export const Row = ({ margin, tight, className, children }: { margin?: React.ReactNode; tight?: boolean; className?: string; children: React.ReactNode }) => (
  <section className={`row${tight ? ' tight' : ''}${className ? ` ${className}` : ''}`}><div className="p">{children}</div><div className="n">{margin}</div></section>
);
/** A handwritten note in the margin. */
export const Note = ({ q, children }: { q: string; children?: React.ReactNode }) => <p><b>{q}</b>{children}</p>;
/** The one thing to do now. */
export const Now = ({ title, text, children }: { title: string; text?: React.ReactNode; children?: React.ReactNode }) => (
  <div className="now"><h2>{title}</h2>{text && <p>{text}</p>}{children && <div className="bs">{children}</div>}</div>
);
export const Tg = ({ className = 'b', href = TELEGRAM, onClick, children }: { className?: string; href?: string; onClick?: () => void; children: React.ReactNode }) => (
  <a className={className} href={href} onClick={onClick} target="_blank" rel="noopener noreferrer">{children}</a>
);
export const Loading = () => <Row className="loading"><p className="wait" role="status">Loading…</p></Row>;
export const Failed = ({ message, retry }: { message: string; retry: () => void }) => (
  <Row><h1 className="sm">This page couldn’t load</h1><p className="lead top14">{message}</p><div className="bs"><button type="button" className="b" onClick={retry}>Try again</button></div></Row>
);

const ring = 'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#0B7285]';
/** Sign-in (ProgramSignIn) on paper: flat, square, the site's own buttons. */
export const PAPER_THEME: ApplyTheme = {
  card: 'max-w-[460px] font-sans', panel: '', heading: '', body: 'text-[#0D1E4A]', muted: 'text-[#42557E]',
  label: 'mb-1 block text-base font-semibold text-[#0D1E4A]',
  input: 'min-h-[50px] w-full rounded border-[1.5px] border-[#42557E] bg-white px-3 py-2.5 text-base text-[#0D1E4A]',
  primary: 'b justify-center', secondary: 'b o justify-center gap-2.5',
  link: `rounded text-[#013399] underline underline-offset-4 ${ring}`, danger: '', focus: ring, accentText: 'text-[#0B7285]', rule: 'bg-[#C6D2EA]',
  error: 'text-sm font-medium text-[#A11235]', tabOn: '', tabOff: '', code: '',
};
