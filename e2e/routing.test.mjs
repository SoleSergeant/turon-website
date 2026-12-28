// Routing + headers for every turon.one host, checked against middleware.js + vercel.json
// through the local Vercel stand-in. Needs a built dist/ (npm run build). Run: node --test e2e/routing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sharePages, shareSites } from '../scripts/share-pages.js';
import { resolve } from './vercel-sim.mjs';

const STRICT = /^default-src 'self'; script-src 'self'/;
// The React app's policy: enforced (it was report-only until 2026-11-30). Supabase is the local
// proxy here (vercel-sim swaps in api.turon.test for the live project's host).
const APP = /^default-src 'self'; script-src 'self' 'unsafe-hashes' 'sha256-[^']+'; .*connect-src 'self' https:\/\/www\.googleapis\.com https:\/\/api\.turon\.test wss:\/\/api\.turon\.test; .*object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'$/;
const served = (r) => r.file && r.file.split('/dist')[1];

const cases = [
  // host, path, expected status, expected file or redirect, CSP kind, noindex
  ['turon.one', '/', 200, '/hub/v/vibe-research/index.html', 'strict', false],
  ['www.turon.one', '/', 200, '/hub/v/vibe-research/index.html', 'strict', false],
  ['turon.one', '/assets/app.js', 200, '/hub/assets/app.js', 'strict', false],
  ['turon.one', '/missing', 404, '/404.html', 'strict', false], // root 404.html = the hub's 404 page, real 404 status
  ['turon.one', '/go/mun', 307, 'https://mun.turon.one/', 'strict', false],
  ['turon.one', '/go/mun-apply', 307, 'https://mun.turon.one/register', 'strict', false],
  ['turon.one', '/go/debat', 307, 'https://debat.turon.one/', 'strict', false],
  ['turon.one', '/go/debat-register', 307, 'https://debat.turon.one/register', 'strict', false],
  ['turon.one', '/go/vibe', 307, 'https://vibe.turon.one/', 'strict', false],
  ['turon.one', '/go/research', 307, 'https://research.turon.one/', 'strict', false],
  ['turon.one', '/go/team', 307, 'https://team.turon.one/', 'strict', false],
  ['turon.one', '/go/team-dashboard', 307, 'https://team.turon.one/dashboard', 'strict', false],
  ['turon.one', '/go/team-apply', 307, 'https://team.turon.one/apply', 'strict', false],
  ['mun.turon.one', '/', 200, '/index.html', 'app', false],
  ['mun.turon.one', '/register', 200, '/page-meta/mun-register.html', 'app', false],
  ['admin.turon.one', '/research/applications', 200, '/admin-app/index.html', 'app', false],
  ['admin.turon.one', '/vibe/round', 200, '/page-meta/admin-other.html', 'app', false],
  ['chair.turon.one', '/dashboard', 200, '/page-meta/chair-other.html', 'app', false],
  ['admin.turon.one', '/', 200, '/admin-app/index.html', 'app', false],
  ['admin.turon.one', '/app', 200, '/page-meta/admin-other.html', 'app', false],
  ['admin.turon.one', '/admin.webmanifest', 200, '/admin.webmanifest', null, false],
  ['admin.turon.one', '/icons/admin/icon-512.png', 200, '/icons/admin/icon-512.png', null, false],
  ['admin.turon.one', '/admin-sw.js', 200, '/admin-sw.js', null, false],
  ['chair.turon.one', '/', 200, '/chair-app/index.html', 'app', false],
  ['debat.turon.one', '/', 200, '/debat/index.html', 'app', false],
  ['debat.turon.one', '/register', 200, '/page-meta/debate-register.html', 'app', false],
  ['vibe.turon.one', '/', 200, '/vibe/index.html', 'app', false],
  ['vibe.turon.one', '/apply', 200, '/page-meta/vibe-apply.html', 'app', false],
  ['research.turon.one', '/', 200, '/research/index.html', 'strict', false],
  ['research.turon.one', '/research/assets/research.css', 200, '/research/assets/research.css', 'strict', false],
  ['research.turon.one', '/apply', 200, '/research-app/index.html', 'app', false],
  ['research.turon.one', '/about', 200, '/research/about.html', 'strict', false],
  ['research.turon.one', '/timeline', 200, '/research/timeline.html', 'strict', false],
  ['research.turon.one', '/parents', 200, '/research/parents.html', 'strict', false],
  ['research.turon.one', '/about/', 308, 'https://research.turon.one/about', 'strict', false],
  ['research.turon.one', '/research/claims', 308, 'https://research.turon.one/claims', 'strict', false],
  ['research.turon.one', '/me', 200, '/research-app/me.html', 'app', false],
  ['research.turon.one', '/help', 200, '/research-app/help.html', 'app', false],
  ['research.turon.one', '/parent/abc123', 200, '/research-app/parent.html', 'app', false],
  ['research.turon.one', '/me/write/methods', 200, '/research-app/me.html', 'app', false],
  ['research.turon.one', '/group', 200, '/research-app/group.html', 'app', false],
  ['research.turon.one', '/auth/callback', 200, '/research-app/index.html', 'app', false],
  // team.turon.one: the React app (team page, /apply, /admin)
  ['team.turon.one', '/', 200, '/team-app/index.html', 'app', false],
  ['team.turon.one', '/roles', 200, '/page-meta/team-roles.html', 'app', false],
  ['team.turon.one', '/tasks', 200, '/tasks-app/index.html', 'app', false],
  ['team.turon.one', '/tasks/archive', 200, '/tasks-app/index.html', 'app', false],
  ['team.turon.one', '/tasks/0b9f/submit', 200, '/tasks-app/index.html', 'app', false],
  ['team.turon.one', '/tasks.webmanifest', 200, '/tasks.webmanifest', null, false],
  ['team.turon.one', '/tasks-sw.js', 200, '/tasks-sw.js', null, false],
  ['team.turon.one', '/icons/tasks/icon-180.png', 200, '/icons/tasks/icon-180.png', null, false],
  ['team.turon.one', '/admin', 200, '/page-meta/team-other.html', 'app', false],
  ['team.turon.one', '/hub/assets/favicon.svg', 200, '/hub/assets/favicon.svg', null, false],
  // Vercel rewrites answer 200; the page carries <meta name="robots" content="noindex">
  ['research.turon.one', '/missing', 200, '/research/404.html', 'strict', false],
  // Pages that moved off mun.: real redirects (search engines drop the old address)
  ['mun.turon.one', '/debat', 308, 'https://debat.turon.one/', null, false],
  ['mun.turon.one', '/debat/register?ref=ig', 308, 'https://debat.turon.one/register?ref=ig', null, false],
  ['mun.turon.one', '/team', 308, 'https://team.turon.one/', null, false],
  // One address per page: the other spellings redirect to it, with the query kept
  ['mun.turon.one', '/about/', 308, 'https://mun.turon.one/about', null, false],
  ['mun.turon.one', '/index.html', 308, 'https://mun.turon.one/', null, false],
  ['mun.turon.one', '/mun/register?ref=ig', 308, 'https://mun.turon.one/register?ref=ig', null, false],
  ['mun.turon.one', '/?utm_source=ig', 200, '/index.html', 'app', false],
  ['debat.turon.one', '/debat', 308, 'https://debat.turon.one/', null, false],
  ['debat.turon.one', '/debat/register/', 308, 'https://debat.turon.one/register', null, false],
  ['debat.turon.one', '/debate/manifest.webmanifest', 200, '/debate/manifest.webmanifest', null, false],
  // robots.txt + sitemap.xml per site (apps/mun/public/seo/)
  ['turon.one', '/robots.txt', 200, '/hub/robots.txt', 'strict', false],
  ['turon.one', '/sitemap.xml', 200, '/hub/sitemap.xml', 'strict', false],
  ['mun.turon.one', '/robots.txt', 200, '/robots.txt', null, false],
  ['mun.turon.one', '/sitemap.xml', 200, '/sitemap.xml', null, false],
  ['debat.turon.one', '/robots.txt', 200, '/seo/debat/robots.txt', null, false],
  ['debat.turon.one', '/sitemap.xml', 200, '/seo/debat/sitemap.xml', null, false],
  ['team.turon.one', '/robots.txt', 200, '/seo/team/robots.txt', null, false],
  ['team.turon.one', '/sitemap.xml', 200, '/seo/team/sitemap.xml', null, false],
  ['vibe.turon.one', '/sitemap.xml', 200, '/seo/vibe/sitemap.xml', null, false],
  ['research.turon.one', '/robots.txt', 200, '/research/robots.txt', 'strict', false],
  ['research.turon.one', '/sitemap.xml', 200, '/research/sitemap.xml', 'strict', false],
  ['admin.turon.one', '/robots.txt', 200, '/seo/closed/robots.txt', null, false],
  ['chair.turon.one', '/robots.txt', 200, '/seo/closed/robots.txt', null, false],
  // Retired test addresses
  ['turon-website-roan.vercel.app', '/', 308, 'https://turon.one/', null, true],
  ['turon-website-roan.vercel.app', '/mun?subdomain=admin', 308, 'https://admin.turon.one/', null, true],
  ['turon-website-roan.vercel.app', '/mun?subdomain=chair', 308, 'https://chair.turon.one/', null, true],
  ['turon-one-mun.vercel.app', '/debat/register', 308, 'https://debat.turon.one/register', null, true],
  ['turon-website-roan.vercel.app', '/vibe', 308, 'https://vibe.turon.one/', null, true],
  ['turon-website-roan.vercel.app', '/register', 308, 'https://mun.turon.one/register', null, true],
  // turonmun.com, once its domains are on this project: same page on turon.one
  ['turonmun.com', '/', 308, 'https://mun.turon.one/', null, false],
  ['www.turonmun.com', '/register?ref=ig', 308, 'https://mun.turon.one/register?ref=ig', null, false],
  ['www.turonmun.com', '/verify/ABC123', 308, 'https://mun.turon.one/verify/ABC123', null, false],
  ['www.turonmun.com', '/debat', 308, 'https://debat.turon.one/', null, false],
  ['www.turonmun.com', '/debat/register', 308, 'https://debat.turon.one/register', null, false],
  ['debat.turonmun.com', '/', 308, 'https://debat.turon.one/', null, false],
  ['debat.turonmun.com', '/login?redirect=%2Fregister', 308, 'https://debat.turon.one/login?redirect=%2Fregister', null, false],
  ['admin.turonmun.com', '/today', 308, 'https://admin.turon.one/today', null, false],
  ['delegate.turonmun.com', '/dashboard', 308, 'https://mun.turon.one/dashboard', null, false],
  ['chair.turonmun.com', '/dashboard', 308, 'https://chair.turon.one/dashboard', null, false],
  // Preview deployments keep same-host routing, noindex
  ['turon-website-git-x.vercel.app', '/', 200, '/hub/v/vibe-research/index.html', 'strict', true],
  ['turon-website-git-x.vercel.app', '/mun', 200, '/page-meta/mun-other.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/mun/register', 200, '/page-meta/mun-register.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/mun/auth/callback', 200, '/page-meta/mun-other.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/team', 200, '/team-app/index.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/team/tasks', 200, '/team-app/index.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/team/roles', 200, '/page-meta/team-roles.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/team/auth/callback', 200, '/team-app/index.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/roles', 307, 'https://turon-website-git-x.vercel.app/team/roles', 'app', true],
  ['turon-website-git-x.vercel.app', '/roles?subdomain=team&ref=hub', 307, 'https://turon-website-git-x.vercel.app/team/roles?ref=hub', 'app', true],
  ['turon-website-git-x.vercel.app', '/go/team', 307, 'https://turon-website-git-x.vercel.app/team', 'app', true],
  ['turon-website-git-x.vercel.app', '/go/debat-register', 307, 'https://turon-website-git-x.vercel.app/debat/register', 'app', true],
  ['turon-website-git-x.vercel.app', '/debat/register', 200, '/page-meta/debate-register.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/research/', 200, '/research/index.html', 'strict', true],
  ['turon-website-git-x.vercel.app', '/research/about', 200, '/research/about.html', 'strict', true],
  ['turon-website-git-x.vercel.app', '/research/parent/abc123', 200, '/research-app/parent.html', 'app', true],
  ['admin.turon.one', '/research/helpers', 200, '/admin-app/index.html', 'app', false],
  ['turon-website-git-x.vercel.app', '/research/apply', 200, '/research-app/index.html', 'app', true],
  ['turon-website-git-x.vercel.app', '/go/mun-apply', 307, 'https://turon-website-git-x.vercel.app/mun/register', 'app', true],
];

for (const [host, path, status, where, csp, noindex] of cases) {
  test(`${host}${path}`, async () => {
    const r = await resolve(host, path);
    assert.equal(r.status, status);
    assert.equal(r.location ?? served(r), where);
    const c = r.headers['content-security-policy'] || '';
    if (csp === 'strict') assert.match(c, STRICT);
    if (csp === 'app') { assert.match(c, APP); assert.equal(r.headers['content-security-policy-report-only'], undefined); }
    if (r.status !== 308) assert.equal(Boolean(r.headers['x-robots-tag']), noindex);
    if (/turon\.one$/.test(host) && r.status !== 308) {
      assert.match(r.headers['strict-transport-security'] || '', /max-age=63072000/);
    }
  });
}

for (const [host, path, title, canonical] of [
  ['mun.turon.one', '/register', 'Register · TuronMUN', 'https://mun.turon.one/register'],
  ['debat.turon.one', '/register', 'Register · Turon Debate', 'https://debat.turon.one/register'],
  ['team.turon.one', '/roles', 'Roles · Turon Team', 'https://team.turon.one/roles'],
]) {
  test(`static share card for ${host}${path}`, async () => {
    const { file } = await resolve(host, path);
    const html = readFileSync(file, 'utf8');
    assert.ok(html.includes(`<title>${title}</title>`));
    assert.ok(html.includes(`property="og:title" content="${title}"`));
    assert.ok(html.includes(`property="og:url" content="${canonical}"`));
    assert.ok(html.includes(`rel="canonical" href="${canonical}"`));
    assert.equal(html.match(/property="og:url"/g)?.length, 1);
  });
}

// Projects not launched yet (Admin → Website text → Project launch): the hub variant without them,
// and the nameless "coming soon" page on their addresses. Admin pages and previews stay.
const sealedCases = [
  // launched, host, path, expected status, expected file
  ['', 'turon.one', '/', 200, '/hub/index.html'],
  ['', 'turon.one', '/privacy', 200, '/hub/privacy.html'],
  ['vibe', 'turon.one', '/', 200, '/hub/v/vibe/index.html'],
  ['research', 'turon.one', '/privacy', 200, '/hub/v/research/privacy.html'],
  ['vibe,research', 'turon.one', '/', 200, '/hub/v/vibe-research/index.html'],
  ['', 'turon-website-git-x.vercel.app', '/', 200, '/hub/index.html'],
  ['', 'vibe.turon.one', '/', 200, '/hub/soon.html'],
  ['', 'vibe.turon.one', '/apply', 200, '/hub/soon.html'],
  ['', 'vibe.turon.one', '/hub/assets/styles.css', 200, '/hub/assets/styles.css'],
  ['research', 'vibe.turon.one', '/', 200, '/hub/soon.html'],
  ['', 'research.turon.one', '/', 200, '/hub/soon.html'],
  ['', 'research.turon.one', '/apply', 200, '/hub/soon.html'],
  ['', 'research.turon.one', '/about', 200, '/hub/soon.html'],
  ['', 'research.turon.one', '/parent/abc123', 200, '/hub/soon.html'],
  ['', 'research.turon.one', '/group', 200, '/hub/soon.html'],
  ['', 'research.turon.one', '/research/round.json', 200, '/hub/soon.html'],
  ['', 'mun.turon.one', '/research/me', 200, '/hub/soon.html'],
  ['vibe', 'research.turon.one', '/research/assets/research.css', 200, '/hub/soon.html'],
  ['', 'mun.turon.one', '/vibe', 200, '/hub/soon.html'],
  ['', 'mun.turon.one', '/research/index.html', 200, '/hub/soon.html'],
  ['', 'team.turon.one', '/research-app/index.html', 200, '/hub/soon.html'],
  ['', 'admin.turon.one', '/vibe/applications', 200, '/page-meta/admin-other.html'],
  ['', 'turon-website-git-x.vercel.app', '/research/', 200, '/research/index.html'],
  ['vibe,research', 'vibe.turon.one', '/', 200, '/vibe/index.html'],
  // robots.txt for a sealed project says nothing about it, and there is no sitemap
  ['', 'vibe.turon.one', '/robots.txt', 200, '/seo/closed/robots.txt'],
  ['', 'research.turon.one', '/robots.txt', 200, '/seo/closed/robots.txt'],
  ['', 'vibe.turon.one', '/sitemap.xml', 404, undefined],
  ['', 'research.turon.one', '/sitemap.xml', 404, undefined],
  ['', 'admin.turon.one', '/sitemap.xml', 404, undefined],
];
for (const [launched, host, path, status, where] of sealedCases) {
  test(`launched [${launched}] ${host}${path}`, async () => {
    process.env.TURON_LAUNCHED = launched;
    try {
      const r = await resolve(host, path);
      assert.equal(r.status, status);
      assert.equal(served(r), where);
    } finally {
      process.env.TURON_LAUNCHED = 'vibe,research';
    }
  });
}

test('personal Research pages are not indexed; the public ones are', async () => {
  const noindex = async path => /name="robots" content="noindex"/.test(readFileSync((await resolve('research.turon.one', path)).file, 'utf8'));
  for (const path of ['/me', '/me/files', '/group', '/parent/abc123']) assert.equal(await noindex(path), true, path);
  for (const path of ['/', '/about', '/timeline', '/claims', '/help', '/apply']) assert.equal(await noindex(path), false, path);
});

test('hub variants are not reachable directly', async () => {
  const r = await resolve('turon.one', '/hub/v/vibe-research/index.html');
  assert.equal(r.status, 404);
});

const shareImage = html => new URL(/property="og:image" content="([^"]+)"/.exec(html)[1]);

test('public homes keep the Google Search Console tag', async () => {
  for (const host of ['turon.one', 'mun.turon.one', 'debat.turon.one', 'team.turon.one']) {
    const { file } = await resolve(host, '/');
    assert.equal(readFileSync(file, 'utf8').match(/name="google-site-verification"/g)?.length, 1, host);
  }
});

test('Debate home has a descriptive title', async () => {
  const { file } = await resolve('debat.turon.one', '/');
  assert.ok(readFileSync(file, 'utf8').includes('<title>Turon Debate · Debate tournament in Fergana, Uzbekistan</title>'));
});

test('Debate previews and app manifest carry only Debate branding', async () => {
  for (const path of ['/', '/register', '/certificates']) {
    const { file } = await resolve('debat.turon.one', path);
    const head = readFileSync(file, 'utf8').split('</head>')[0];
    assert.match(head, /name="author" content="Turon Debate"/);
    assert.match(head, /name="application-name" content="Turon Debate"/);
    assert.match(head, /rel="manifest" href="\/debate\/manifest\.webmanifest"/);
    assert.doesNotMatch(head, /TuronMUN|turonmun\.com/i);
  }
  const manifest = await resolve('debat.turon.one', '/debate/manifest.webmanifest');
  assert.equal(manifest.status, 200);
  assert.equal(JSON.parse(readFileSync(manifest.file, 'utf8')).name, 'Turon Debate');
});

const pngSize = (b) => { assert.equal(b.toString('ascii', 12, 16), 'IHDR'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const jpegSize = (b) => {
  assert.equal(b.readUInt16BE(0), 0xffd8);
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if ([0xc0, 0xc1, 0xc2].includes(b[i + 1])) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
};

test('a certificate link has its own title, and an unknown address does not claim to be the home page', async () => {
  for (const [host, title] of [['mun.turon.one', 'Certificate · TuronMUN'], ['debat.turon.one', 'Certificate · Turon Debate'], ['team.turon.one', 'Service record · Turon Team']]) {
    const read = async (path) => readFileSync((await resolve(host, path)).file, 'utf8');
    assert.ok((await read('/verify/ABC123')).includes(`property="og:title" content="${title}"`), host);
    for (const path of ['/verify/ABC123', '/no-such-page']) assert.doesNotMatch(await read(path), /rel="canonical"|property="og:url"/, `${host}${path}`);
  }
});

test('Turon Debate sign-in and certificates: noindex that Google can read and the app does not remove', async () => {
  const robots = readFileSync((await resolve('debat.turon.one', '/robots.txt')).file, 'utf8');
  for (const path of ['/login', '/certificates']) {
    assert.doesNotMatch(robots, new RegExp(`Disallow: ${path}`));
    assert.match(readFileSync((await resolve('debat.turon.one', path)).file, 'utf8'), /<meta name="robots" content="noindex" \/>/);
  }
  for (const path of ['/', '/register']) assert.doesNotMatch(readFileSync((await resolve('debat.turon.one', path)).file, 'utf8'), /noindex/);
});

test('all share pages advertise a reachable, versioned 1200×630 image', async () => {
  for (const [key, site] of Object.entries(shareSites)) {
    const imagePaths = new Set();
    for (const page of sharePages[key]) {
      const location = `https://${site.host}${page.path}`;
      const result = await resolve(site.host, page.path);
      assert.equal(result.status, 200, location);
      const html = readFileSync(result.file, 'utf8');
      assert.ok(html.includes(`property="og:title" content="${page.shareTitle ?? page.title}"`), location);
      // A certificate's or record's address is private: no address of its own, and noindex.
      assert.equal(html.includes(`property="og:url" content="${location}"`), !page.noindex, location);
      assert.equal(html.includes(`rel="canonical" href="${location}"`), !page.noindex, location);
      if (page.noindex) assert.match(html, /name="robots" content="noindex"/, location);
      assert.equal(html.match(/property="og:image"/g)?.length, 1, location);
      const image = shareImage(html);
      assert.equal(image.hostname, site.host, location);
      const asset = await resolve(image.hostname, image.pathname);
      assert.equal(asset.status, 200, image.href);
      const bytes = readFileSync(asset.file);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
      const photo = image.pathname.endsWith('.jpg');
      assert.ok(image.pathname.endsWith(`-${hash}.${photo ? 'jpg' : 'png'}`), image.href);
      assert.deepEqual(photo ? jpegSize(bytes) : pngSize(bytes), [1200, 630], image.href);
      // Some chat apps skip big pictures.
      assert.ok(bytes.length < 300_000, `${image.href}: ${bytes.length} bytes`);
      assert.equal(imagePaths.has(image.pathname), !page.art, location);
      imagePaths.add(image.pathname);
    }
  }
});

test('sealed applications share the generic card and their branded images stay gated', async () => {
  const branded = await Promise.all(['vibe.turon.one', 'research.turon.one'].map(async host => {
    const result = await resolve(host, '/apply');
    return shareImage(readFileSync(result.file, 'utf8'));
  }));
  process.env.TURON_LAUNCHED = '';
  try {
    for (const [host, path] of [
      ['vibe.turon.one', '/apply'], ['research.turon.one', '/apply'], ['mun.turon.one', '/research/apply'],
    ]) {
      const result = await resolve(host, path);
      const html = readFileSync(result.file, 'utf8');
      assert.ok(html.includes('property="og:title" content="Coming soon · Turon"'));
      const image = shareImage(html);
      assert.equal(image.hostname, 'turon.one');
      assert.equal((await resolve(image.hostname, image.pathname)).status, 200);
    }
    for (const image of branded) {
      assert.equal((await resolve(image.hostname, image.pathname)).status, 404);
      assert.equal((await resolve('turon-website-git-x.vercel.app', image.pathname)).status, 200);
    }
  } finally {
    process.env.TURON_LAUNCHED = 'vibe,research';
  }
});

test('the notification workers are never cached and handle no pages', async () => {
  for (const file of ['/admin-sw.js', '/tasks-sw.js', '/sw.js']) {
    const r = await resolve('admin.turon.one', file);
    assert.match(r.headers['Cache-Control'] ?? r.headers['cache-control'], /no-store/, file);
  }
  for (const [host, file] of [['admin.turon.one', '/admin-sw.js'], ['team.turon.one', '/tasks-sw.js']]) {
    const code = readFileSync((await resolve(host, file)).file, 'utf8');
    assert.doesNotMatch(code, /addEventListener\(['"]fetch|caches\./, 'an earlier worker that cached pages caused 503s');
  }
});
