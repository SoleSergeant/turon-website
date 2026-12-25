// Builds the single deploy folder `dist/` for the one Vercel project:
//   dist/        <- apps/mun/dist (TuronMUN + Turon Debate + admin + chair)
//   dist/hub/    <- apps/hub      (turon.one homepage; served via middleware.js)
//   dist/research/ <- apps/research (research.turon.one; served via middleware.js)
import { cpSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { allVariants, applyLaunch, variantKey } from './launch.mjs';
import { buildShareCards } from './share-cards.mjs';
import { buildResearchPages } from './research-pages.mjs';

rmSync('dist', { recursive: true, force: true });
if (!existsSync('apps/mun/dist/index.html')) throw new Error('assemble: apps/mun/dist missing — run the MUN build first');
cpSync('apps/mun/dist', 'dist', { recursive: true });
cpSync('apps/hub', 'dist/hub', {
  recursive: true,
  filter: (src) => !/[\/]vercel\.json$/.test(src),
});
cpSync('apps/research', 'dist/research', { recursive: true });
buildResearchPages('dist/research');

// Projects not launched yet: the hub pages exist once per combination of launched projects.
// dist/hub/index.html (and privacy.html) = nothing launched, the safe default; the others are in
// dist/hub/v/<launched>/ and are only reachable through middleware.js, which picks one from the
// "launch" setting. The real names are in no page while their project is sealed.
const variants = allVariants().map(launched => {
  const key = variantKey(launched);
  return { launched, dir: key ? `dist/hub/v/${key}` : 'dist/hub' };
});
for (const page of ['index.html', 'privacy.html']) {
  const src = readFileSync(`apps/hub/${page}`, 'utf8');
  for (const { launched, dir } of variants) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${page}`, applyLaunch(src, launched));
  }
}
buildShareCards(variants.map(({ dir }) => dir));
// Vercel answers a path that matches no file and no rewrite with the root 404.html and a real
// 404 status (a rewrite to a 404 page answers 200). Only missing hub pages end up there.
cpSync('apps/hub/404.html', 'dist/404.html');
console.log('assemble: dist/ (MUN app) + dist/hub/ (hub) + dist/research/ ready');
