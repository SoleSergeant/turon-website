import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, Save, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import LoadFailed from '@/components/LoadFailed';

export const AWARD_DEFS = [
  { key: 'best_delegate', label: 'Best Delegate', color: 'text-desk-gold-ink' },
  { key: 'best_speaker', label: 'Best Speaker', color: 'text-desk-gold-ink' },
  { key: 'honorable_mention', label: 'Honorable Mention', color: 'text-desk-gold-ink' },
];

interface Ctx {
  committees: any[];
  assignedDelegates: any[];
  loading: boolean;
}

export default function ChairAwards() {
  const ctx = useOutletContext<Ctx>();
  const { committees = [], assignedDelegates = [], loading } = ctx || ({} as Ctx);
  const { toast } = useToast();

  const [locked, setLocked] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({}); // `${committeeId}:${awardKey}` -> application_id
  const [countryByApp, setCountryByApp] = useState<Record<string, string>>({});
  const [adminId, setAdminId] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        const ids = committees.map((c: any) => c.id);
        const appIds = assignedDelegates.map((d: any) => d.id);
        const [admin, settings, awards, seats] = await Promise.all([
          supabase.from('admin_users').select('id').eq('email', (user?.email || '').toLowerCase()).single(),
          supabase.from('award_settings').select('locked').eq('id', 1).single(),
          ids.length ? supabase.from('committee_awards').select('*').in('committee_id', ids) : null,
          appIds.length ? supabase.from('country_assignments').select('application_id, country, country_name').in('application_id', appIds) : null,
        ]);
        if (admin.error) throw admin.error;
        setAdminId((admin.data as any)?.id ?? null);

        if (settings.error) throw settings.error;
        setLocked(!!settings.data?.locked);

        if (awards) {
          // Empty boxes here would let Save wipe the picks already made.
          if (awards.error) throw awards.error;
          const p: Record<string, string> = {};
          (awards.data || []).forEach((a: any) => { p[`${a.committee_id}:${a.award_type}`] = a.application_id || ''; });
          setPicks(p);
        }

        if (seats) {
          const m: Record<string, string> = {};
          (seats.data || []).forEach((x: any) => { m[x.application_id] = x.country || x.country_name || ''; });
          setCountryByApp(m);
        }
      } catch {
        setFailed(true);
      } finally {
        setLoadingData(false);
      }
    };
    if (committees) load();
  }, [committees, assignedDelegates]);

  const delegatesFor = (committeeId: string) =>
    assignedDelegates.filter((d: any) => d.assigned_committee_id === committeeId);

  const labelFor = (d: any) => {
    const c = countryByApp[d.id] || d.assigned_country;
    return c ? `${d.full_name} — ${c}` : d.full_name;
  };

  const saveCommittee = async (committeeId: string) => {
    setSaving(committeeId);
    try {
      for (const def of AWARD_DEFS) {
        const key = `${committeeId}:${def.key}`;
        const appId = picks[key];
        if (appId) {
          const d = assignedDelegates.find((x: any) => x.id === appId);
          const { error } = await supabase.from('committee_awards').upsert({
            committee_id: committeeId,
            award_type: def.key,
            application_id: appId,
            winner_name: d?.full_name ?? null,
            winner_country: countryByApp[appId] || d?.assigned_country || null,
            nominated_by: adminId,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'committee_id,award_type' });
          if (error) throw error;
        } else {
          const { error } = await supabase.from('committee_awards')
            .delete().eq('committee_id', committeeId).eq('award_type', def.key);
          if (error) throw error;
        }
      }
      toast({ title: 'Awards saved' });
    } catch (e: any) {
      toast({ title: 'Error', description: e.message || 'Could not save awards', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  if (loading || loadingData) {
    return <div className="flex items-center justify-center min-h-64"><p className="text-desk-muted">Loading…</p></div>;
  }

  if (failed) return <LoadFailed what="the awards" />;

  return (
    <motion.div className="space-y-6">

      {locked && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-desk-gold-wash border border-desk-gold text-desk-gold-ink text-sm">
          <Lock className="w-4 h-4" /> The Secretariat has locked awards, so picks can no longer be changed.
        </div>
      )}

      {committees.length === 0 && (
        <div className="desk-panel p-12 text-center border border-desk-line">
          <p className="text-desk-muted">You aren't assigned to a committee yet.</p>
        </div>
      )}

      {committees.map((committee: any) => {
        const dels = delegatesFor(committee.id);
        return (
          <div key={committee.id} className="desk-panel p-6 border border-desk-line">
            <h2 className="text-lg font-semibold text-desk-ink mb-1">{committee.name}</h2>
            <p className="text-desk-ink2 text-xs mb-5">{dels.length} delegate{dels.length === 1 ? '' : 's'}</p>

            <div className="space-y-4">
              {AWARD_DEFS.map((def) => {
                const key = `${committee.id}:${def.key}`;
                const value = picks[key] || '';
                // exclude delegates picked for the OTHER awards in this committee
                const takenByOthers = AWARD_DEFS
                  .filter(d => d.key !== def.key)
                  .map(d => picks[`${committee.id}:${d.key}`])
                  .filter(Boolean);
                const options = dels.filter((d: any) => d.id === value || !takenByOthers.includes(d.id));
                return (
                  <div key={def.key} className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <label htmlFor={`award-${committee.id}-${def.key}`} className={`w-40 shrink-0 text-sm font-bold ${def.color}`}>{def.label}</label>
                    <select
                      id={`award-${committee.id}-${def.key}`}
                      disabled={locked}
                      value={value}
                      onChange={(e) => setPicks(prev => ({ ...prev, [key]: e.target.value }))}
                      className="flex-1 bg-white text-desk-ink border border-desk-line rounded-lg px-3 py-2 text-sm focus:ring-1 focus:ring-gold-400 disabled:opacity-50"
                    >
                      <option value="" className="bg-white">— None —</option>
                      {options.map((d: any) => (
                        <option key={d.id} value={d.id} className="bg-white">{labelFor(d)}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            {!locked && (
              <div className="mt-5 flex justify-end">
                <button
                  onClick={() => saveCommittee(committee.id)}
                  disabled={saving === committee.id}
                  className="flex items-center gap-2 px-5 py-2.5 bg-desk-gold hover:bg-[#FFB733] text-desk-deep rounded-lg font-semibold disabled:opacity-50 transition-colors"
                >
                  {saving === committee.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save Awards
                </button>
              </div>
            )}
          </div>
        );
      })}
    </motion.div>
  );
}
