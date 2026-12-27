import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2, Printer } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { contentReady } from '@/content/store';
import { certificateDesign } from '@/hooks/useCertificateDesign';
import {
  downloadCertificate, openPrintWindow, printCertificates, renderCertificate, type CertificateRow,
} from '@/lib/certificate';
import LoadFailed from '@/components/LoadFailed';

type State = 'none' | 'loading' | 'ready' | 'missing' | 'error';

/**
 * One certificate, opened by its number (the QR on every certificate):
 * drawn from the database record, with Download and Print. Only attended
 * records have one (verify_certificate, migration 059). Used by the MUN
 * site (/verify/CODE) and the Turon Debate site (debat.…/verify/CODE).
 */
export default function CertificateView({ code, primaryClass, secondaryClass, headingClass, listHref, contactEmail }: {
  code: string;
  primaryClass: string;
  secondaryClass: string;
  headingClass: string;
  /** Where signed-in participants find all their certificates. */
  listHref: string;
  contactEmail: string;
}) {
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

  if (state === 'loading') {
    return (
      <div className="flex justify-center py-24 text-neutral-500" role="status">
        <Loader2 className="h-6 w-6 animate-spin" /><span className="sr-only">Loading the certificate</span>
      </div>
    );
  }

  if (state === 'error') {
    return <LoadFailed what="the certificate" className="mx-auto my-24 max-w-xl" />;
  }

  if (state === 'ready' && row) {
    return (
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
            <button onClick={download} disabled={busy} className={`${primaryClass} px-5 py-2.5`}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download
            </button>
            <button onClick={print} className={`${secondaryClass} px-5 py-2.5`}>
              <Printer className="h-4 w-4" /> Print or save as PDF
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm">
      <h1 className={`mb-2 text-2xl ${headingClass}`}>
        {state === 'missing' ? 'Certificate not found' : 'Certificates'}
      </h1>
      <p className="text-neutral-600">
        {state === 'missing'
          ? `There is no certificate with this number. If it was handed to you at one of our events, contact us at ${contactEmail}.`
          : 'Scan the QR code on a certificate to open it here.'}
      </p>
      <p className="mt-4 text-neutral-600">
        Took part yourself? Your certificates are in{' '}
        <Link to={listHref} className="font-medium underline underline-offset-2">your account</Link>.
      </p>
    </div>
  );
}
