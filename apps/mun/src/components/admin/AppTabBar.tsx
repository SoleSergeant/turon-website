import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ClipboardList, Gavel, Home, Menu, QrCode, Sunrise, type LucideIcon } from 'lucide-react';
import { adminPath } from '@/lib/adminPath';
import { appTabs, tabHref, type AppPage, type AppTab } from '@/lib/adminApp';
import { PROJECT_LABELS, TODAY_PATH, type Membership, type ProjectId } from '@/lib/adminNav';
import type { WaitingItem } from '@/lib/adminToday';

const ICONS: Record<AppTab['id'], LucideIcon> = { home: Home, applications: ClipboardList, checkin: QrCode, judging: Gavel };

interface Props {
  memberships: Membership[];
  pathname: string;
  /** Waiting work from Today: counts on Applications and in its sheet. */
  items: WaitingItem[];
  go: (e: React.MouseEvent | null, path: string, project?: ProjectId) => void;
  onMore: () => void;
}

const Badge = ({ n, className = '' }: { n: number; className?: string }) => (n > 0 ? (
  <span className={`rounded-full bg-panel-600 px-1.5 text-[11px] font-semibold leading-[18px] tabular-nums text-white ${className}`}>
    {n > 99 ? '99+' : n}<span className="sr-only"> waiting</span>
  </span>
) : null);

/** Turon Admin's bottom bar on phones and tablets (touch; a computer's narrow window keeps the menu button). A tab with several pages opens a sheet to pick one. */
export default function AppTabBar({ memberships, pathname, items, go, onMore }: Props) {
  const [sheet, setSheet] = useState<AppTab | null>(null);
  const tabs = appTabs(memberships);
  const waiting = (pages: AppPage[]) => items.filter(i => pages.some(p => p.path === i.path)).reduce((n, i) => n + i.count, 0);
  const cell = (active: boolean) => `relative flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-panel-500 ${active ? 'text-panel-700' : 'text-gray-600'}`;

  const inside = (Icon: LucideIcon, label: string, active: boolean, n = 0) => (
    <>
      <span className={`relative flex h-7 w-14 items-center justify-center rounded-full ${active ? 'bg-panel-100' : ''}`}>
        <Icon size={20} aria-hidden="true" />
        <Badge n={n} className="absolute -top-1 left-8" />
      </span>
      {label}
    </>
  );

  return (
    <>
      <nav aria-label="Main" className="admin-chrome z-10 shrink-0 border-t border-gray-200 pb-[env(safe-area-inset-bottom)] lg:hidden [@media(pointer:fine)]:hidden">
        <ul className="mx-auto flex max-w-lg">
          {tabs.map(t => {
            const active = t.pages.some(p => p.path === pathname);
            const Icon = t.pages[0].path === TODAY_PATH ? Sunrise : ICONS[t.id];
            const n = t.id === 'applications' ? waiting(t.pages) : 0;
            const only = t.pages.length === 1 ? t.pages[0] : null;
            return (
              <li key={t.id} className="flex-1">
                {only ? (
                  <Link to={adminPath(tabHref(only))} onClick={e => go(e, tabHref(only), only.project ?? undefined)}
                    aria-current={active ? 'page' : undefined} className={cell(active)}>
                    {inside(Icon, t.label, active, n)}
                  </Link>
                ) : (
                  <button type="button" onClick={() => setSheet(t)} aria-haspopup="dialog" aria-current={active ? 'page' : undefined} className={cell(active)}>
                    {inside(Icon, t.label, active, n)}
                  </button>
                )}
              </li>
            );
          })}
          <li className="flex-1">
            <button type="button" onClick={onMore} aria-label="More: open menu" className={cell(false)}>{inside(Menu, 'More', false)}</button>
          </li>
        </ul>
      </nav>
      {sheet && (
        <PickSheet tab={sheet} pathname={pathname} count={p => waiting([p])} onClose={() => setSheet(null)}
          onPick={(e, p) => { setSheet(null); go(e, tabHref(p), p.project ?? undefined); }} />
      )}
    </>
  );
}

function PickSheet({ tab, pathname, count, onPick, onClose }: {
  tab: AppTab; pathname: string; count: (p: AppPage) => number;
  onPick: (e: React.MouseEvent, p: AppPage) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const all = [...(ref.current?.querySelectorAll<HTMLElement>('a, button') ?? [])];
      const i = all.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, while the sheet is open
  }, []);

  // "Delegates" needs its project beside it only when the list mixes projects.
  const mixed = new Set(tab.pages.map(p => p.project)).size > 1;
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/50 lg:hidden" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="app-sheet-title" onClick={e => e.stopPropagation()}
        className="max-h-[80dvh] w-full overflow-y-auto rounded-t-2xl bg-white pb-[calc(env(safe-area-inset-bottom)+0.5rem)] shadow-xl">
        <div className="flex items-center justify-between px-5 pb-1 pt-4">
          <h2 id="app-sheet-title" className="text-lg font-semibold text-gray-900">{tab.label}</h2>
          <button type="button" onClick={onClose} className="min-h-11 px-2 text-sm font-medium text-gray-600">Close</button>
        </div>
        <ul className="divide-y divide-gray-100 px-2">
          {tab.pages.map(p => {
            const own = p.project && p.label === PROJECT_LABELS[p.project];
            return (
              <li key={p.path}>
                <Link to={adminPath(tabHref(p))} onClick={e => onPick(e, p)} aria-current={pathname === p.path ? 'page' : undefined}
                  className={`flex min-h-[56px] items-center gap-3 rounded-lg px-3 ${pathname === p.path ? 'bg-panel-50' : ''}`}>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full project-dot-${p.project}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium text-gray-900">
                    {p.label}{mixed && p.project && !own && <span className="ml-2 text-sm font-normal text-gray-500">{PROJECT_LABELS[p.project]}</span>}
                  </span>
                  <Badge n={count(p)} />
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
