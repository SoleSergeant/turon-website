export type Update = { date: string; title: string; text: string; url: string };

/** Updates with a title, newest first; ones without a usable date go last. */
export const sortUpdates = (items: Update[]): Update[] =>
  items.filter(u => u.title?.trim()).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

/** 2027-01-15 → 15 January 2027; anything else is shown as typed. */
export const updateDate = (date: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
    ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : date ?? '';
