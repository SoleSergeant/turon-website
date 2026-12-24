import { plainError } from '@/lib/plainError';
import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Award, Download, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useCertificateDesign } from '@/hooks/useCertificateDesign';
import { downloadCertificate } from '@/lib/certificate';
import { ROLE_LABEL, type Participation } from '@/lib/participations';
import DebateLayout, { focusRing, headingCls, secondaryButton } from './DebateLayout';
import { useDebatePath } from './paths';

/**
 * The signed-in account's Turon Debate certificates (debaters and judges).
 * Rows are saved when an event's results go to history, so they stay after
 * "Start a new edition" clears the registrations.
 */
export default function DebateCertificates() {
  const { user, loading: authLoading } = useAuth();
  const path = useDebatePath();
  const design = useCertificateDesign();
  const { toast } = useToast();
  const [rows, setRows] = useState<Participation[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('participations').select('*')
      .eq('user_id', user.id).in('role', ['debater', 'judge'])
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(plainError(error.message));
        setRows(data ?? []);
      });
  }, [user?.id]);

  if (!authLoading && !user) {
    return <Navigate to={`${path('/login')}?redirect=${encodeURIComponent(path('/certificates'))}`} replace />;
  }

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
    <DebateLayout title="My certificates">
      <div className="container mx-auto max-w-2xl px-4 py-10 sm:py-16">
        <h1 className={`${headingCls} text-3xl text-debate-blue`}>My certificates</h1>
        <p className="mt-2 text-slate-600">Every Turon Debate you took part in. Each certificate has a QR code that opens it on this site.</p>

        {rows === null ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-debate-blue" /></div>
        ) : error ? (
          <p className="mt-8 text-red-700">Could not load your certificates: {error}</p>
        ) : rows.length === 0 ? (
          <p className="mt-8 rounded-xl border-l-4 border-debate-maroon bg-slate-50 px-5 py-4 text-slate-700">
            Nothing here yet. Certificates appear after the event, once the results are published.
          </p>
        ) : (
          <ul className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
            {rows.map(r => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-semibold text-slate-900">{r.event}</p>
                  <p className="text-sm text-slate-600">
                    {ROLE_LABEL[r.role] ?? r.role}{r.committee ? `, ${r.committee}` : ''}
                    {r.award && <span className="ml-2 inline-flex items-center gap-1 font-semibold text-debate-maroon"><Award className="h-3.5 w-3.5" />{r.award}</span>}
                  </p>
                </div>
                {r.attended ? (
                  <button onClick={() => download(r)} disabled={busyId === r.id} className={`${secondaryButton} px-4 py-2 text-sm`}>
                    {busyId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Certificate
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Available once your attendance is confirmed</span>
                )}
              </li>
            ))}
          </ul>
        )}

        <p className="mt-8 text-center text-sm">
          <Link to={path('/register')} className={`rounded text-debate-blue underline underline-offset-2 ${focusRing}`}>My registration</Link>
        </p>
      </div>
    </DebateLayout>
  );
}
