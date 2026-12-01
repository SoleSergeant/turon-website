import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { formatClock } from '@/lib/munTimer';
import type { LiveConnection } from '@/hooks/useMunCommand';
import { getFlagUrl } from '@/hooks/useFlagOverrides';

/** Session clock with fixed-width digits. */
export function Clock({ seconds, className = '' }: { seconds: number; className?: string }) {
  const text = formatClock(seconds);
  return (
    <span className={`desk-clock ${className}`} role="timer" aria-label={`${text} left`}>
      {text.split('').map((ch, i) => <span key={i} className={ch === ':' ? 'sep' : undefined} aria-hidden>{ch}</span>)}
    </span>
  );
}

/** The country on a gold tent card, as delegates hold it up in committee. */
export function Placard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <span className={`placard ${className}`}>{children}</span>;
}

export function PageHeader({ title, lede, actions }: { title: string; lede?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-10">
      <div className="min-w-0">
        <h1 className="desk-title">{title}</h1>
        {lede && <p className="desk-lede">{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A section of the page: a heading on a rule, then its content. No box around it. */
export function Panel({ title, action, children, className = '', bodyClass = '', id }: {
  title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string; id?: string;
}) {
  return (
    <section className={`desk-section ${className}`} aria-labelledby={title && id ? id : undefined}>
      {title && (
        <div className="desk-section-head">
          <h2 id={id} className="desk-h2">{title}</h2>
          {action}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

/** Empty state: what's missing and what happens next. */
export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="border-l-[3px] border-desk-gold py-1 pl-4">
      <p className="text-[1.0625rem] font-semibold text-desk-ink">{title}</p>
      {children && <p className="mt-1 max-w-xl text-desk-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <p className="py-16 text-center text-sm text-desk-muted" role="status">{label}</p>;
}

/** Realtime state, shown only when it matters. */
export function ConnectionNote({ connection }: { connection: LiveConnection }) {
  if (connection === 'live') return null;
  return (
    <p role="status" className="rounded-lg border border-desk-gold/60 bg-desk-gold-wash px-3 py-2 text-sm text-desk-ink">
      {connection === 'connecting' ? 'Connecting to the live session…' : 'Connection lost. Reconnecting; the screen updates every few seconds meanwhile.'}
    </p>
  );
}

export interface DeskNavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  exact?: boolean;
}

/** Layout shared by the delegate dashboard and the chair site: a Turon-blue band with the
 *  name, the sections as tabs underneath, then the page. No sidebar. */
export function DeskShell({ brand, who, nav, extra, onSignOut, children }: {
  brand: React.ReactNode;
  who?: React.ReactNode;
  nav: DeskNavItem[];
  extra?: React.ReactNode;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const isActive = (item: DeskNavItem) =>
    item.exact ? location.pathname.replace(/\/+$/, '') === item.to.replace(/\/+$/, '') : location.pathname.startsWith(item.to);
  const active = [...nav].sort((a, b) => b.to.length - a.to.length).find(isActive);
  const tabs = useRef<HTMLElement>(null);
  // Keep the current tab in view on phones, where the row scrolls sideways.
  useEffect(() => {
    tabs.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [location.pathname]);

  return (
    <div className="desk min-h-[100dvh]">
      <Helmet>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&display=swap" />
      </Helmet>
      <a href="#desk-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-white focus:px-3 focus:py-2">Skip to content</a>

      <header className="on-deep bg-desk-navy text-white">
        <div className="mx-auto flex max-w-[72rem] items-center gap-4 px-4 pb-3 pt-4 sm:px-6 lg:px-8">
          <div className="min-w-0 flex-1">{brand}</div>
          {who && <div className="hidden min-w-0 truncate text-sm text-white/80 sm:block">{who}</div>}
          {extra}
          <button onClick={onSignOut} className="shrink-0 rounded-md px-2 py-1.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white">Sign out</button>
        </div>
        <nav ref={tabs} aria-label="Sections" className="desk-tabs mx-auto max-w-[72rem] px-2 sm:px-4 lg:px-6">
          {nav.map(item => (
            <Link key={item.to} to={item.to} aria-current={active === item ? 'page' : undefined}>
              {item.label}
              {!!item.badge && <span className="ml-1.5 rounded-[3px] bg-desk-gold px-1.5 text-xs font-bold text-desk-deep">{item.badge}<span className="sr-only"> waiting</span></span>}
            </Link>
          ))}
        </nav>
      </header>

      <main id="desk-main" className="mx-auto max-w-[72rem] px-4 pb-20 pt-8 sm:px-6 md:pt-12 lg:px-8">
        {children}
      </main>
    </div>
  );
}

/** Small flag for a country name (admin-uploaded flag first, then flagcdn). Nothing if unknown. */
export function Flag({ country, size = 40, className = 'h-4 w-6' }: { country?: string | null; size?: 24 | 40 | 80 | 160 | 320; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = getFlagUrl(country, size);
  if (!src || failed) return null;
  return <img src={src} alt="" aria-hidden onError={() => setFailed(true)} className={`shrink-0 rounded-[2px] object-cover ring-1 ring-black/10 ${className}`} loading="lazy" />;
}
