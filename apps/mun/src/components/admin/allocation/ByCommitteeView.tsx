import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { useToast } from '@/hooks/use-toast';
import { assignSeat, unassignSeat, changeSeatCountry, checkSeat } from '@/lib/allocation';
import { useFlagOverrides } from '@/hooks/useFlagOverrides';
import { COMMON_COUNTRIES } from '@/data/countries';
import {
  Users, MapPin, Search, Trash2, RefreshCw, Check, Flag,
} from 'lucide-react';
import LoadFailed from '@/components/LoadFailed';

interface Committee {
  id: string;
  name: string;
  abbreviation: string | null;
  total_spots: number | null;
  countries: string[] | null;
}

interface Delegate {
  id: string;
  full_name: string;
  email: string;
  institution?: string;
  status?: string;
  payment_status?: string;
}

interface Assignment {
  id: string;
  application_id: string;
  committee_id: string;
  country: string | null;
}

const ByCommitteeView = () => {
  const { toast } = useToast();
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [delegates, setDelegates] = useState<Delegate[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  // editable draft country label for open numbered slots, keyed `${committeeId}:${index}`
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [countryOptions, setCountryOptions] = useState<string[]>(COMMON_COUNTRIES);
  const { flagFor } = useFlagOverrides();

  useEffect(() => { fetchAll(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const season = await getCurrentSeason();
      const [{ data: comms, error: commErr }, { data: dels, error: delErr }, { data: asgs, error: asgErr }] = await Promise.all([
        supabase.from('committees').select('*').order('name'),
        inSeason(supabase.from('applications').select('id, full_name, email, institution, status, payment_status'), season).eq('status', 'approved'),
        supabase.from('country_assignments').select('id, application_id, committee_id, country'),
      ]);
      if (commErr || delErr || asgErr) { setFailed(true); return; }
      setFailed(false);
      setCommittees((comms as any) || []);
      setDelegates((dels as any) || []);
      setAssignments((asgs as any) || []);

      // Build the country suggestion list: shared matrix list + any custom-added ones
      const { data: matrixCountries } = await supabase.from('matrix_countries').select('country_name');
      const custom = (matrixCountries || []).map((m: any) => m.country_name).filter(Boolean);
      setCountryOptions(Array.from(new Set([...COMMON_COUNTRIES, ...custom])).sort());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  // Delegates eligible for allocation: paid AND not yet assigned to ANY committee
  const availableDelegates = useMemo(() => {
    const assignedIds = new Set(assignments.map(a => a.application_id));
    return delegates.filter(d => !assignedIds.has(d.id) && d.payment_status === 'paid');
  }, [delegates, assignments]);

  const delegateName = (id: string) => delegates.find(d => d.id === id)?.full_name || 'Unknown';

  const assignDelegate = async (committeeId: string, country: string, delegateId: string) => {
    const label = (country || '').trim();
    const problem = checkSeat({
      delegate: delegates.find(d => d.id === delegateId),
      committee: committees.find(c => c.id === committeeId),
      country: label,
      assignments,
      committeeNames: Object.fromEntries(committees.map(c => [c.id, c.name])),
    });
    if (problem) {
      toast({ title: 'Cannot assign', description: problem, variant: 'destructive' });
      return;
    }
    try {
      const row = await assignSeat(delegateId, committeeId, label);
      setAssignments(prev => [...prev, row as Assignment]);
      toast({ title: 'Assigned', description: `${delegateName(delegateId)} → ${label}` });
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message || 'Failed to assign', variant: 'destructive' });
    }
  };

  const unassign = async (assignment: Assignment) => {
    try {
      await unassignSeat(assignment);
      setAssignments(prev => prev.filter(a => a.id !== assignment.id));
      toast({ title: 'Unassigned' });
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message, variant: 'destructive' });
    }
  };

  const updateAssignmentCountry = async (committee: Committee, assignment: Assignment, newCountry: string) => {
    const label = newCountry.trim();
    if (!label || label === assignment.country) return;
    // No duplicate country within the same committee
    const dup = assignments.some(a =>
      a.id !== assignment.id &&
      a.committee_id === committee.id &&
      (a.country || '').toLowerCase() === label.toLowerCase()
    );
    if (dup) {
      toast({ title: 'Country already used', description: `${label} is already assigned in this committee.`, variant: 'destructive' });
      return;
    }
    try {
      await changeSeatCountry(assignment.id, label);
      setAssignments(prev => prev.map(a => a.id === assignment.id ? { ...a, country: label } : a));
      toast({ title: 'Country updated', description: label });
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message, variant: 'destructive' });
    }
  };

  const filteredCommittees = committees.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    (c.abbreviation || '').toLowerCase().includes(search.toLowerCase())
  );

  const totalSeats = committees.reduce((acc, c) => {
    const rosterCount = (c.countries || []).filter(Boolean).length;
    return acc + (rosterCount > 0 ? rosterCount : (c.total_spots ?? 20));
  }, 0);
  const totalFilled = assignments.length;

  return (
    <>
      {/* Shared country suggestions for all slot inputs */}
      <datalist id="country-options">
        {countryOptions.map((c) => <option key={c} value={c} />)}
      </datalist>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <p className="text-gray-600 text-sm">Assign delegates to each committee's seats. Set spots &amp; countries in Committees.</p>
          <button
            onClick={fetchAll}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>

        {failed ? <LoadFailed what="the seats" onRetry={fetchAll} /> : (
        <>
        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-lg shadow-sm p-4 border">
            <p className="text-sm text-gray-500">Total Seats</p>
            <p className="text-2xl font-semibold text-gray-900">{totalSeats}</p>
          </div>
          <div className="bg-white rounded-lg shadow-sm p-4 border">
            <p className="text-sm text-gray-500">Filled</p>
            <p className="text-2xl font-semibold text-green-700">{totalFilled}</p>
          </div>
          <div className="bg-white rounded-lg shadow-sm p-4 border">
            <p className="text-sm text-gray-500">Paid &amp; Unassigned</p>
            <p className="text-2xl font-semibold text-amber-700">{availableDelegates.length}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">Only paid delegates can be allocated</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search committees"
            placeholder="Search committees..."
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
          />
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-500">
            <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2" /> Loading…
          </div>
        ) : filteredCommittees.length === 0 ? (
          <div className="text-center py-16 text-gray-500 bg-white rounded-lg border">No committees found.</div>
        ) : (
          <div className="space-y-6">
            {filteredCommittees.map((committee) => {
              const committeeAssignments = assignments.filter(a => a.committee_id === committee.id);
              // Dedupe roster case-insensitively, preserving order.
              const seen = new Set<string>();
              const roster: string[] = (committee.countries || []).filter(c => {
                const k = (c || '').trim().toLowerCase();
                if (!k || seen.has(k)) return false;
                seen.add(k);
                return true;
              });
              const rosterMode = roster.length > 0;

              // Assignments that match a roster country (used in roster mode).
              const rosterKey = (s: string) => s.trim().toLowerCase();
              const rosterKeys = new Set(roster.map(rosterKey));
              const offRosterAssignments = rosterMode
                ? committeeAssignments.filter(a => !rosterKeys.has(rosterKey(a.country || '')))
                : [];

              const filled = committeeAssignments.length;
              const totalSpots = rosterMode
                ? roster.length
                : Math.max(committee.total_spots ?? 20, committeeAssignments.length);
              const openCount = rosterMode
                ? 0  // open seats are derived per-roster-country below
                : Math.max(0, totalSpots - filled);

              return (
                <div key={committee.id} className="bg-white rounded-lg shadow-sm border overflow-hidden">
                  {/* Committee header */}
                  <div className="flex items-center justify-between px-5 py-3 bg-panel-50 border-b">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-panel-600" />
                      <span className="font-semibold text-gray-900">{committee.name}</span>
                      {!rosterMode && (
                        <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                          No roster configured
                        </span>
                      )}
                    </div>
                    <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                      filled >= totalSpots ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {filled} / {totalSpots} filled
                    </span>
                  </div>

                  {/* Slots */}
                  <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* ─── Roster mode: one fixed seat per roster country ─── */}
                    {rosterMode && roster.map((country) => {
                      const assignment = committeeAssignments.find(
                        a => rosterKey(a.country || '') === rosterKey(country)
                      );
                      const flagUrl = flagFor(country);
                      if (assignment) {
                        return (
                          <div key={country} className="flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">
                            {flagUrl
                              ? <img src={flagUrl} alt="" className="h-4 w-auto shrink-0 rounded-sm" />
                              : <Flag className="h-4 w-4 text-purple-500 shrink-0" />}
                            <span className="w-32 text-sm font-semibold text-purple-900 truncate" title={country}>{country}</span>
                            <span className="text-sm text-gray-700 truncate flex-1">{delegateName(assignment.application_id)}</span>
                            <button onClick={() => unassign(assignment)} className="text-red-500 hover:text-red-700 shrink-0" title="Unassign">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div key={country} className="flex items-center gap-2 px-3 py-2 bg-gray-50 border border-dashed border-gray-300 rounded-lg">
                          {flagUrl
                            ? <img src={flagUrl} alt="" className="h-4 w-auto shrink-0 rounded-sm opacity-60" />
                            : <MapPin className="h-4 w-4 text-gray-400 shrink-0" />}
                          <span className="w-32 text-sm font-medium text-gray-700 truncate" title={country}>{country}</span>
                          <select
                            aria-label={`Assign a delegate to ${country}`}
                            value=""
                            onChange={(e) => {
                              if (e.target.value) assignDelegate(committee.id, country, e.target.value);
                            }}
                            className="flex-1 text-sm border border-gray-300 rounded px-2 py-1 bg-white"
                          >
                            <option value="">Assign delegate…</option>
                            {availableDelegates.map(d => (
                              <option key={d.id} value={d.id}>{d.full_name}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })}

                    {/* ─── Unrestricted mode: keep the original pick-country UX ─── */}
                    {!rosterMode && committeeAssignments.map((a) => {
                      const usedCountries = new Set(committeeAssignments.map(x => (x.country || '').toLowerCase()));
                      const editOptions = countryOptions.filter(
                        c => c.toLowerCase() === (a.country || '').toLowerCase() ||
                             !usedCountries.has(c.toLowerCase())
                      );
                      const known = countryOptions.some(c => c.toLowerCase() === (a.country || '').toLowerCase());
                      return (
                        <div key={a.id} className="flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">
                          <Flag className="h-4 w-4 text-purple-500 shrink-0" />
                          <select
                            aria-label="Country"
                            value={known ? (a.country || '') : ''}
                            onChange={(e) => updateAssignmentCountry(committee, a, e.target.value)}
                            className="w-32 bg-white text-sm font-medium text-purple-900 border border-purple-200 rounded px-1.5 py-1 focus:ring-1 focus:ring-purple-400 focus:outline-none"
                            title="Country"
                          >
                            {!known && <option value="">{a.country || 'Pick country'}</option>}
                            {editOptions.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                          <span className="text-sm text-gray-700 truncate flex-1">{delegateName(a.application_id)}</span>
                          <button onClick={() => unassign(a)} className="text-red-500 hover:text-red-700 shrink-0" title="Unassign">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}

                    {!rosterMode && Array.from({ length: openCount }).map((_, i) => {
                      const key = `${committee.id}:${i}`;
                      const usedCountries = new Set(committeeAssignments.map(a => (a.country || '').toLowerCase()));
                      const otherDrafts = Object.entries(drafts)
                        .filter(([k, v]) => k.startsWith(`${committee.id}:`) && k !== key && v)
                        .map(([, v]) => v.toLowerCase());
                      const taken = new Set([...usedCountries, ...otherDrafts]);
                      const options = countryOptions.filter(c => !taken.has(c.toLowerCase()));
                      const draftVal = drafts[key] ?? '';
                      return (
                        <div key={key} className="flex items-center gap-2 px-3 py-2 bg-gray-50 border border-dashed border-gray-300 rounded-lg">
                          <MapPin className="h-4 w-4 text-gray-400 shrink-0" />
                          <select
                            aria-label="Country"
                            value={draftVal}
                            onChange={(e) => setDrafts(prev => ({ ...prev, [key]: e.target.value }))}
                            className="w-32 text-sm border border-gray-300 rounded px-1.5 py-1 bg-white focus:ring-1 focus:ring-panel-400 focus:outline-none"
                          >
                            <option value="">Pick country…</option>
                            {options.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                          <select
                            aria-label="Delegate"
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                if (!draftVal) {
                                  toast({ title: 'Pick a country first', variant: 'destructive' });
                                  return;
                                }
                                assignDelegate(committee.id, draftVal, e.target.value);
                                setDrafts(prev => { const n = { ...prev }; delete n[key]; return n; });
                              }
                            }}
                            className="flex-1 text-sm border border-gray-300 rounded px-2 py-1 bg-white"
                          >
                            <option value="">Assign delegate…</option>
                            {availableDelegates.map(d => (
                              <option key={d.id} value={d.id}>{d.full_name}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })}

                    {!rosterMode && openCount === 0 && committeeAssignments.length > 0 && (
                      <div className="md:col-span-2 flex items-center justify-center gap-2 py-2 text-sm text-green-700">
                        <Check className="h-4 w-4" /> All seats filled
                      </div>
                    )}
                  </div>

                  {/* Off-roster assignments (legacy / pre-roster data). Surfaced so admins can clean them up. */}
                  {rosterMode && offRosterAssignments.length > 0 && (
                    <div className="px-5 py-3 border-t bg-amber-50/40">
                      <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wide mb-2">
                        Off-roster ({offRosterAssignments.length})
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {offRosterAssignments.map(a => (
                          <div key={a.id} className="flex items-center gap-2 px-3 py-2 bg-white border border-amber-200 rounded-lg">
                            <Flag className="h-4 w-4 text-amber-500 shrink-0" />
                            <span className="w-32 text-sm font-medium text-amber-900 truncate" title={a.country || ''}>{a.country || '(no country)'}</span>
                            <span className="text-sm text-gray-700 truncate flex-1">{delegateName(a.application_id)}</span>
                            <button onClick={() => unassign(a)} className="text-red-500 hover:text-red-700 shrink-0" title="Unassign">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-amber-700 mt-2">
                        These delegates were assigned to countries not in this committee's roster. Unassign and re-allocate to a roster seat, or add the country to the committee's roster in Committees.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </>
        )}
      </div>
    </>
  );
};

export default ByCommitteeView;
