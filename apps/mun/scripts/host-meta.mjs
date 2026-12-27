// Runs after `vite build` (after site-meta): writes a copy of the app page for
// each subdomain that isn't TuronMUN's public site, with that site's own title,
// link-preview tags and favicon. Link previews (Telegram, Instagram) and the
// browser tab before the app starts read these, so team., admin. and chair.
// no longer show the TuronMUN card. vercel.json serves each file for its host.
//   dist/team-app/index.html   team.turon.one   (Turon Team)
//   dist/tasks-app/index.html  team.turon.one/tasks (Turon Tasks, installable, noindex)
//   dist/admin-app/index.html  admin.turon.one  (Turon Admin, noindex)
//   dist/chair-app/index.html  chair.turon.one  (TuronMUN chairs, noindex)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const clean = (v, d) => (v && /^https:\/\//.test(v) ? v.replace(/\/+$/, '') : d);
const SITE = clean(process.env.VITE_SITE_URL, 'https://mun.turon.one');
const HUB = clean(process.env.VITE_HUB_URL, 'https://turon.one');
const TEAM = clean(process.env.VITE_TEAM_URL, 'https://team.turon.one');
const ADMIN = clean(process.env.VITE_ADMIN_URL, 'https://admin.turon.one');
const CHAIR = clean(process.env.VITE_CHAIR_URL, 'https://chair.turon.one');

const HUB_ICONS = '<link rel="icon" type="image/svg+xml" href="/hub/assets/favicon.svg" />';
const HUB_TOUCH = '<link rel="apple-touch-icon" href="/hub/assets/apple-touch-icon.png" />';

// An app for the Home Screen. viewport-fit=cover: the bottom bar needs the iPhone's safe-area sizes.
const installable = (name) => `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-title" content="${name}" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />`;

const PAGES = [
  {
    dir: 'team-app',
    siteName: 'Turon Team',
    title: 'Turon Team',
    description: 'The students behind TuronMUN, Turon Debate and the other Turon projects, and how to join them.',
    url: `${TEAM}/`,
    // The team page's own address, so the card names team.turon.one.
    image: `${TEAM}/hub/assets/img/og.jpg?v=3`,
    icon: HUB_ICONS, touch: HUB_TOUCH, theme: '#013399', manifest: '/icons/team.webmanifest',
  },
  {
    dir: 'tasks-app',
    siteName: 'Turon Team',
    title: 'Turon Tasks',
    description: 'Tasks for the Turon media team.',
    url: `${TEAM}/tasks`,
    image: `${TEAM}/hub/assets/img/og.jpg?v=3`,
    icon: HUB_ICONS, theme: '#013399', noindex: true,
    touch: '<link rel="apple-touch-icon" href="/icons/tasks/icon-180.png" />',
    manifest: '/tasks.webmanifest',
    viewport: installable('Turon Tasks'),
  },
  {
    dir: 'admin-app',
    siteName: 'Turon Admin',
    title: 'Turon Admin',
    description: 'Admin panel for the Turon projects.',
    url: `${ADMIN}/`,
    image: `${ADMIN}/hub/assets/img/og.jpg?v=3`,
    icon: HUB_ICONS, theme: '#013399', noindex: true,
    // Installs as an app ("Turon Admin", see public/admin.webmanifest and pages/admin/PhoneApp.tsx).
    touch: '<link rel="apple-touch-icon" href="/icons/admin/icon-180.png" />',
    manifest: '/admin.webmanifest',
    viewport: installable('Turon Admin'),
  },
  {
    dir: 'chair-app',
    siteName: 'TuronMUN',
    title: 'Chairs · TuronMUN',
    description: 'Sign in to chair your TuronMUN committee: roll call, speakers and motions.',
    url: `${CHAIR}/`,
    image: `${SITE}/og-image.png?v=2`,
    noindex: true, manifest: '/icons/chair.webmanifest',
  },
];

const base = readFileSync('dist/index.html', 'utf8');

for (const p of PAGES) {
  let html = base;
  const set = (pattern, replacement) => {
    if (!pattern.test(html)) throw new Error(`host-meta (${p.dir}): tag not found: ${pattern}`);
    html = html.replace(pattern, replacement);
  };
  set(/<title>[\s\S]*?<\/title>/, `<title>${p.title}</title>`);
  set(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${p.description}"`);
  set(/<meta name="author" content="[^"]*"/, `<meta name="author" content="${p.siteName}"`);
  set(/<meta property="og:site_name" content="[^"]*"/, `<meta property="og:site_name" content="${p.siteName}"`);
  set(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${p.title}"`);
  set(/<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${p.description}"`);
  set(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${p.url}"`);
  set(/<meta property="og:image" content="[^"]*"/, `<meta property="og:image" content="${p.image}"`);
  set(/<meta name="twitter:image" content="[^"]*"/, `<meta name="twitter:image" content="${p.image}"`);
  if (p.icon) set(/<link rel="icon"[^>]*>/, p.icon);
  if (p.touch) set(/<link rel="apple-touch-icon"[^>]*>/, p.touch);
  if (p.theme) set(/<meta name="theme-color" content="[^"]*"/, `<meta name="theme-color" content="${p.theme}"`);
  if (p.manifest) set(/<link rel="manifest"[^>]*>/, `<link rel="manifest" href="${p.manifest}" />`);
  if (p.viewport) set(/<meta name="viewport"[^>]*>/, p.viewport);
  // data-rh: the page's own noindex replaces it (the chair pages don't set one).
  if (p.noindex) set(/<meta name="viewport"[^>]*>/, (m) => `${m}\n  <meta name="robots" content="noindex"${p.dir === 'chair-app' ? '' : ' data-rh="true"'} />`);
  mkdirSync(`dist/${p.dir}`, { recursive: true });
  writeFileSync(`dist/${p.dir}/index.html`, html);
}
console.log(`host-meta: wrote ${PAGES.map((p) => `dist/${p.dir}/index.html`).join(', ')}`);
