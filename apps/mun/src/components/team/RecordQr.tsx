import React, { useEffect, useState } from 'react';
import { TEAM_URL } from '@/lib/domains';
import { verifyPath } from '@/lib/teamRecord';

/** The public address of a member's service record (also where the letter is checked). */
export const recordUrl = (code: string) => `${TEAM_URL}${verifyPath(code)}`;

/**
 * QR code that opens the member's public service record. Drawn locally as SVG
 * (no external service); the code is the record's verify code, not free text.
 */
export function RecordQr({ code, className = 'h-28 w-28' }: { code: string; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let cancelled = false;
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toString(recordUrl(code), { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0D1E4A', light: '#ffffff' } }))
      .then(markup => { if (!cancelled) setSvg(markup); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [code]);

  return (
    <div
      className={`shrink-0 bg-white [&_svg]:h-full [&_svg]:w-full ${className}`}
      role="img"
      aria-label="QR code that opens this service record on the Turon team site"
      // Generated locally from the record's code.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
