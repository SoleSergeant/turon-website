// Runs after `vite build` (after debate-meta): writes dist/vibe/index.html, a
// copy of the app page whose link-preview tags describe Vibe Turon. Vercel
// serves it for /vibe and (via middleware.js / vercel.json) for the root of
// vibe.turon.one, so Telegram/Instagram previews show the Vibe Turon card.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const clean = (v, d) => (v && /^https:\/\//.test(v) ? v.replace(/\/+$/, '') : d);
const VIBE = clean(process.env.VITE_VIBE_URL, 'https://vibe.turon.one');
const TITLE = 'Vibe Turon';
const DESCRIPTION = 'A hackathon in Fergana where AI helps you build. Bring an idea and build a working app in two days. No coding needed.';
// On the project's own address, so the preview never names another site.
const IMAGE = `${VIBE}/vibe/og-image.png`;

let html = readFileSync('dist/index.html', 'utf8');
const set = (pattern, replacement) => {
  if (!pattern.test(html)) throw new Error(`vibe-meta: tag not found: ${pattern}`);
  html = html.replace(pattern, replacement);
};

set(/<title>[\s\S]*?<\/title>/, `<title>${TITLE}</title>`);
set(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${DESCRIPTION}"`);
set(/<meta property="og:site_name" content="[^"]*"/, '<meta property="og:site_name" content="Vibe Turon"');
set(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${TITLE}"`);
set(/<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${DESCRIPTION}"`);
set(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${VIBE}/"`);
set(/<meta property="og:image" content="[^"]*"/, `<meta property="og:image" content="${IMAGE}"`);
set(/<meta name="twitter:image" content="[^"]*"/, `<meta name="twitter:image" content="${IMAGE}"`);
set(/<link rel="icon"[^>]*>/, '<link rel="icon" type="image/svg+xml" href="/vibe/favicon.svg" />');
set(/<link rel="manifest"[^>]*>/, '<link rel="manifest" href="/vibe/manifest.webmanifest" />');
set(/<link rel="apple-touch-icon"[^>]*>/, '<link rel="apple-touch-icon" href="/vibe/apple-touch-icon.png" />');
set(/<meta name="theme-color"[^>]*>/, '<meta name="theme-color" content="#011F5C" />');

mkdirSync('dist/vibe', { recursive: true });
writeFileSync('dist/vibe/index.html', html);
console.log('vibe-meta: wrote dist/vibe/index.html');
