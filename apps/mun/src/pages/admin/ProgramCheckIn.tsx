import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import StatTiles from '@/components/admin/StatTiles';
import { useToast } from '@/hooks/use-toast';
import { fetchCheckinList, fetchCurrentRound, setCheckIn, type CheckinRow, type ProgramProject, type ProgramRound, errorMessage } from '@/lib/program';
import { PROGRAMS } from '@/lib/program';

/**
 * Admin → Vibe Turon → Check-in (owner, lead, desk). Accepted teams only;
 * the list shows name, team and status, never contact details or answers.
 */
export default function ProgramCheckIn({ project }: { project: ProgramProject }) {
  const { toast } = useToast();
  const [round, setRound] = useState<ProgramRound | null>(null);
  const [rows, setRows] = useState<CheckinRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const r = await fetchCurrentRound(project);
      setRound(r);
      setRows(r ? await fetchCheckinList(r.id) : []);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [project]);

  useEffect(() => { load(); }, [load]);

  const teams = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { name: string; people: CheckinRow[] }>();
    rows
      .filter(r => !q || r.full_name.toLowerCase().includes(q) || (r.team_name ?? '').toLowerCase().includes(q))
      .forEach(r => {
        const t = map.get(r.application_id) ?? { name: r.team_name || r.full_name, people: [] };
        t.people.push(r);
        map.set(r.application_id, t);
      });
    return [...map.entries()];
  }, [rows, search]);

  const checked = rows.filter(r => r.checked_in_at).length;

  const toggle = async (r: CheckinRow) => {
    const next = !r.checked_in_at;
    setBusy(r.member_id);
    try {
      const at = await setCheckIn(r.member_id, next);
      setRows(prev => prev.map(x => (x.member_id === r.member_id ? { ...x, checked_in_at: next ? (at as string) || new Date().toISOString() : null } : x)));
    } catch (err) {
      toast({ title: 'Could not update', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminLayout title={`${PROGRAMS[project].name} check-in`}>
      <div className="max-w-3xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-gray-600">{round ? `${round.name}: accepted teams. Tick each person as they arrive.` : 'Accepted teams of the current round.'}</p>
          <button onClick={load} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
        ) : loadError ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Could not load the list: {loadError}</div>
        ) : rows.length === 0 ? (
          <div className="rounded-lg border bg-white p-6 text-sm text-gray-600">No accepted teams yet.</div>
        ) : (
          <>
            <StatTiles items={[
              { label: 'Checked in', value: checked },
              { label: 'Expected', value: rows.length },
              { label: 'Still to come', value: rows.length - checked },
            ]} />

            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input aria-label="Search people or teams" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or team" className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4" />
            </div>

            <ul className="space-y-3">
              {teams.map(([id, t]) => (
                <li key={id} className="overflow-hidden rounded-lg border bg-white shadow-sm">
                  <p className="flex items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2 text-sm">
                    <span className="truncate font-semibold text-gray-900">{t.name}</span>
                    <span className="shrink-0 text-xs text-gray-500">{t.people.filter(p => p.checked_in_at).length}/{t.people.length} here</span>
                  </p>
                  <ul className="divide-y divide-gray-100">
                    {t.people.map(p => (
                      <li key={p.member_id}>
                        <label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2">
                          <input type="checkbox" className="h-5 w-5" checked={!!p.checked_in_at} disabled={busy === p.member_id} onChange={() => toggle(p)} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-gray-900">{p.full_name}{p.is_captain && <span className="ml-2 text-xs text-gray-500">Captain</span>}</span>
                            {p.checked_in_at && <span className="block text-xs text-gray-500">Arrived {new Date(p.checked_in_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
                          </span>
                          {busy === p.member_id && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
                        </label>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            {teams.length === 0 && <p className="text-center text-sm text-gray-500">Nothing matches.</p>}
          </>
        )}
      </div>
    </AdminLayout>
  );
}
