// Runs after `vite build`: writes dist/research-app/index.html, a copy of the
// app page whose tags describe Turon Research, not TuronMUN. share-cards.mjs
// makes one per app page from it (apply, me, group, help, parent); middleware.js serves
// them on research.turon.one and under /research/ on previews.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const URL = 'https://research.turon.one';
const TITLE = 'Apply · Turon Research';
const DESCRIPTION = 'Apply to Turon Research: a research school, a competition and a research programme for school students.';
const IMAGE = `${URL}/research/assets/og.png`;

let html = readFileSync('dist/index.html', 'utf8');
const set = (pattern, replacement) => {
  if (!pattern.test(html)) throw new Error(`research-meta: tag not found: ${pattern}`);
  html = html.replace(pattern, replacement);
};

set(/<title>[\s\S]*?<\/title>/, `<title>${TITLE}</title>`);
set(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${DESCRIPTION}"`);
set(/<meta property="og:site_name" content="[^"]*"/, '<meta property="og:site_name" content="Turon Research"');
set(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${TITLE}"`);
set(/<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${DESCRIPTION}"`);
set(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${URL}/apply"`);
set(/<meta property="og:image" content="[^"]*"/, `<meta property="og:image" content="${IMAGE}"`);
set(/<meta property="og:image:width" content="[^"]*"/, '<meta property="og:image:width" content="1024"');
set(/<meta property="og:image:height" content="[^"]*"/, '<meta property="og:image:height" content="1024"');
set(/<meta name="twitter:card" content="[^"]*"/, '<meta name="twitter:card" content="summary"');
set(/<meta name="twitter:image" content="[^"]*"/, `<meta name="twitter:image" content="${IMAGE}"`);
set(/<link rel="icon"[^>]*>/, '<link rel="icon" type="image/svg+xml" href="/research/assets/favicon.svg" />');
set(/<meta name="theme-color" content="[^"]*"/, '<meta name="theme-color" content="#013399"');

// Research has its own copies of its fonts (research.css), so nothing is asked from Google Fonts.
html = html.replace(/[\t ]*(?:<noscript>)?<link [^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>(?:<\/noscript>)?\n?/g, '');

mkdirSync('dist/research-app', { recursive: true });
writeFileSync('dist/research-app/index.html', html);
console.log('research-meta: wrote dist/research-app/index.html');
