import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { comingSoon, sharePages, shareSites } from './share-pages.js';

const requireFromApp = createRequire(new URL('../apps/mun/package.json', import.meta.url));
const { Resvg } = requireFromApp('@resvg/resvg-js');

const WIDTH = 1200;
const HEIGHT = 630;
const FONTS = {
  fontFiles: ['scripts/share-assets/Unbounded-Bold.ttf', 'scripts/share-assets/Inter-Semibold.ttf'],
  loadSystemFonts: false,
};

const hubMark = 'apps/hub/assets/favicon.svg';
const munMark = 'apps/mun/public/logos/turonmun-logo-320.png';
const themes = {
  hub: { start: '#101b37', end: '#013399', panel: '#174599', accent: '#ffc14d', mark: hubMark },
  mun: { start: '#10192c', end: '#223c65', panel: '#244477', accent: '#f5c466', mark: munMark },
  debate: { start: '#111d4a', end: '#013399', panel: '#2753a7', accent: '#ffbacf', mark: 'apps/mun/public/debate/podium-reversed.svg' },
  team: { start: '#101b37', end: '#14499f', panel: '#1756b5', accent: '#ffc14d', mark: hubMark },
  vibe: { start: '#161a43', end: '#343776', panel: '#4c4490', accent: '#c6b2ff', mark: 'apps/mun/public/vibe/mark.svg', markBackground: '#e9e1ff' },
  research: { start: '#0b233c', end: '#0d5378', panel: '#146585', accent: '#76dfef', mark: 'apps/research/assets/favicon.svg' },
  admin: { start: '#142040', end: '#223f6d', panel: '#324f82', accent: '#b9d2ff', mark: hubMark },
  chair: { start: '#10192c', end: '#223c65', panel: '#244477', accent: '#f5c466', mark: munMark },
};

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function siteOrigin(site) {
  const configured = process.env[site.env];
  return configured && /^https:\/\//.test(configured) ? new URL(configured).origin : `https://${site.host}`;
}

function markUri(file) {
  const mime = file.endsWith('.svg') ? 'svg+xml' : 'png';
  return `data:image/${mime};base64,${readFileSync(file).toString('base64')}`;
}

function renderCard(theme, siteName, domain, art) {
  const startY = [319, 268, 218][art.lines.length - 1];
  const headline = art.lines.map((line, index) => {
    const size = line.length > 13 ? 60 : 72;
    const colour = index > 0 && index === art.lines.length - 1 ? theme.accent : '#fff';
    return `<text x="72" y="${startY + index * 83}" font-size="${size}" fill="${colour}">${escape(line)}</text>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
    <defs>
      <linearGradient id="back" x2="1" y2="1">
        <stop stop-color="${theme.start}"/><stop offset="1" stop-color="${theme.end}"/>
      </linearGradient>
      <pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse">
        <path d="M34 0H0v34" fill="none" stroke="#fff" stroke-opacity=".13"/>
      </pattern>
    </defs>
    <rect width="1200" height="630" fill="url(#back)"/>
    <path d="M888 0H1200V630H717Z" fill="${theme.panel}" opacity=".32"/>
    <path d="M888 0H1200V630H717Z" fill="url(#grid)"/>
    <g fill="none" stroke="#fff" stroke-opacity=".17">
      <circle cx="953" cy="311" r="188"/><circle cx="953" cy="311" r="216"/>
    </g>
    <circle cx="1135" cy="311" r="6" fill="${theme.accent}"/>
    <circle cx="953" cy="95" r="4" fill="${theme.accent}"/>
    <rect x="808" y="172" width="290" height="282" rx="42" fill="${theme.panel}" stroke="#fff" stroke-opacity=".26"/>
    <rect x="831" y="194" width="244" height="238" rx="30" fill="${theme.markBackground ?? theme.start}"/>
    <image x="875" y="235" width="156" height="156" xlink:href="${markUri(theme.mark)}"/>
    <rect x="72" y="73" width="13" height="13" rx="6.5" fill="${theme.accent}"/>
    <text x="100" y="88" font-family="Inter" font-weight="600" font-size="25" fill="#f4f7fd">${escape(siteName)}</text>
    <path d="M72 130h54" stroke="${theme.accent}" stroke-width="4" stroke-linecap="round"/>
    <g font-family="Unbounded" font-weight="700">${headline}</g>
    <text x="74" y="461" font-family="Inter" font-weight="600" font-size="29" fill="#e0e8f8">${escape(art.caption)}</text>
    <path d="M72 522h1056" stroke="#fff" stroke-opacity=".24"/>
    <text x="74" y="573" font-family="Inter" font-weight="600" font-size="25" fill="${theme.accent}">${escape(domain)}</text>
    <text x="1128" y="573" text-anchor="end" font-family="Inter" font-weight="600" font-size="21" fill="#e0e8f8">Fergana, Uzbekistan</text>
  </svg>`;
  return new Resvg(svg, { font: FONTS }).render().asPng();
}

function writeCard(key, site, origin, page) {
  const png = renderCard(themes[key], site.name, new URL(origin).hostname, page.art);
  const hash = createHash('sha256').update(png).digest('hex').slice(0, 12);
  const path = `/assets/share/${key}/${page.slug}-${hash}.png`;
  const file = `dist${path}`;
  mkdirSync(`dist/assets/share/${key}`, { recursive: true });
  writeFileSync(file, png);
  return { url: `${origin}${path}`, file, alt: `${site.name} — ${page.art.lines.join(' ')}. ${page.art.caption}.` };
}

function headWithCard(html, site, page, canonical, image, managed = []) {
  const data = {
    description: page.description,
    'og:type': 'website',
    'og:site_name': site.name,
    'og:title': page.title,
    'og:description': page.description,
    'og:url': canonical,
    'og:image': image.url,
    'og:image:width': WIDTH,
    'og:image:height': HEIGHT,
    'og:image:alt': image.alt,
    'twitter:card': 'summary_large_image',
    'twitter:title': page.title,
    'twitter:description': page.description,
    'twitter:image': image.url,
    'twitter:image:alt': image.alt,
  };
  const rewritten = html
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(page.title)}</title>`)
    .replace(/[\t ]*<meta\s+(?:name|property)="([^"]+)"[^>]*>\r?\n?/g,
      (tag, name) => Object.hasOwn(data, name) ? '' : tag)
    .replace(/[\t ]*<link\s+rel="canonical"[^>]*>\r?\n?/g, '');
  const tags = Object.entries(data).filter(([, value]) => value != null).map(([key, value]) => {
    const marker = managed.includes(key) ? ' data-rh="true"' : '';
    const attr = key.startsWith('og:') ? 'property' : 'name';
    return `  <meta ${attr}="${key}" content="${escape(value)}"${marker} />`;
  });
  if (canonical) tags.push(`  <link rel="canonical" href="${escape(canonical)}"${managed.includes('canonical') ? ' data-rh="true"' : ''} />`);
  return rewritten.replace('</head>', `${tags.join('\n')}\n</head>`);
}

export function buildShareCards(hubDirectories) {
  const helmetRoutes = ['description', 'canonical', 'og:title', 'og:description', 'og:url'];
  const homes = {};
  mkdirSync('dist/page-meta', { recursive: true });
  for (const [key, site] of Object.entries(shareSites)) {
    const origin = siteOrigin(site);
    const shell = `dist/${site.shell}`;
    const defaultHtml = readFileSync(shell, 'utf8');
    const home = writeCard(key, site, origin, sharePages[key][0]);
    homes[key] = home;

    for (const page of sharePages[key]) {
      const image = page.art && page.path !== '/' ? writeCard(key, site, origin, page) : home;
      const canonical = new URL(page.path, origin).href;
      if (key === 'hub') {
        for (const dir of hubDirectories) {
          const path = `${dir}/${page.path === '/' ? 'index' : 'privacy'}.html`;
          writeFileSync(path, headWithCard(readFileSync(path, 'utf8'), site, page, canonical, image));
        }
      } else if (key === 'research' && page.path === '/apply') {
        const path = 'dist/research-app/index.html';
        writeFileSync(path, headWithCard(readFileSync(path, 'utf8'), site, page, canonical, image, ['description']));
      } else {
        const path = page.path === '/' ? shell : `dist/page-meta/${key}-${page.slug}.html`;
        const managed = key === 'mun'
          ? [...helmetRoutes, 'og:type', 'og:site_name', 'og:image', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']
          : ['debate', 'team'].includes(key) ? helmetRoutes : key === 'research' ? [] : ['description'];
        writeFileSync(path, headWithCard(defaultHtml, site, page, canonical, image, managed));
      }
    }
  }

  const hub = shareSites.hub;
  const soon = writeCard('hub', hub, siteOrigin(hub), comingSoon);
  const soonFile = 'dist/hub/soon.html';
  writeFileSync(soonFile, headWithCard(readFileSync(soonFile, 'utf8'), hub, comingSoon, null, soon));

  // Keep existing embedded image links working, including any saved CMS values.
  for (const [site, legacy] of Object.entries({
    mun: 'og-image.png', debate: 'debate/og-image.png', vibe: 'vibe/og-image.png', research: 'research/assets/og.png',
  })) cpSync(homes[site].file, `dist/${legacy}`);
}
