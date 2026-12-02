// Projects that can stay hidden until launch (SEALABLE and variantKey are copied in middleware.js: keep in sync) (Admin → Website text → Project launch,
// site_content key "launch"). Shared by scripts/assemble.mjs (build) and middleware.js (runtime).
//
// Hub pages mark text with <!--launched:vibe-->…<!--/launched:vibe--> (kept only once Vibe is
// launched) and <!--sealed:vibe-->…<!--/sealed:vibe--> (kept only while it isn't).
export const SEALABLE = ['vibe', 'research'];

/** Folder name of a hub variant: the launched projects in SEALABLE order ('' = none launched). */
export const variantKey = (launched) => SEALABLE.filter((p) => launched.includes(p)).join('-');

/** Every combination of launched projects. */
export const allVariants = () =>
  SEALABLE.reduce((sets, p) => sets.concat(sets.map((s) => [...s, p])), [[]]);

/** The page as it should look with these projects launched; no marker is left behind. */
export function applyLaunch(html, launched) {
  for (const p of SEALABLE) {
    const on = launched.includes(p);
    html = html
      .replace(new RegExp(`<!--launched:${p}-->([\\s\\S]*?)<!--/launched:${p}-->`, 'g'), on ? '$1' : '')
      .replace(new RegExp(`<!--sealed:${p}-->([\\s\\S]*?)<!--/sealed:${p}-->`, 'g'), on ? '' : '$1');
  }
  if (/<!--\/?(launched|sealed):/.test(html)) throw new Error('launch: unmatched marker');
  return html;
}
