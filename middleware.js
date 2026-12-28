import { sharePages, shareSites } from './scripts/share-pages.js';

// Vercel Routing Middleware for the single turon.one project.
// Runs before static files, so it decides which site a request gets:
//   turon.one, www.turon.one                     -> hub (dist/hub/)
//   old test addresses (turon-website-roan.vercel.app, turon-one-mun.vercel.app)
//                                                -> 308 to the same page on turon.one (OLD_HOST)
//   other turon-website*.vercel.app (previews)   -> hub for "/" and the hub's own files;
//                                                   every other path -> TuronMUN app (dist/),
//                                                   e.g. /mun, /debat, /vibe, /register
//   debat.turon.one (bare "/")                   -> Turon Debate page with its own link previews
//   vibe.turon.one (bare "/")                    -> Vibe Turon page with its own link previews
//   research.turon.one                           -> Turon Research site (dist/research/, static);
//                                                   on preview addresses it lives at /research/.
//                                                   Its apply form (/apply + the sign-in return pages)
//                                                   is the React app (RESEARCH_APP, dist/research-app/)
//   team., admin., chair.turon.one               -> TuronMUN app with that site's own head
//                                                   (dist/team-app/, admin-app/, chair-app/ index.html)
//   everything else (mun.)                       -> TuronMUN app (dist/)
//   turonmun.com and its subdomains              -> 308 to the same page on turon.one (TURONMUN_HOST)
//
// Projects not launched yet (Vibe Turon, Turon Research; Admin → Website text → Project launch):
// the hub gets the page variant without them (dist/hub/v/<launched>/, built by scripts/assemble.mjs),
// and their addresses show the nameless "coming soon" page (dist/hub/soon.html). See launchedProjects().
// Same as scripts/launch.mjs (keep in sync): Vercel bundles this file as CommonJS, which can't load .mjs.
const SEALABLE = ['vibe', 'research'];
const variantKey = (launched) => SEALABLE.filter((p) => launched.includes(p)).join('-');

export const config = { matcher: '/:path*' };

const HUB_HOST = /^((www\.)?turon\.one|turon-website(-[a-z0-9-]+)?\.vercel\.app)$/i;
const TEST_HOST = /^turon-website(-[a-z0-9-]+)?\.vercel\.app$/i;
// Retired addresses: send visitors (and old shared links) to the same page on turon.one.
const OLD_HOST = /^(turon-website-roan|turon-one-mun)\.vercel\.app$/i;
// The old turonmun.com addresses, once their domains are on this project: same page on turon.one.
// apex/www/delegate. -> mun., debat./debate. -> debat., admin. -> admin., chair. -> chair.
const TURONMUN_HOST = /^(?:(www|delegate|debat|debate|admin|chair)\.)?turonmun\.com$/i;
const TURONMUN_TO = { '': 'mun', www: 'mun', delegate: 'mun', debat: 'debat', debate: 'debat', admin: 'admin', chair: 'chair' };
const DEBATE_HOST = /^(debat|debate)\.turon\.one$/i;
const VIBE_HOST = /^vibe\.turon\.one$/i;
const RESEARCH_HOST = /^research\.turon\.one$/i;
// Pages that moved off mun.turon.one: a real redirect, so search engines drop the old address
// (the app only redirected in the browser). /debat/x -> debat.turon.one/x, /team -> team.turon.one.
const MUN_HOST = /^mun\.turon\.one$/i;
// Subdomains of the React app with their own title, link preview and favicon (scripts/host-meta.mjs).
// vercel.json serves these pages for every other app path on the host; "/" is handled here,
// because Vercel would serve dist/index.html (TuronMUN's) for it before any rewrite.
const APP_PAGE = { team: '/team-app/index.html', admin: '/admin-app/index.html', chair: '/chair-app/index.html' };
const APP_HOST = /^(team|admin|chair)\.turon\.one$/i;
// research.turon.one paths served by the React app (with the MUN app's headers, see vercel.json):
// the apply form and the pages a sign-in link comes back to. /assets/ holds the app's hashed
// files (the static site's own files are under /research/assets/).
const RESEARCH_APP = /^\/((?:apply|me|help|parent|group)(\/.*)?|auth\/callback|reset-password-change)$/;
// The same app pages under /research/ on other hosts: the apply form on previews, and the
// admin pages for Turon Research (admin.turon.one/research/applications). Without this the
// /research/* rewrite in vercel.json would send them to the static site's 404 page.
const RESEARCH_APP_PATH = /^\/research\/(?:(apply|me|help|parent|group)(?:\/.*)?|applications|helpers|groups|weeks|round)\/?$/;
// Each app page has its own copy of the app's HTML, for its title and link preview (share-cards.mjs).
const researchAppPage = (page) => `/research-app/${['me', 'help', 'parent', 'group'].includes(page) ? page : 'index'}.html`;
// The static pages (scripts/research-pages.mjs): /about is the file about.html.
const RESEARCH_PAGE = /^\/(about|timeline|claims|papers|parents)(\/?)$/;

// The hub's own files (apps/hub). Keep in sync with HUB_FILES in vercel.json.
// MUN app files never clash: its assets have hashed names (index-AbC123.js).
const HUB_FILES = /^\/(index\.html|404\.html|privacy|privacy\.html|robots\.txt|sitemap\.xml|\.well-known\/security\.txt|assets\/(app\.js|styles\.css|favicon\.svg|apple-touch-icon\.png))$/;

// Hub project links: [on the test address, on turon.one].
const GO = {
  '/go/mun': ['/mun', 'https://mun.turon.one/'],
  '/go/mun-apply': ['/mun/register', 'https://mun.turon.one/register'],
  '/go/debat': ['/debat', 'https://debat.turon.one/'],
  '/go/debat-register': ['/debat/register', 'https://debat.turon.one/register'],
  '/go/vibe': ['/vibe', 'https://vibe.turon.one/'],
  '/go/research': ['/research/', 'https://research.turon.one/'],
  '/go/team': ['/team', 'https://team.turon.one/'],
  '/go/team-dashboard': ['/team/dashboard', 'https://team.turon.one/dashboard'],
  '/go/team-apply': ['/team/apply', 'https://team.turon.one/apply'],
  '/go/team-roles': ['/team/roles', 'https://team.turon.one/roles'],
};

// Where a page on turonmun.com lives now. turonmun.com/debat (the old Debate page) -> debat.turon.one.
function fromTuronmun(url, sub) {
  let target = TURONMUN_TO[(sub || '').toLowerCase()];
  let path = url.pathname;
  if (target === 'mun' && (path === '/debat' || path.startsWith('/debat/'))) {
    target = 'debat';
    path = path.slice('/debat'.length) || '/';
  }
  return `https://${target}.turon.one${path}${url.search}`;
}

// Where a page on an old test address lives now.
function newHome(url) {
  const p = url.pathname, q = url.search;
  const rest = (prefix) => p.slice(prefix.length) || '/';
  if (GO[p]) return GO[p][1];
  if (p === '/' || HUB_FILES.test(p)) return `https://turon.one${p}${q}`;
  if (p === '/mun' || p === '/mun/') {
    const sub = url.searchParams.get('subdomain');
    const host = ['admin', 'chair', 'team'].includes(sub) ? sub : 'mun';
    return `https://${host}.turon.one/`;
  }
  if (p === '/debat' || p.startsWith('/debat/')) return `https://debat.turon.one${rest('/debat')}${q}`;
  if (p === '/vibe' || p.startsWith('/vibe/')) return `https://vibe.turon.one${rest('/vibe')}${q}`;
  if (p === '/research' || p === '/research/') return 'https://research.turon.one/';
  return `https://mun.turon.one${p}${q}`;
}

// Which projects are launched: site_content row "launch" ({ vibe: 'launched', research: 'sealed' }),
// read with the public key and kept for 30 s per instance, so a switch in the admin is live within
// about a minute. No row, or no answer yet: sealed (a hidden project must not leak). If the database
// doesn't answer, the last known value stays. TURON_LAUNCHED ("vibe,research") overrides it (e2e tests).
const LAUNCH_TTL = 30_000;
let launchCache = null;
async function launchedProjects() {
  const env = typeof process !== 'undefined' ? process.env : {};
  if (env.TURON_LAUNCHED !== undefined) return SEALABLE.filter((p) => env.TURON_LAUNCHED.split(',').includes(p));
  if (launchCache && Date.now() - launchCache.at < LAUNCH_TTL) return launchCache.launched;
  const base = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY;
  if (!base || !key) return [];
  try {
    const res = await fetch(`${base}/rest/v1/site_content?key=eq.launch&select=value`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) throw new Error(`launch: ${res.status}`);
    const value = (await res.json())[0]?.value || {};
    launchCache = { launched: SEALABLE.filter((p) => value[p] === 'launched'), at: Date.now() };
  } catch {
    // Try again in 10 s; until then keep what we knew.
    launchCache = { launched: launchCache ? launchCache.launched : [], at: Date.now() - LAUNCH_TTL + 10_000 };
  }
  return launchCache.launched;
}
// The dates of Turon Research's current round, for the static pages (site.js): they follow
// Admin → Round without a deploy. Public data; {} when there is no round or it can't be read.
let roundCache = null;
async function researchRound() {
  if (roundCache && Date.now() - roundCache.at < LAUNCH_TTL) return roundCache.round;
  const env = typeof process !== 'undefined' ? process.env : {};
  const base = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY;
  if (!base || !key) return {};
  try {
    const res = await fetch(`${base}/rest/v1/program_rounds?project=eq.research&is_current=is.true&select=opens_at,closes_at`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) throw new Error(`round: ${res.status}`);
    roundCache = { round: (await res.json())[0] || {}, at: Date.now() };
  } catch {
    roundCache = { round: roundCache ? roundCache.round : {}, at: Date.now() - LAUNCH_TTL + 10_000 };
  }
  return roundCache.round;
}
/** A static Research page or the round's dates; `path` is what comes after research.turon.one or /research. */
async function researchStatic(path, prefix, request) {
  if (path === '/round.json') {
    return Response.json(await researchRound(), { headers: { 'Cache-Control': 'public, max-age=30' } });
  }
  const page = RESEARCH_PAGE.exec(path);
  if (!page) return null;
  // The pages link to each other relatively, so the address has no slash at the end.
  if (page[2]) return Response.redirect(new URL(`${prefix}/${page[1]}`, request.url), 308);
  return rewrite(`/research/${page[1]}.html`, request);
}
const isLaunched = async (project) => (await launchedProjects()).includes(project);
const SOON_PAGE = '/hub/soon.html';
// App pages of a project on the other production hosts (mun.turon.one/vibe, /research/apply,
// the static copies in dist/vibe/, dist/research/, dist/research-app/). Admin pages stay.
const PROJECT_PATH = /^\/(vibe|research|research-app)(\/|$)/;

// robots.txt and sitemap.xml per subdomain (apps/mun/public/seo/). Without this every app
// subdomain would get TuronMUN's files from dist/. mun. keeps those; turon.one has the hub's;
// a launched research. has its own static ones. admin., chair. and sealed projects get a plain
// robots.txt (their pages say noindex) and no sitemap.
const SEO_FILE = /^\/(robots\.txt|sitemap\.xml)$/;
async function seoFile(host, file) {
  const sub = (/^([a-z]+)\.turon\.one$/i.exec(host) || [])[1]?.toLowerCase();
  const site = sub === 'debate' ? 'debat' : sub;
  if (site === 'debat' || site === 'team') return `/seo/${site}/${file}`;
  if (site === 'vibe' && (await isLaunched('vibe'))) return `/seo/vibe/${file}`;
  if (site === 'research' && (await isLaunched('research'))) return null;
  if (site === 'vibe' || site === 'research' || site === 'admin' || site === 'chair') {
    return file === 'robots.txt' ? '/seo/closed/robots.txt' : 404;
  }
  return null;
}

const rewrite = (path, request) =>
  new Response(null, { headers: { 'x-middleware-rewrite': new URL(path, request.url).toString() } });

const PREVIEW_SHARE_PREFIXES = [
  ['/mun/debat', 'debate'], ['/debat', 'debate'], ['/mun/vibe', 'vibe'], ['/vibe', 'vibe'],
  ['/team', 'team'], ['/mun', 'mun'],
];

function sharePage(host, pathname, preview) {
  let path = pathname.replace(/\/+$/, '') || '/';
  let site = Object.keys(shareSites).find(key => shareSites[key].host === host.toLowerCase());
  if (DEBATE_HOST.test(host)) site = 'debate';
  if (preview) {
    const alias = PREVIEW_SHARE_PREFIXES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
    site = alias?.[1] ?? 'mun';
    if (alias) path = path.slice(alias[0].length) || '/';
  } else if (site === 'mun' && path.startsWith('/vibe/')) {
    site = 'vibe';
    path = path.slice('/vibe'.length);
  }
  if (!site || site === 'hub' || site === 'research' || path === '/') return null;
  // Certificates and service records: /verify/CODE is the same page as /verify.
  if (path.startsWith('/verify/')) path = '/verify';
  const page = sharePages[site].find(entry => entry.path === path);
  return page && { site, file: `/page-meta/${site}-${page.slug}.html` };
}

// /about/ -> /about, /index.html -> /, and the preview-style prefix (/mun, /debat/register) comes off.
// Folders of real files and the sealed projects' paths keep their own rules below.
function mainAddress(pathname, prefix) {
  if (/^\/(?:assets|hub|research|vibe)(?:\/|$)/.test(pathname)) return pathname;
  let path = pathname;
  if (path === prefix || path.startsWith(`${prefix}/`)) path = path.slice(prefix.length);
  path = path.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  return path || '/';
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get('host') || '').split(':')[0];

  // Hub variants and page metadata shells are served through public routes below.
  if (url.pathname.startsWith('/hub/v/') || url.pathname.startsWith('/page-meta/')) {
    return new Response('Not found', { status: 404 });
  }

  if (OLD_HOST.test(host)) return Response.redirect(newHome(url), 308);
  const tm = TURONMUN_HOST.exec(host);
  if (tm) return Response.redirect(fromTuronmun(url, tm[1]), 308);
  const preview = TEST_HOST.test(host);
  const shareAsset = /^\/assets\/share\/([a-z]+)\/[a-z0-9-]+\.(?:png|jpg)$/.exec(url.pathname);
  if (shareAsset) {
    const site = shareAsset[1];
    if (!Object.hasOwn(shareSites, site) || (!preview && shareSites[site].sealed && !(await isLaunched(site)))) {
      return new Response(null, { status: 404 });
    }
    return;
  }
  const oldTeamRoles = /^\/roles\/?$/.test(url.pathname);
  const oldTeamOverride = url.searchParams.get('subdomain') === 'team' &&
    /^\/(?:mun\/?|apply\/?|(?:dashboard|verify|admin)(?:\/.*)?|auth\/callback|reset-password-change)?$/.test(url.pathname);
  if (preview && (oldTeamRoles || oldTeamOverride)) {
    const home = url.pathname === '/' || /^\/mun\/?$/.test(url.pathname);
    url.pathname = home ? '/team' : `/team${url.pathname}`;
    url.searchParams.delete('subdomain');
    return Response.redirect(url, 307);
  }

  if (MUN_HOST.test(host)) {
    const p = url.pathname;
    if (p === '/debat' || p.startsWith('/debat/')) {
      return Response.redirect(`https://debat.turon.one${p.slice('/debat'.length) || '/'}${url.search}`, 308);
    }
    if (p === '/team' || p === '/team/') return Response.redirect('https://team.turon.one/', 308);
  }
  // One address per page on mun. and debat.: Google lists every second address as a duplicate.
  if (MUN_HOST.test(host) || DEBATE_HOST.test(host)) {
    const clean = mainAddress(url.pathname, MUN_HOST.test(host) ? '/mun' : '/debat');
    if (clean !== url.pathname) return Response.redirect(`https://${host}${clean}${url.search}`, 308);
  }

  const seo = SEO_FILE.exec(url.pathname);
  if (seo) {
    const target = await seoFile(host, seo[1]);
    if (target === 404) return new Response('Not found', { status: 404 });
    if (target) return rewrite(target, request);
  }

  const metadata = sharePage(host, url.pathname, preview);
  if (metadata) {
    if (!preview && shareSites[metadata.site].sealed && !(await isLaunched(metadata.site))) {
      return rewrite(SOON_PAGE, request);
    }
    return rewrite(metadata.file, request);
  }
  if (preview && /^\/team(?:\/|$)/.test(url.pathname)) return rewrite(APP_PAGE.team, request);

  // Turon Research: a static site in dist/research/. Its pages link to /research/... paths,
  // which pass straight through; everything else on the host is mapped into that folder.
  if (RESEARCH_HOST.test(host)) {
    if (!(await isLaunched('research'))) return url.pathname.startsWith('/hub/') ? undefined : rewrite(SOON_PAGE, request);
    if (RESEARCH_APP.test(url.pathname)) return rewrite(researchAppPage(url.pathname.split('/')[1]), request);
    // /research/about (the 404 page's links, preview-style addresses) → /about.
    const inner = url.pathname.startsWith('/research/') ? url.pathname.slice('/research'.length) : null;
    if (inner && (RESEARCH_PAGE.test(inner) || RESEARCH_APP.test(inner))) return Response.redirect(new URL(inner + url.search, request.url), 308);
    const page = await researchStatic(inner ?? url.pathname, '', request);
    if (page) return page;
    if (url.pathname.startsWith('/assets/')) return;
    if (url.pathname === '/research' || url.pathname === '/research/') return rewrite('/research/index.html', request);
    if (url.pathname.startsWith('/research/')) return;
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    return rewrite(`/research${path}${url.search}`, request);
  }

  // App pages under /research/ (not on turon.one itself: the hub's strict headers cover it).
  const m = RESEARCH_APP_PATH.exec(url.pathname);
  if (m && (TEST_HOST.test(host) || !HUB_HOST.test(host))) {
    if (m[1] && !preview && !(await isLaunched('research'))) return rewrite(SOON_PAGE, request);
    const app = APP_HOST.exec(host);
    return rewrite(m[1] ? researchAppPage(m[1]) : app ? APP_PAGE[app[1].toLowerCase()] : '/index.html', request);
  }

  if (HUB_HOST.test(host)) {
    const test = preview;
    const go = GO[url.pathname];
    if (go) return Response.redirect(new URL(go[test ? 0 : 1], request.url).toString(), 307);
    if (url.pathname.startsWith('/hub/')) return;
    // Test address: /research/ is the Research site; anything else that isn't the hub goes on to the MUN app.
    if (test && url.pathname === '/research') return Response.redirect(new URL('/research/', request.url).toString(), 308);
    if (test && url.pathname === '/research/') return rewrite('/research/index.html', request);
    if (test && url.pathname.startsWith('/research/')) {
      const page = await researchStatic(url.pathname.slice('/research'.length), '/research', request);
      if (page) return page;
    }
    if (test && url.pathname !== '/' && !HUB_FILES.test(url.pathname)) return;
    let path = url.pathname === '/' ? '/index.html' : url.pathname === '/privacy' ? '/privacy.html' : url.pathname;
    if (path === '/index.html' || path === '/privacy.html') {
      const key = variantKey(await launchedProjects());
      if (key) path = `/v/${key}${path}`;
    }
    return rewrite(`/hub${path}${url.search}`, request);
  }

  if (VIBE_HOST.test(host) && !url.pathname.startsWith('/hub/') && !(await isLaunched('vibe'))) {
    return rewrite(SOON_PAGE, request);
  }

  // A sealed project's pages on mun., debat., team., chair. (not admin., not previews).
  const pm = PROJECT_PATH.exec(url.pathname);
  if (pm && !TEST_HOST.test(host) && !/^admin\./i.test(host)
      && !(await isLaunched(pm[1] === 'vibe' ? 'vibe' : 'research'))) {
    return rewrite(SOON_PAGE, request);
  }

  if (DEBATE_HOST.test(host) && (url.pathname === '/' || url.pathname === '/index.html')) {
    return rewrite('/debat/index.html', request);
  }

  if (VIBE_HOST.test(host) && (url.pathname === '/' || url.pathname === '/index.html')) {
    return rewrite('/vibe/index.html', request);
  }

  const app = APP_HOST.exec(host);
  if (app && (url.pathname === '/' || url.pathname === '/index.html')) {
    return rewrite(APP_PAGE[app[1].toLowerCase()], request);
  }
}
