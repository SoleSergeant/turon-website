import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Download, Loader2, Printer } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { supabase } from '@/integrations/supabase/client';
import { contentReady } from '@/content/store';
import { certificateDesign } from '@/hooks/useCertificateDesign';
import {
  downloadCertificate, openPrintWindow, printCertificates, renderCertificate, type CertificateRow,
} from '@/lib/certificate';

type State = 'none' | 'loading' | 'ready' | 'missing' | 'error';

/**
 * /verify/CODE is the address in the QR on every certificate: it shows that
 * certificate, drawn from the database record, with a download button.
 * Only attended records have one (verify_certificate, migration 059).
 */
export default function Verify() {
  const { code = '' } = useParams();
  const [state, setState] = useState<State>(code ? 'loading' : 'none');
  const [row, setRow] = useState<CertificateRow | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) { setState('none'); return; }
    let live = true;
    setState('loading');
    setImage('');
    (async () => {
      const [{ data, error }] = await Promise.all([
        supabase.rpc('verify_certificate', { p_code: code }),
        contentReady(), // the certificate design (background, signature) is site content
      ]);
      if (!live) return;
      if (error) return setState('error');
      const rec = data?.[0];
      if (!rec) return setState('missing');
      const r: CertificateRow = { ...rec, certificate_code: code.trim().toUpperCase() };
      try {
        const c = await renderCertificate(r, certificateDesign());
        if (!live) return;
        setRow(r);
        setCanvas(c);
        setImage(c.toDataURL('image/jpeg', 0.9));
        setState('ready');
      } catch {
        if (live) setState('error');
      }
    })();
    return () => { live = false; };
  }, [code]);

  const download = async () => {
    if (!row || !canvas) return;
    setBusy(true);
    try { await downloadCertificate(row, certificateDesign(), canvas); } finally { setBusy(false); }
  };

  const print = () => {
    if (!row) return;
    const win = openPrintWindow();
    if (win) printCertificates(win, [row], certificateDesign());
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      {/* Certificates carry names: keep them out of search results. */}
      <Helmet><meta name="robots" content="noindex" /></Helmet>
      <Navbar />
      <main className="flex-grow bg-neutral-100 px-4 pb-16 pt-28">
        <div className="mx-auto max-w-5xl">
          {state === 'loading' && (
            <div className="flex justify-center py-24 text-neutral-500" role="status">
              <Loader2 className="h-6 w-6 animate-spin" /><span className="sr-only">Loading the certificate</span>
            </div>
          )}

          {state === 'ready' && row && (
            <>
              <h1 className="sr-only">Certificate of {row.full_name}</h1>
              <img
                src={image}
                alt={`Certificate: ${row.full_name}, ${row.event}`}
                className="w-full rounded-lg bg-white shadow-lg ring-1 ring-black/5"
              />
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-neutral-600">
                  No. <span className="font-mono text-neutral-900">{row.certificate_code}</span>, issued from our records.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={download}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-diplomatic-900 px-5 py-2.5 font-medium text-white hover:bg-diplomatic-800 disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download
                  </button>
                  <button
                    onClick={print}
                    className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-5 py-2.5 font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    <Printer className="h-4 w-4" /> Print or save as PDF
                  </button>
                </div>
              </div>
            </>
          )}

          {(state === 'missing' || state === 'none') && (
            <div className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm">
              <h1 className="mb-2 font-display text-2xl font-bold text-diplomatic-900">
                {state === 'missing' ? 'Certificate not found' : 'Certificates'}
              </h1>
              <p className="text-neutral-600">
                {state === 'missing'
                  ? 'There is no certificate with this number. If it was handed to you at one of our events, contact us at contact@turon.one.'
                  : 'Scan the QR code on a certificate to open it here.'}
              </p>
              <p className="mt-4 text-neutral-600">
                Took part yourself? Your certificates are in{' '}
                <Link to="/dashboard/history" className="font-medium text-diplomatic-900 underline underline-offset-2">My history</Link>.
              </p>
            </div>
          )}

          {state === 'error' && (
            <p className="py-24 text-center text-red-600">Could not load the certificate right now. Please try again in a minute.</p>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
