// Runs after `vite build`: writes dist/debat/index.html, a copy of the app
// page whose link-preview tags describe Turon Debate. Vercel serves it for
// /debat, so Telegram/Instagram previews show the debate card. The app itself
// is unchanged (same scripts), and every other path still gets dist/index.html.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { debateHomeShareTitle, debateHomeTitleSuffix, debateShareDescription } from '../src/pages/debate/share-copy.js';

const clean = (v, d) => (v && /^https:\/\//.test(v) ? v.replace(/\/+$/, '') : d);
const DEBATE = clean(process.env.VITE_DEBATE_URL, 'https://debat.turon.one');
const TITLE = 'Turon Debate';
const DESCRIPTION = debateShareDescription.home;
// On the project's own address, so the preview never names another site.
const IMAGE = `${DEBATE}/debate/og-image.png`;

let html = readFileSync('dist/index.html', 'utf8');
const set = (pattern, replacement) => {
  if (!pattern.test(html)) throw new Error(`debate-meta: tag not found: ${pattern}`);
  html = html.replace(pattern, replacement);
};

set(/<title>[\s\S]*?<\/title>/, `<title>${TITLE} · ${debateHomeTitleSuffix}</title>`);
set(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${DESCRIPTION}"`);
set(/<meta name="author"[^>]*>/, `<meta name="author" content="${TITLE}" />\n  <meta name="application-name" content="${TITLE}" />\n  <meta name="apple-mobile-web-app-title" content="${TITLE}" />`);
set(/<meta property="og:site_name" content="[^"]*"/, '<meta property="og:site_name" content="Turon Debate"');
set(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${debateHomeShareTitle}" data-rh="true" />`);
set(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${DESCRIPTION}" data-rh="true" />`);
set(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${DEBATE}/"`);
set(/<meta property="og:image" content="[^"]*"/, `<meta property="og:image" content="${IMAGE}"`);
set(/<meta name="twitter:image" content="[^"]*"/, `<meta name="twitter:image" content="${IMAGE}"`);
set(/<link rel="icon"[^>]*>/, '<link rel="icon" type="image/svg+xml" href="/debate/favicon.svg" />');
set(/<link rel="manifest"[^>]*>/, '<link rel="manifest" href="/debate/manifest.webmanifest" />');
set(/<link rel="apple-touch-icon"[^>]*>/, '<link rel="apple-touch-icon" href="/debate/apple-touch-icon.png" />');
set(/<meta name="theme-color"[^>]*>/, '<meta name="theme-color" content="#013399" />');

html = html.replace('</head>', '  <link rel="preload" as="image" type="image/svg+xml" href="/debate/podium.svg" />\n</head>');

mkdirSync('dist/debat', { recursive: true });
writeFileSync('dist/debat/index.html', html);
console.log('debate-meta: wrote dist/debat/index.html');
