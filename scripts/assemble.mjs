// Builds the single deploy folder `dist/` for the one Vercel project:
//   dist/        <- apps/mun/dist (TuronMUN + Turon Debate + admin + chair)
//   dist/hub/    <- apps/hub      (turon.one homepage; served via middleware.js)
//   dist/research/ <- apps/research (research.turon.one; served via middleware.js)
import { cpSync, rmSync, existsSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
if (!existsSync('apps/mun/dist/index.html')) throw new Error('assemble: apps/mun/dist missing — run the MUN build first');
cpSync('apps/mun/dist', 'dist', { recursive: true });
cpSync('apps/hub', 'dist/hub', {
  recursive: true,
  filter: (src) => !/[\/]vercel\.json$/.test(src),
});
cpSync('apps/research', 'dist/research', { recursive: true });
// Vercel answers a path that matches no file and no rewrite with the root 404.html and a real
// 404 status (a rewrite to a 404 page answers 200). Only missing hub pages end up there.
cpSync('apps/hub/404.html', 'dist/404.html');
console.log('assemble: dist/ (MUN app) + dist/hub/ (hub) + dist/research/ ready');
