import { plainError } from '@/lib/plainError';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronRight, RefreshCw } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { useAdminRole } from '@/hooks/useAdminRole';
import { useContent } from '@/content/store';
import { useDebateRegistrationOpen } from '@/hooks/useDebateRegistrationOpen';
import { adminPath } from '@/lib/adminPath';
import { PROJECT_KEY, PROJECT_LABELS, visibleProjects, type ProjectId } from '@/lib/adminNav';
import { ageLabel, total, type TodayProject, type WaitingItem } from '@/lib/adminToday';
import { cachedToday, loadToday, onTodayInvalidated, type TodayData } from '@/lib/adminTodayData';
import type { RoundState } from '@/lib/programRules';


const ROUND_TEXT: Record<RoundState, string> = {
  none: 'No round yet', unscheduled: 'Round not scheduled', upcoming: 'Opens soon', open: 'Applications open', closed: 'Applications closed',
};

const remember = (p: ProjectId) => { try { sessionStorage.setItem(PROJECT_KEY, p); } catch { /* falls back to TuronMUN */ } };

/** Admin → Today: everything waiting, across every project this admin works in. */
export default function Today() {
  const { memberships, fullName, loading: roleLoading } = useAdminRole();
  const navigate = useNavigate();
  const [data, setData] = useState<TodayData | null>(() => cachedToday(memberships));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const debateReg = useDebateRegistrationOpen();
  const vibe = useContent('vibe') as { status?: string; registration_url?: string };

  useEffect(() => onTodayInvalidated(() => setReload(n => n + 1)), []);
  useEffect(() => {
    if (roleLoading || !memberships.length) return;
    let live = true;
    setBusy(true);
    loadToday(memberships, reload > 0)
      .then(d => { if (live) { setData(d); setError(null); } })
      .catch(e => { if (live) setError(plainError(e?.message || 'Could not load')); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [memberships, roleLoading, reload]);

  const projects = visibleProjects(memberships);
  const items = data?.items ?? [];
  const alerts = data?.alerts ?? [];
  const waiting = total(items);
  const first = (fullName || '').split(' ')[0];

  const status = (p: TodayProject): string => {
    if (p === 'team') return data?.rounds.team ? ROUND_TEXT[data.rounds.team] : '';
    if (p === 'mun') return data?.seasonName ?? '';
    if (p === 'debate') return debateReg.open ? 'Registration open' : 'Registration closed';
    if (p === 'vibe') {
      if (vibe.status === 'finished') return 'Finished';
      if (vibe.registration_url) return vibe.status === 'open' ? 'Registration open' : 'Coming soon';
      return data?.rounds.vibe ? ROUND_TEXT[data.rounds.vibe] : '';
    }
    return data?.rounds.research ? ROUND_TEXT[data.rounds.research] : '';
  };

  const open = (e: React.MouseEvent, path: string, project?: TodayProject) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (project && project !== 'team') remember(project);
    navigate(adminPath(path));
  };

  const headline = !data
    ? error ? 'Today didn’t load.' : 'Loading what’s waiting…'
    : waiting === 0 && alerts.length === 0
      ? data.failed.length ? 'Some of this didn’t load.' : 'Nothing is waiting.'
      : `${waiting} waiting${alerts.length ? `, ${alerts.length} need${alerts.length === 1 ? 's' : ''} attention` : ''}.`;

  return (
    <AdminLayout title="Today">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-gray-600">
              {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
              {first ? ` · Hi ${first}` : ''}
            </p>
            <h2 className="mt-1 text-2xl font-semibold text-gray-900 max-sm:min-h-[4rem]" aria-live="polite">{headline}</h2>
          </div>
          <button
            type="button"
            onClick={() => setReload(n => n + 1)}
            disabled={busy}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <span className="flex-1">Couldn’t load Today: {error}</span>
            <button type="button" onClick={() => setReload(n => n + 1)} className="rounded-md border border-red-200 bg-white px-3 py-1.5 font-semibold">Try again</button>
          </div>
        )}

        {alerts.length > 0 && (
          <section aria-labelledby="today-alerts" className="space-y-2">
            <h3 id="today-alerts" className="sr-only">Needs attention</h3>
            {alerts.map(a => (
              <div
                key={a.key}
                className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm ${a.tone === 'red' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
              >
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="min-w-[14rem] flex-1"><strong className="font-semibold">{a.title}</strong> {a.text}</span>
                <Link
                  to={adminPath(a.path)}
                  onClick={e => open(e, a.path)}
                  className={`inline-flex min-h-10 items-center rounded-md border bg-white px-3 font-semibold ${a.tone === 'red' ? 'border-red-200' : 'border-amber-200'}`}
                >
                  {a.action}
                </Link>
              </div>
            ))}
          </section>
        )}

        {!data && !error && (
          <div className="grid gap-4 md:grid-cols-2" aria-hidden="true">
            {[0, 1].map(i => (
              <div key={i} className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
                <div className="h-4 w-1/3 animate-pulse rounded bg-gray-100" />
                <div className="h-8 animate-pulse rounded bg-gray-100" />
                <div className="h-8 animate-pulse rounded bg-gray-100" />
              </div>
            ))}
          </div>
        )}

        {data && waiting === 0 && alerts.length === 0 && data.failed.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white px-6 py-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-green-700" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-gray-900">All clear</h3>
            <p className="text-sm text-gray-600">No applications, registrations or messages are waiting.</p>
          </div>
        )}

        {data && (items.length > 0 || data.failed.length > 0) && (
          <div className="grid items-start gap-4 md:grid-cols-2">
            {[...projects, { id: 'team' as const, label: PROJECT_LABELS.team }].map(p => {
              const mine = items.filter(i => i.project === p.id);
              const failed = data.failed.filter(f => f.project === p.id);
              if (!mine.length && !failed.length) return null;
              return (
                <section key={p.id} aria-labelledby={`today-${p.id}`} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                  <h3 id={`today-${p.id}`} className="flex items-center gap-2.5 border-b border-gray-100 px-5 py-3.5 font-semibold text-gray-900">
                    <span className={`h-2.5 w-2.5 rounded-full project-dot-${p.id}`} aria-hidden="true" />
                    {p.label}
                    <span className="ml-auto text-xs font-medium text-gray-600">{status(p.id)}</span>
                  </h3>
                  <ul className="py-1.5">
                    {mine.map(i => <ItemRow key={i.key} item={i} onOpen={e => open(e, i.path, i.project)} />)}
                    {failed.map(f => (
                      <li key={f.key} className="flex items-center gap-3 px-5 py-2.5 text-sm text-gray-600">
                        <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                        <span className="flex-1">{f.label}: couldn’t load</span>
                        <button type="button" onClick={() => setReload(n => n + 1)} className="rounded-md px-2 py-1 font-semibold text-panel-700 hover:bg-panel-50">Retry</button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        <section aria-labelledby="today-projects" className="space-y-2">
          <h3 id="today-projects" className="text-sm font-semibold text-gray-600">Projects</h3>
          <div className="flex flex-wrap gap-2">
            {projects.map(p => (
              <Link
                key={p.id}
                to={adminPath(p.groups[0].tabs[0].path)}
                onClick={e => open(e, p.groups[0].tabs[0].path, p.id)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 hover:border-gray-300"
              >
                <span className={`h-2 w-2 rounded-full project-dot-${p.id}`} aria-hidden="true" />
                <strong className="font-semibold">{p.label}</strong>
                {status(p.id) && <span className="text-gray-600">{status(p.id)}</span>}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}

function ItemRow({ item, onOpen }: { item: WaitingItem; onOpen: (e: React.MouseEvent) => void }) {
  const age = ageLabel(item.oldest);
  return (
    <li className="flex items-center gap-3 px-5 py-2.5">
      <span className="min-w-[2.5rem] rounded-md bg-orange-50 py-1 text-center text-sm font-bold tabular-nums text-orange-800">{item.count}</span>
      <span className="min-w-0 flex-1 text-sm text-gray-900">
        {item.label}
        {age && <span className="block text-xs text-gray-600">Oldest: {age}</span>}
      </span>
      <Link
        to={adminPath(item.path)}
        onClick={onOpen}
        aria-label={`${item.action}: ${item.count} ${item.label.toLowerCase()}`}
        className="inline-flex min-h-10 items-center gap-1 rounded-md bg-panel-50 px-3 text-sm font-semibold text-panel-700 hover:bg-panel-100"
      >
        {item.action} <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </li>
  );
}
