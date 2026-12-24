/** Dates people read, always in Tashkent time and never as 1/5/2027 (which day is that?). */
const zone = 'Asia/Tashkent';
export const tashkentDate = (iso: string | Date) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
export const tashkentDateTime = (iso: string | Date) => `${tashkentDate(iso)}, ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone })}`;
