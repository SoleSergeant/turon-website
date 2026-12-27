import React from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import CertificateView from '@/components/certificates/CertificateView';
import { useContent } from '@/content/store';

/** /verify/CODE on the MUN site: the QR on every TuronMUN certificate opens it here. */
export default function Verify() {
  const { code = '' } = useParams();
  const general = useContent('general');
  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      {/* Certificates carry names: keep them out of search results. */}
      <Helmet><meta name="robots" content="noindex" /></Helmet>
      <Navbar />
      <main className="min-h-[100dvh] flex-grow bg-neutral-100 px-4 pb-16 pt-28">
        <div className="mx-auto max-w-5xl">
          <CertificateView
            code={code}
            primaryClass="inline-flex items-center gap-2 rounded-xl bg-diplomatic-900 font-medium text-white hover:bg-diplomatic-800 disabled:opacity-60"
            secondaryClass="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white font-medium text-neutral-800 hover:bg-neutral-50"
            headingClass="font-display font-bold text-diplomatic-900"
            listHref="/dashboard/history"
            contactEmail={general.contact_email || 'contact@turon.one'}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
