import React, { useEffect, useState } from 'react';
import { Award, Download, History, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useCertificateDesign } from '@/hooks/useCertificateDesign';
import { downloadCertificate } from '@/lib/certificate';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ROLE_LABEL, type Participation } from '@/lib/participations';

/** Every TuronMUN event this account took part in, newest first. */
export default function MyHistory() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Participation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('participations').select('*').eq('user_id', user.id)
      // Rows are saved when each event ends, so this is newest event first (debates have no season).
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(error.message);
        setRows(data ?? []);
      });
  }, [user?.id]);

  const awards = rows?.filter(r => r.award).length ?? 0;
  const design = useCertificateDesign();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const download = async (r: Participation) => {
    setBusyId(r.id);
    try {
      await downloadCertificate(r, design);
    } catch (e: any) {
      toast({ title: 'Could not create the certificate', description: e?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="desk-title">My history</h1>
        <p className="text-desk-muted">
          {rows && rows.length > 0
            ? `${rows.length} ${rows.length === 1 ? 'event' : 'events'} with TuronMUN${awards ? `, ${awards} ${awards === 1 ? 'award' : 'awards'}` : ''}`
            : 'Your TuronMUN conferences, roles and awards'}
        </p>
      </div>

      {rows === null ? (
        <div className="flex items-center gap-2 text-desk-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      ) : error ? (
        <div className="desk-panel p-6 text-desk-fail">Could not load your history: {error}</div>
      ) : rows.length === 0 ? (
        <div className="desk-panel p-8 text-center">
          <History className="mx-auto mb-3 h-8 w-8 text-desk-line-strong" />
          <p className="text-desk-ink2 font-medium">No past events yet</p>
          <p className="mt-1 text-sm text-desk-muted">
            Your record appears here after each conference ends. Took part in an earlier season with a different email? Contact the Secretariat to link it.
          </p>
        </div>
      ) : (
        <ol className="relative space-y-4 border-l border-desk-line pl-6">
          {rows.map(r => (
            <li key={r.id} className="relative">
              <span className={`absolute -left-[31px] top-5 h-3 w-3 rounded-full ring-4 ring-desk-paper ${r.award ? "bg-desk-gold" : "bg-desk-line-strong"}`} aria-hidden />
              <div className="desk-panel p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold text-desk-ink">{r.event}</h2>
                  <span className="rounded-full bg-desk-paper px-2.5 py-0.5 text-xs font-medium text-desk-ink2">{ROLE_LABEL[r.role] ?? r.role}</span>
                </div>
                {(r.committee || r.country) && (
                  <p className="mt-1 text-desk-ink2">
                    {r.committee}{r.committee && r.country && ', '}{r.country && <span className="text-desk-ink">{r.country}</span>}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {r.award && (
                    <p className="inline-flex items-center gap-1.5 rounded-lg bg-desk-gold-wash px-3 py-1.5 text-sm font-semibold text-desk-navy">
                      <Award className="h-4 w-4" /> {r.award}
                    </p>
                  )}
                  {r.attended ? (
                    <button
                      onClick={() => download(r)}
                      disabled={busyId === r.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-desk-line px-3 py-1.5 text-sm font-medium text-desk-ink2 hover:bg-desk-wash disabled:opacity-50"
                    >
                      {busyId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Certificate
                    </button>
                  ) : (
                    <span className="text-xs text-desk-muted">Certificate available once your attendance is confirmed</span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
