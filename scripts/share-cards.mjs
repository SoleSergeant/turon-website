import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { comingSoon, sharePages, shareSites } from './share-pages.js';

const requireFromApp = createRequire(new URL('../apps/mun/package.json', import.meta.url));
const { Resvg } = requireFromApp('@resvg/resvg-js');
const jpeg = requireFromApp('jpeg-js');

const WIDTH = 1200;
const HEIGHT = 630;
const FONTS = {
  fontFiles: ['scripts/share-assets/Unbounded-Bold.ttf', 'scripts/share-assets/Inter-Semibold.ttf'],
  loadSystemFonts: false,
};

const hubMark = 'apps/hub/assets/favicon.svg';
const munMark = 'apps/mun/public/logos/turonmun-logo-320.png';
const hubCover = 'apps/hub/assets/img/og.jpg';
const blue = '#013399';
const white = '#FFFFFF';
const munPhotos = {
  home: 'apps/mun/public/images/hero-828.jpg',
  register: 'apps/mun/public/images/gallery/mun-action-1.jpg',
  delegate: 'apps/mun/public/images/gallery/mun-action-4.jpg',
  chair: 'apps/mun/public/images/gallery/mun-action-3.jpg',
  volunteer: 'apps/mun/public/images/gallery/mun-action-2.jpg',
  'season-1': 'apps/mun/public/seasons/season 1/1.jpg',
  'season-2': 'apps/mun/public/seasons/season 2/1.jpg',
  'season-3': 'apps/mun/public/seasons/season 3/1.jpg',
  'season-4': 'apps/mun/public/seasons/Season 4/1.jpg',
  'season-5': 'apps/mun/public/seasons/Season 5/1.jpg',
  'season-6': 'apps/mun/public/seasons/season 6/1.JPG',
  'season-7': 'apps/mun/public/seasons/season 7/1.jpg',
  'season-camu': 'apps/mun/public/seasons/Turonxcamu/1.jpg',
};

const posterThemes = {
  hub: { background: blue, ink: white, mark: hubMark },
  team: { background: '#EAF1FF', ink: blue, mark: hubMark },
  vibe: { background: '#EBE3FF', ink: '#331B57', mark: 'apps/mun/public/vibe/mark.svg' },
  research: { background: '#DDF7FA', ink: '#003C58', mark: 'apps/research/assets/favicon.svg' },
  admin: { background: blue, ink: white, mark: hubMark },
  chair: { background: '#142640', ink: white, mark: munMark },
};

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function siteOrigin(site) {
  const configured = process.env[site.env];
  return configured && /^https:\/\//.test(configured) ? new URL(configured).origin : `https://${site.host}`;
}

function imageUri(file) {
  const mime = { svg: 'svg+xml', png: 'png', jpg: 'jpeg' }[file.split('.').at(-1).toLowerCase()];
  return `data:image/${mime};base64,${readFileSync(file).toString('base64')}`;
}

/** Flat artwork is small as a PNG; a photo needs JPEG, or it weighs 1 MB and some apps skip it. */
function render(content, photo = false) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
    width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">${content}</svg>`;
  const image = new Resvg(svg, { font: FONTS }).render();
  return photo ? jpeg.encode({ data: image.pixels, width: image.width, height: image.height }, 82).data : image.asPng();
}

function picture(file, x, y, width, height, fit = 'xMidYMid meet') {
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="${fit}" xlink:href="${imageUri(file)}"/>`;
}

function label(value, x, y, size, color, display = false) {
  return `<text x="${x}" y="${y}" font-family="${display ? 'Unbounded' : 'Inter'}"
    font-weight="${display ? 700 : 600}" font-size="${size}" fill="${color}">${escape(value)}</text>`;
}

function renderCard(key, siteName, page) {
  const { lines, caption } = page.art;
  if (key === 'mun') {
    // A conference photograph with a solid caption strip keeps faces and type legible.
    return render(`
      <rect width="1200" height="630" fill="#142640"/>
      ${picture(munPhotos[page.slug], 0, 0, 1200, 382, page.slug === 'chair' ? 'xMidYMin slice' : 'xMidYMid slice')}
      ${label(lines.join(' '), 55, 497, 78, white, true)}
      ${label(caption, 59, 570, 34, white)}
    `, true);
  }

  if (key === 'debate') {
    const home = page.slug === 'home';
    const ink = home ? white : blue;
    const mark = home ? 'podium-reversed.svg' : 'podium.svg';
    return render(`
      <rect width="1200" height="630" fill="${home ? blue : white}"/>
      ${picture('apps/mun/public/debate/' + mark, 822, 98, 318, 434)}
      ${label(home ? 'Fergana, Uzbekistan' : siteName, 64, 96, 35, ink)}
      ${lines.map((line, i) => label(line, 58, 305 + i * 110, home ? 112 : 87, ink, true)).join('')}
      ${label(caption, 64, 548, 34, ink)}
    `);
  }

  const { background, ink, mark } = posterThemes[key];
  const longest = Math.max(...lines.map(line => line.length));
  const size = longest > 12 ? 84 : 100;
  // Give the title the full width and keep the project signature in its own corner.
  return render(`
    <rect width="1200" height="630" fill="${background}"/>
    ${picture(mark, 1006, 52, 132, 132)}
    ${label(siteName, 60, 99, 34, ink)}
    ${lines.map((line, i) => label(line, 54, 402 - (lines.length - 1 - i) * 110, size, ink, true)).join('')}
    ${label(caption, 60, 550, 34, ink)}
  `);
}

function writeCard(key, site, origin, page) {
  const originalHubCover = key === 'hub' && page.slug === 'home';
  const bytes = originalHubCover ? readFileSync(hubCover) : renderCard(key, site.name, page);
  const type = originalHubCover || key === 'mun' ? 'jpg' : 'png';
  const alt = originalHubCover
    ? 'Turon — ecosystem for you(th). TuronMUN delegates seated behind country flags in Fergana.'
    : [page.art.lines.join(' '), page.art.caption].map(text => text.replace(/[.!?]$/, '')).join('. ') + '.';
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const path = `/assets/share/${key}/${page.slug}-${hash}.${type}`;
  const file = `dist${path}`;
  mkdirSync(`dist/assets/share/${key}`, { recursive: true });
  writeFileSync(file, bytes);
  return { url: `${origin}${path}`, file, alt };
}

function headWithCard(html, site, page, canonical, image, managed = []) {
  const shareTitle = page.shareTitle ?? page.title;
  const data = {
    author: site.name,
    description: page.description,
    'og:type': 'website',
    'og:site_name': site.name,
    'og:title': shareTitle,
    'og:description': page.description,
    'og:url': canonical,
    'og:image': image.url,
    'og:image:width': WIDTH,
    'og:image:height': HEIGHT,
    'og:image:alt': image.alt,
    'twitter:card': 'summary_large_image',
    'twitter:title': shareTitle,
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
  const researchApp = readFileSync('dist/research-app/index.html', 'utf8');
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
      } else if (key === 'research' && page.path !== '/') {
        // Written in place: static pages in dist/research/, app pages from the app's own HTML.
        const inApp = ['apply', 'me', 'help', 'parent', 'group'].includes(page.slug);
        const path = inApp ? `dist/research-app/${page.slug === 'apply' ? 'index' : page.slug}.html` : `dist/research/${page.slug}.html`;
        let html = inApp ? researchApp : readFileSync(path, 'utf8');
        if (['me', 'parent', 'group'].includes(page.slug)) html = html.replace('</head>', '  <meta name="robots" content="noindex" data-rh="true" />\n</head>');
        writeFileSync(path, headWithCard(html, site, page, canonical, image));
      } else {
        const path = page.path === '/' ? shell : `dist/page-meta/${key}-${page.slug}.html`;
        const managed = ['mun', 'chair'].includes(key)
          ? [...helmetRoutes, 'og:type', 'og:site_name', 'og:image', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']
          : ['debate', 'team'].includes(key) ? helmetRoutes : key === 'research' ? [] : ['description'];
        // A certificate or service record is a private address: no page of its own for search engines.
        // data-rh: the page's own noindex replaces it. 'fixed' pages set none, so theirs has to stay.
        const robots = `  <meta name="robots" content="noindex"${page.noindex === 'fixed' ? '' : ' data-rh="true"'} />\n</head>`;
        const html = page.noindex ? defaultHtml.replace('</head>', robots) : defaultHtml;
        writeFileSync(path, headWithCard(html, site, page, page.noindex ? null : canonical, image, managed));
        // Every other address on this host (vercel.json): it must not claim to be the home page.
        if (page.path === '/') writeFileSync(`dist/page-meta/${key}-other.html`, headWithCard(defaultHtml, site, page, null, image, managed));
      }
    }
  }

  // The media team's tasks: the team's cover, their own name.
  const tasks = 'dist/tasks-app/index.html';
  const tasksPage = { title: 'Turon Tasks', description: 'Tasks for the Turon media team.' };
  writeFileSync(tasks, headWithCard(readFileSync(tasks, 'utf8'), shareSites.team, tasksPage, null, homes.team, helmetRoutes));

  const hub = shareSites.hub;
  const soon = writeCard('hub', hub, siteOrigin(hub), comingSoon);
  const soonFile = 'dist/hub/soon.html';
  writeFileSync(soonFile, headWithCard(readFileSync(soonFile, 'utf8'), hub, comingSoon, null, soon));

  // Keep existing embedded image links working, including any saved CMS values.
  for (const [site, legacy] of Object.entries({
    mun: 'og-image.png', debate: 'debate/og-image.png', vibe: 'vibe/og-image.png', research: 'research/assets/og.png',
  })) {
    const { file } = homes[site];
    // These addresses end in .png, so a photo cover is saved as a real PNG there.
    if (file.endsWith('.png')) cpSync(file, `dist/${legacy}`);
    else writeFileSync(`dist/${legacy}`, render(`<image width="${WIDTH}" height="${HEIGHT}" xlink:href="${imageUri(file)}"/>`));
  }
}
