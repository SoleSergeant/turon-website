import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { LogOut, Menu, X } from 'lucide-react';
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
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
      <div className="min-w-0">
        <h1 className="desk-title">{title}</h1>
        {lede && <p className="desk-lede">{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, action, children, className = '', bodyClass = 'p-4 sm:p-5', id }: {
  title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string; id?: string;
}) {
  return (
    <section className={`desk-panel ${className}`} aria-labelledby={title && id ? id : undefined}>
      {title && (
        <div className="desk-panel-head">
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
    <div className="rounded-xl border border-dashed border-desk-line-strong bg-white/60 px-5 py-10 text-center">
      <p className="font-semibold text-desk-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-desk-muted">{children}</p>}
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

/** Sidebar layout shared by the delegate dashboard and the chair site. */
export function DeskShell({ brand, context, nav, footer, onSignOut, children }: {
  brand: React.ReactNode;
  context?: React.ReactNode;
  nav: DeskNavItem[];
  footer?: React.ReactNode;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (item: DeskNavItem) =>
    item.exact ? location.pathname.replace(/\/+$/, '') === item.to.replace(/\/+$/, '') : location.pathname.startsWith(item.to);
  const active = [...nav].sort((a, b) => b.to.length - a.to.length).find(isActive);

  const rail = (
    <div className="desk-rail flex h-full flex-col">
      <div className="px-5 pb-4 pt-5">{brand}</div>
      {context && <div className="mx-3 mb-3 rounded-lg bg-white/[0.06] px-3 py-3 text-sm">{context}</div>}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3" aria-label="Main">
        {nav.map(item => {
          const Icon = item.icon;
          const current = active === item;
          return (
            <Link key={item.to} to={item.to} aria-current={current ? 'page' : undefined} className="desk-rail-link">
              <Icon className={`h-[18px] w-[18px] shrink-0 ${current ? 'text-desk-gold' : 'text-white/55'}`} aria-hidden />
              <span className="flex-1">{item.label}</span>
              {!!item.badge && (
                <span className="rounded-md bg-desk-gold px-1.5 py-0.5 text-xs font-bold text-desk-deep">
                  {item.badge}<span className="sr-only"> waiting</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 px-3 py-3">
        {footer}
        <button onClick={onSignOut} className="desk-rail-link w-full">
          <LogOut className="h-[18px] w-[18px] text-white/55" aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="desk min-h-[100dvh]">
      <Helmet>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&display=swap" />
      </Helmet>
      <a href="#desk-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">Skip to content</a>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] lg:block">{rail}</aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-desk-deep/60" onClick={() => setOpen(false)} aria-hidden />
          <div className="relative h-full w-[280px] max-w-[85%]">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-2 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/80 hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
            {rail}
          </div>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 bg-desk-deep px-2 text-white lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10">
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-[0.9375rem] font-semibold">{active?.label}</span>
        </header>
        <main id="desk-main" className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 md:pt-10 lg:px-10">
          {children}
        </main>
      </div>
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
