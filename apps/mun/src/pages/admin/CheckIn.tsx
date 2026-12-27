import DialogPanel from '@/components/DialogPanel';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { usePhone } from '@/hooks/usePhone';
import AdminLayout from '@/components/admin/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { downloadCsv, datedFilename } from '@/lib/csv';
import { useToast } from '@/hooks/use-toast';
import {
  Search, CheckCircle2, AlertTriangle, Undo2,
  Users, Download, Loader2, X, Shield, QrCode,
} from 'lucide-react';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import QrScanDialog from '@/components/admin/QrScanDialog';
import { parseCheckInCode } from '@/lib/checkInCode';
import LoadFailed from '@/components/LoadFailed';
import { tashkentDateTime } from '@/lib/tashkentTime';

type PersonKind = 'delegate' | 'chair';

interface Person {
  kind: PersonKind;
  id: string;                       // application.id OR admin_users.id
  full_name: string;
  committee_id: string | null;
  // delegate-only
  country?: string | null;
  payment_status?: string | null;
  // chair-only
  role?: string;                    // 'chair' | 'co_chair'
  // common
  checked_in_at: string | null;
}

interface Committee { id: string; name: string }

const CheckIn = () => {
  const { toast } = useToast();
  const [people, setPeople] = useState<Person[]>([]);
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [search, setSearch] = useState('');
  const [hideArrived, setHideArrived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Person | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [scanning, setScanning] = useState(false);
  // Opened by a scan: go back to the camera for the next person in the queue.
  const [fromScan, setFromScan] = useState(false);
  const phone = usePhone();
  // The app's Check-in button opens the camera straight away (?scan=1), also when tapped again here.
  const { key, search: query } = useLocation();
  useEffect(() => {
    if (new URLSearchParams(query).get('scan') === '1') setScanning(true);
  }, [key, query]);
  const done = () => { setSelected(null); if (fromScan) setScanning(true); };

  // quiet = background refresh: no spinner, no error toast.
  const fetchAll = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      // The door list comes from mun_checkin_list() (migration 086): names, committee,
      // seat and payment only. The desk can't read whole applications.
      const [list, comms] = await Promise.all([
        supabase.rpc('mun_checkin_list'),
        supabase.from('committees').select('id, name'),
      ]);
      if (list.error) throw list.error;
      setPeople((list.data as Person[]) ?? []);
      setCommittees(comms.data ?? []);
      setFailed(false);
    } catch {
      if (!quiet) setFailed(true);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Several desks check people in at once: refresh quietly every 20 s
  // while the tab is visible, so everyone sees the same list.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') fetchAll(true);
    }, 20_000);
    return () => clearInterval(id);
  }, [fetchAll]);

  const committeeName = (id: string | null | undefined) =>
    committees.find(c => c.id === id)?.name || 'Unassigned';
  const displayLocation = (p: Person) => {
    if (p.kind === 'delegate') {
      return p.country || '—';
    }
    return p.role === 'co_chair' ? 'Co-Chair' : 'Chair';
  };
  const roleLabel = (p: Person) =>
    p.kind === 'chair'
      ? (p.role === 'co_chair' ? 'Co-Chair' : 'Chair')
      : 'Delegate';

  const arrivedCount = people.filter(p => !!p.checked_in_at).length;
  const totalCount = people.length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter(p => {
      if (hideArrived && p.checked_in_at) return false;
      if (!q) return true;
      const loc = (p.kind === 'delegate' ? p.country || '' : roleLabel(p)).toLowerCase();
      const comm = committeeName(p.committee_id).toLowerCase();
      return (p.full_name || '').toLowerCase().includes(q)
        || loc.includes(q)
        || comm.includes(q);
    });
  }, [people, search, hideArrived, committees]);

  // Goes through set_check_in() (migration 036) so the registration desk
  // doesn't need UPDATE rights on whole tables.
  const setCheckIn = async (p: Person, checked: boolean) => {
    const { error } = await supabase.rpc('set_check_in', { p_kind: p.kind === 'delegate' ? 'delegate' : 'chair', p_id: p.id, p_checked: checked });
    if (error) throw error;
  };

  const onScan = (text: string) => {
    setScanning(false);
    const code = parseCheckInCode(text);
    if (!code) {
      toast({ title: 'Not a TuronMUN code', description: 'Ask them to open their dashboard, or search by name.', variant: 'destructive' });
      return;
    }
    const person = people.find(p => p.kind === code.kind && p.id === code.id);
    if (!person) {
      toast({
        title: 'Not on the check-in list',
        description: 'Only accepted delegates with a seat (and chairs with a committee) can check in. Search by name to double-check.',
        variant: 'destructive',
      });
      return;
    }
    setSearch('');
    setFromScan(true);
    setSelected(person);
  };

  const confirmCheckIn = async () => {
    if (!selected) return;
    setConfirming(true);
    try {
      const nowIso = new Date().toISOString();
      await setCheckIn(selected, true);
      setPeople(prev => prev.map(p => p.id === selected.id ? { ...p, checked_in_at: nowIso } : p));
      toast({ title: 'Checked in', description: `${selected.full_name} — hand them their badge.` });
      done();
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message, variant: 'destructive' });
    } finally {
      setConfirming(false);
    }
  };

  const undoCheckIn = async (p: Person) => {
    if (!(await confirmAction(`Undo check-in for ${p.full_name}?`, { title: 'Undo check-in', confirmLabel: 'Undo check-in', danger: true }))) return;
    try {
      await setCheckIn(p, false);
      setPeople(prev => prev.map(x => x.id === p.id ? { ...x, checked_in_at: null } : x));
      toast({ title: 'Check-in reverted', description: p.full_name });
      setSelected(null);
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message, variant: 'destructive' });
    }
  };

  const exportCSV = () => {
    const rows = [['Type', 'Name', 'Committee', 'Country / Role', 'Status', 'Checked in at']];
    people.forEach(p => {
      rows.push([
        roleLabel(p),
        p.full_name,
        committeeName(p.committee_id),
        displayLocation(p) || '',
        p.checked_in_at ? 'Arrived' : 'No-show',
        p.checked_in_at ? tashkentDateTime(p.checked_in_at) : '',
      ]);
    });
    downloadCsv(datedFilename('turonmun_checkin'), rows);
  };

  // Per-committee breakdown (everyone — delegates + chairs)
  const breakdown = useMemo(() => {
    const byCommittee: Record<string, { arrived: number; total: number }> = {};
    people.forEach(p => {
      const k = p.committee_id || 'unassigned';
      byCommittee[k] = byCommittee[k] || { arrived: 0, total: 0 };
      byCommittee[k].total++;
      if (p.checked_in_at) byCommittee[k].arrived++;
    });
    return byCommittee;
  }, [people]);

  return (
    <AdminLayout title="Check-in">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-gray-600 text-sm">Scan their QR code or search by name, then confirm to hand out their badge.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScanning(true)}
              className="flex items-center justify-center gap-2 px-3 py-2 max-md:min-h-[48px] max-md:flex-1 bg-panel-600 text-white rounded-lg text-sm font-medium hover:bg-panel-700"
            ><QrCode className="h-4 w-4" /> Scan QR</button>
            <button
              onClick={() => fetchAll()}
              className="px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
            >Refresh</button>
            <button
              onClick={exportCSV}
              className="flex items-center gap-2 px-3 py-2 border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 rounded-lg text-sm"
            ><Download className="h-4 w-4" /> Export CSV</button>
          </div>
        </div>

        {/* Progress: one compact line so search stays near the top on a phone */}
        <div hidden={failed} className="rounded-lg border bg-white px-4 py-3">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span><span className="text-xl font-semibold tabular-nums text-gray-900">{arrivedCount}</span> <span className="text-gray-500">of {totalCount} arrived</span></span>
            <span className="text-gray-500">{totalCount - arrivedCount} to come</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`${arrivedCount} of ${totalCount} arrived`}>
            <div className="h-full bg-green-500 transition-all" style={{ width: totalCount ? `${(arrivedCount / totalCount) * 100}%` : '0%' }} />
          </div>
        </div>

        {/* Per-committee mini breakdown */}
        {committees.length > 0 && (
          <div className="bg-white border rounded-lg p-3 flex flex-wrap gap-2 text-xs">
            {committees.map(c => {
              const b = breakdown[c.id] || { arrived: 0, total: 0 };
              const done = b.total > 0 && b.arrived >= b.total;
              return (
                <span
                  key={c.id}
                  className={`px-2 py-1 rounded-full font-medium ${done ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}
                >
                  {c.name.replace(/\s\([^)]+\)$/, '')}: <strong>{b.arrived}/{b.total}</strong>
                </span>
              );
            })}
          </div>
        )}

        {/* Tools row */}
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
 aria-label="Search people to check in"
              autoFocus={!phone}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, country, committee, or 'chair'…"
              className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={hideArrived} onChange={(e) => setHideArrived(e.target.checked)} />
            Hide arrived
          </label>
        </div>

        {/* People grid */}
        {loading ? (
          <div className="text-center py-16 text-gray-500"><Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" /> Loading…</div>
        ) : failed ? (
          <LoadFailed what="the check-in list" onRetry={() => fetchAll()} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filtered.length === 0 && (
              <div className="md:col-span-3 bg-white border rounded-lg p-10 text-center text-gray-500">
                {search ? 'No matches.' : 'No one to show.'}
              </div>
            )}
            {filtered.map((p) => {
              const isIn = !!p.checked_in_at;
              return (
                <div
                  key={`${p.kind}-${p.id}`}
                  className={`border rounded-lg p-3 flex items-center gap-3 ${isIn ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200'}`}
                >
                  
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center ${p.kind === 'chair' ? 'bg-purple-100 text-purple-500' : 'bg-gray-100 text-gray-400'}`}>
                      {p.kind === 'chair' ? <Shield className="h-5 w-5" /> : <Users className="h-5 w-5" />}
                    </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-semibold text-gray-900 truncate">{p.full_name}</p>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        p.kind === 'chair' ? 'bg-purple-100 text-purple-700' : 'bg-sky-100 text-sky-700'
                      }`}>{roleLabel(p)}</span>
                    </div>
                    <p className="text-xs text-gray-500 truncate">{[committeeName(p.committee_id), displayLocation(p)].filter(Boolean).join(' · ')}</p>
                  </div>
                  {isIn ? (
                    <button
                      onClick={() => undoCheckIn(p)}
                      className="flex items-center gap-1 text-xs text-gray-500 hover:text-red-600"
                      title={`Arrived at ${new Date(p.checked_in_at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                    >
                      <CheckCircle2 className="h-4 w-4 text-green-600" />
                      {new Date(p.checked_in_at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </button>
                  ) : (
                    <button
                      onClick={() => { setFromScan(false); setSelected(p); }}
                      className="px-3 py-1.5 max-md:min-h-[44px] bg-panel-600 text-white rounded-lg text-sm font-semibold hover:bg-panel-700"
                    >Check in</button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Badge handoff modal */}
        {selected && (
          <div className="!mt-0 fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <DialogPanel label={`Check in ${selected.full_name}`} onClose={() => setSelected(null)} className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
              <div className={`px-6 py-4 text-white flex items-center justify-between ${
                selected.kind === 'chair'
                  ? 'bg-purple-700'
                  : 'bg-amber-700'
              }`}>
                <span className="text-sm font-bold uppercase tracking-wider">
                  Hand them their {selected.kind === 'chair' ? `${roleLabel(selected)} badge` : 'badge'}
                </span>
                <button onClick={() => setSelected(null)} aria-label="Close" className="text-white/80 hover:text-white"><X className="h-5 w-5" /></button>
              </div>

              <div className="p-8 text-center space-y-4">
                
                  <div className={`w-24 h-24 rounded-full mx-auto flex items-center justify-center ${
                    selected.kind === 'chair' ? 'bg-purple-100 text-purple-600' : 'bg-gray-100 text-gray-400'
                  }`}>
                    {selected.kind === 'chair' ? <Shield className="h-10 w-10" /> : <Users className="h-10 w-10" />}
                  </div>

                <div>
                  <p className="text-3xl font-bold text-gray-900 leading-tight">{selected.full_name}</p>
                  <p className="text-xl text-gray-700 mt-1">
                    {selected.kind === 'chair' ? (
                      <>
                        <span className="font-semibold">{committeeName(selected.committee_id)}</span>
                        <span className="text-gray-400 mx-2">·</span>
                        <span className="text-purple-700 font-bold">{roleLabel(selected)}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">{displayLocation(selected)}</span>
                        <span className="text-gray-400 mx-2">·</span>
                        <span>{committeeName(selected.committee_id)}</span>
                      </>
                    )}
                  </p>
                </div>

                {selected.kind === 'delegate' && selected.payment_status !== 'paid' && (
                  <div className="px-3 py-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg flex items-center justify-center gap-2">
                    <AlertTriangle className="h-4 w-4" /> Payment marked as <strong>{selected.payment_status || 'pending'}</strong>
                  </div>
                )}

                {selected.checked_in_at ? (
                  <div className="space-y-3">
                    <div className="px-3 py-2 bg-green-50 border border-green-200 text-green-700 rounded-lg text-sm">
                      ✓ Already arrived at {new Date(selected.checked_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <button
                      onClick={() => undoCheckIn(selected)}
                      className="flex items-center justify-center gap-2 w-full px-4 py-3 border border-red-200 text-red-700 rounded-lg hover:bg-red-50 text-sm font-semibold"
                    >
                      <Undo2 className="h-4 w-4" /> Undo check-in
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={confirmCheckIn}
                    disabled={confirming}
                    className="w-full px-4 py-4 bg-green-700 text-white rounded-xl font-bold text-lg hover:bg-green-800 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {confirming ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
                    Confirm & Check In
                  </button>
                )}

                <button
                  onClick={done}
                  className="w-full min-h-[44px] px-4 py-2 text-gray-500 hover:text-gray-800 text-sm"
                >{selected.checked_in_at ? (fromScan ? 'Scan the next person' : 'Close') : 'Wrong person: go back'}</button>
              </div>
            </DialogPanel>
          </div>
        )}
      </div>
      {/* Once the list is there, or everyone would be "not on the list". */}
      {scanning && !loading && <QrScanDialog onResult={onScan} onClose={() => setScanning(false)} />}
    </AdminLayout>
  );
};

export default CheckIn;
