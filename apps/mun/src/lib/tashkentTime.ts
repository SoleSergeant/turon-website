/** Dates people read, always in Tashkent time and never as 1/5/2027 (which day is that?). */
const zone = 'Asia/Tashkent';
export const tashkentDate = (iso: string | Date) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
/** For table cells: "20 Mar 2027", with spaces that don't break. */
export const shortDate = (iso: string | Date) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: zone }).replace(/ /g, '\u00a0');
export const tashkentDateTime = (iso: string | Date) => `${tashkentDate(iso)}, ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone })}`;
/** "09:00:00" → "09:00". */
export const clock = (time?: string | null) => (time ?? '').slice(0, 5);
/** "09:00–10:30", or one time when the other is missing. */
export const clockRange = (from?: string | null, to?: string | null) => [clock(from), clock(to)].filter(Boolean).join('–');
/** A calendar day (YYYY-MM-DD) → "20 March 2027"; the same day wherever it is read. */
export const dayText = (day: string, options: Intl.DateTimeFormatOptions = {}) =>
  new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', ...options, timeZone: 'UTC' });
