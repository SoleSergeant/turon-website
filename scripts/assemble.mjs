// Builds the single deploy folder `dist/` for the one Vercel project:
//   dist/        <- apps/mun/dist (TuronMUN + Turon Debate + admin + chair)
//   dist/hub/    <- apps/hub      (turon.one homepage; served via middleware.js)
//   dist/research/ <- apps/research (research.turon.one; served via middleware.js)
import { cpSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { allVariants, applyLaunch, variantKey } from './launch.mjs';

rmSync('dist', { recursive: true, force: true });
if (!existsSync('apps/mun/dist/index.html')) throw new Error('assemble: apps/mun/dist missing — run the MUN build first');
cpSync('apps/mun/dist', 'dist', { recursive: true });
cpSync('apps/hub', 'dist/hub', {
  recursive: true,
  filter: (src) => !/[\/]vercel\.json$/.test(src),
});
cpSync('apps/research', 'dist/research', { recursive: true });

// Static head tags for link unfurlers, which read the HTML before React loads.
const sharePages = [
  ['mun-register', 'index.html', 'VITE_SITE_URL', 'https://mun.turon.one', '/register',
    'Register · TuronMUN', 'See registration dates and apply to TuronMUN as a delegate, chair or observer.'],
  ['debate-register', 'debat/index.html', 'VITE_DEBATE_URL', 'https://debat.turon.one', '/register',
    'Register · Turon Debate', 'Sign in to register for Turon Debate and check your registration status.'],
  ['team-roles', 'team-app/index.html', 'VITE_TEAM_URL', 'https://team.turon.one', '/roles',
    'Roles · Turon Team', 'See the open roles on the Turon team, what each role involves, and how to apply.'],
];
mkdirSync('dist/page-meta', { recursive: true });
for (const [file, shell, env, fallback, path, title, description] of sharePages) {
  const configured = process.env[env];
  const origin = configured && /^https:\/\//.test(configured) ? configured.replace(/\/+$/, '') : fallback;
  const url = new URL(path, origin).href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  const html = readFileSync(`dist/${shell}`, 'utf8')
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${description}" data-rh="true" />`)
    .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" data-rh="true" />`)
    .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${description}" data-rh="true" />`)
    .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" data-rh="true" />\n  <link rel="canonical" href="${url}" data-rh="true" />`);
  writeFileSync(`dist/page-meta/${file}.html`, html);
}

// Projects not launched yet: the hub pages exist once per combination of launched projects.
// dist/hub/index.html (and privacy.html) = nothing launched, the safe default; the others are in
// dist/hub/v/<launched>/ and are only reachable through middleware.js, which picks one from the
// "launch" setting. The real names are in no page while their project is sealed.
for (const page of ['index.html', 'privacy.html']) {
  const src = readFileSync(`apps/hub/${page}`, 'utf8');
  for (const launched of allVariants()) {
    const key = variantKey(launched);
    const dir = key ? `dist/hub/v/${key}` : 'dist/hub';
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${page}`, applyLaunch(src, launched));
  }
}
// Vercel answers a path that matches no file and no rewrite with the root 404.html and a real
// 404 status (a rewrite to a 404 page answers 200). Only missing hub pages end up there.
cpSync('apps/hub/404.html', 'dist/404.html');
console.log('assemble: dist/ (MUN app) + dist/hub/ (hub) + dist/research/ ready');
