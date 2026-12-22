/** The "Date" in the info strip becomes "Last round" once that day has passed. */
export function debateInfo(info: { label: string; value: string }[], now = Date.now()) {
  return info.map(i => {
    const day = /^date$/i.test(i.label.trim()) && /\d{4}/.test(i.value) ? Date.parse(`${i.value} 23:59:59 GMT+0500`) : NaN;
    return Number.isFinite(day) && day < now ? { ...i, label: 'Last round' } : i;
  });
}
