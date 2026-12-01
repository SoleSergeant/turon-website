import { useEffect, useState } from 'react';
import { checkInCode, type CheckInKind } from '@/lib/checkInCode';
import { Placard } from '@/components/desk/Desk';

/** QR markup for the check-in desk (holds only the id). qrcode is loaded on demand. */
export function useCheckInQr(kind: CheckInKind, id: string | null) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    if (!id) { setSvg(null); return; }
    let cancelled = false;
    import('qrcode').then(({ default: QRCode }) =>
      QRCode.toString(checkInCode(kind, id), { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#001644', light: '#ffffff' } }),
    ).then(markup => { if (!cancelled) setSvg(markup); }).catch(() => {});
    return () => { cancelled = true; };
  }, [kind, id]);
  return svg;
}

/**
 * The conference badge, as delegates wear it on the day: season, country placard, name,
 * committee and the check-in code. Parts not decided yet say so in place.
 */
export default function DelegateBadge({ season, name, country, committee, role = 'Delegate', checkIn, checkedInAt, kind = 'delegate' }: {
  season: string;
  name: string;
  country?: string | null;
  committee?: string | null;
  role?: string;
  /** Id for the QR code; null hides it (not seated yet). */
  checkIn: string | null;
  checkedInAt?: string | null;
  kind?: CheckInKind;
}) {
  const qr = useCheckInQr(kind, checkIn && !checkedInAt ? checkIn : null);
  return (
    <figure className="mx-auto w-full max-w-[20rem]" aria-label="Your conference badge">
      {/* lanyard clip */}
      <div className="mx-auto h-5 w-10 rounded-t-md bg-desk-line-strong" aria-hidden />
      <div className="on-deep relative overflow-hidden rounded-xl bg-desk-deep px-6 pb-6 pt-5 text-white shadow-[0_18px_40px_-24px_rgba(0,22,68,0.7)]">
        <div className="mx-auto mb-5 h-2 w-14 rounded-full bg-white" aria-hidden />
        <p className="flex items-baseline justify-between text-sm text-white/75">
          <span className="font-desk font-semibold text-white">TuronMUN</span>
          <span>{season}</span>
        </p>
        <div className="mt-6 min-h-[3.25rem]">
          {country || role !== 'Delegate'
            ? <Placard className="text-[1.5rem]">{country || role}</Placard>
            : <span className="inline-block rounded-[3px] border border-dashed border-white/40 px-3 py-2.5 text-sm text-white/75">Country to be announced</span>}
        </div>
        <p className="mt-5 text-[1.375rem] font-semibold leading-tight">{name}</p>
        <p className="mt-1 text-white/80">{committee ? (country ? `${role}, ${committee}` : committee) : role}</p>

        <div className="mt-6 border-t border-white/15 pt-5">
          {checkedInAt ? (
            <p className="text-sm text-white/85">
              Checked in at {new Date(checkedInAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Enjoy the conference.
            </p>
          ) : qr ? (
            <div className="flex items-center gap-4">
              <div className="h-28 w-28 shrink-0 rounded-md bg-white p-2 [&_svg]:h-full [&_svg]:w-full" role="img"
                aria-label={`Check-in code for ${name}`}
                // Generated locally from a fixed-format id, not user input.
                dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="text-sm leading-snug text-white/80">Show this at the registration desk. A screenshot works too.</p>
            </div>
          ) : (
            <p className="text-sm text-white/75">Your check-in code appears here once you have a seat.</p>
          )}
        </div>
      </div>
    </figure>
  );
}
