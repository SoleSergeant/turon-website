// Runs after `vite build`, before the debate/vibe/research meta scripts:
// points the static link-preview tags in dist/index.html, and robots.txt and
// sitemap.xml, at the address this build is served on (VITE_SITE_URL, e.g.
// https://mun.turon.one). Without VITE_SITE_URL the files keep turonmun.com.
import { readFileSync, writeFileSync } from 'node:fs';

const clean = (v) => (v && /^https:\/\//.test(v) ? v.replace(/\/+$/, '') : null);
const SITE = clean(process.env.VITE_SITE_URL);
const OLD = 'https://www.turonmun.com';

if (!SITE || SITE === OLD) {
  console.log('site-meta: VITE_SITE_URL not set (or turonmun.com), files left as they are');
} else {
  for (const file of ['dist/index.html', 'dist/robots.txt', 'dist/sitemap.xml']) {
    const before = readFileSync(file, 'utf8');
    const after = before.split(OLD).join(SITE);
    if (after === before) throw new Error(`site-meta: no ${OLD} address found in ${file}`);
    writeFileSync(file, after);
  }
  console.log(`site-meta: index.html, robots.txt and sitemap.xml now use ${SITE}`);
}
