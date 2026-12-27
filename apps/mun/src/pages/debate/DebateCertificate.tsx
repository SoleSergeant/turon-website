import React from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import CertificateView from '@/components/certificates/CertificateView';
import { useContent } from '@/content/store';
import DebateLayout, { headingCls, primaryButton, secondaryButton } from './DebateLayout';
import { useDebatePath } from './paths';

/** debat.…/verify/CODE: the QR on every Turon Debate certificate opens it here. */
export default function DebateCertificate() {
  const { code = '' } = useParams();
  const general = useContent('general');
  const path = useDebatePath();
  return (
    <DebateLayout title="Certificate">
      {/* Certificates carry names: keep them out of search results. */}
      <Helmet><meta name="robots" content="noindex" /></Helmet>
      <div className="min-h-[100dvh]">
        <div className="container mx-auto max-w-5xl px-4 py-10 sm:py-14">
          <CertificateView
            code={code}
            primaryClass={primaryButton}
            secondaryClass={secondaryButton}
            headingClass={`${headingCls} text-debate-blue`}
            listHref={path('/certificates')}
            contactEmail={general.contact_email || 'contact@turon.one'}
          />
        </div>
      </div>
    </DebateLayout>
  );
}
