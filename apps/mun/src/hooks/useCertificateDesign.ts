import { getSection, useContent } from '@/content/store';
import type { CertificateDesign } from '@/lib/certificate';
import { DEBATE_URL } from '@/lib/domains';

/** Site content → Certificates, plus the logo and site address it needs. */
export function certificateDesign(): CertificateDesign {
  const cert = getSection('certificates');
  const general = getSection('general');
  const seo = getSection('seo');
  return {
    ...cert, logo_url: general.logo_url,
    site_url: seo.site_url || window.location.origin,
    debate_logo_url: '/debate/podium-reversed.svg',
    debate_site_url: DEBATE_URL,
  };
}

export function useCertificateDesign(): CertificateDesign {
  // Subscribes to content updates; the values come from certificateDesign().
  useContent('certificates');
  return certificateDesign();
}
