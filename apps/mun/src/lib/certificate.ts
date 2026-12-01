import { certificateText, verifyUrl, type CertificateRecord } from './certificateText';

/**
 * Draws a certificate on an A4-landscape canvas (2480 × 1754, ~300 dpi at
 * 210 mm): PNG for one person, a print window (one page each) for many. No
 * PDF library: "Save as PDF" in the print dialog covers that.
 *
 * Layout follows what diplomas and the big MUN/course certificates share:
 * issuer and emblem on top, one large name, the achievement, then a footer
 * row of signature · seal · verification (QR, number, issue date, address).
 * A fine-line guilloche border and a faint rosette are the "security print"
 * look; each project uses its own brand colours (PALETTES).
 */

export type CertificateRow = CertificateRecord & {
  certificate_code: string;
  /** When the record was saved, i.e. the end of the event: the issue date. */
  created_at?: string | null;
};

export interface CertificateDesign {
  background_url: string;
  debate_background_url: string;
  signer_name: string;
  signer_title: string;
  signature_url: string;
  logo_url: string;
  site_url: string;
  /** Turon Debate certificates use the debate logo and open on the debate site. */
  debate_logo_url: string;
  debate_site_url: string;
}

interface Palette {
  issuer: string;      // top line and seal text
  primary: string;     // frame, title, QR
  deep: string;        // name
  accent: string;      // fills: seal, ribbon, rules
  accentInk: string;   // accent-coloured text on paper
  onAccent: string;    // text on an accent fill
  paper: string;
  muted: string;
  nameFont: string;    // name and title face
  titleCase: 'upper' | 'title';
}

/** Turon blue #013399 is the shared base; each project brings ONE accent. */
const PALETTES: Record<'mun' | 'debate', Palette> = {
  mun: {
    issuer: 'TURONMUN',
    primary: '#013399', deep: '#001644',
    accent: '#F6A81C', accentInk: '#8A5A00', onAccent: '#001644',
    paper: '#FDFBF5', muted: '#42557E',
    nameFont: '"Cormorant Garamond", Georgia, serif', titleCase: 'title',
  },
  debate: {
    issuer: 'TURON DEBATE',
    primary: '#013399', deep: '#001644',
    accent: '#800032', accentInk: '#800032', onAccent: '#FFFFFF',
    paper: '#FCFCFE', muted: '#42557E',
    nameFont: 'Archivo, Inter, system-ui, sans-serif', titleCase: 'upper',
  },
};

const W = 2480;
const H = 1754;
const SANS = 'Inter, system-ui, sans-serif';
const FONT_CSS: Record<string, string> = {
  mun: 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,500&display=swap',
  debate: 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,600..900&display=swap',
};

/** Loads the project's display face (allowed by the app's CSP: Google Fonts). */
async function loadFonts(project: 'mun' | 'debate') {
  const href = FONT_CSS[project];
  if (!document.querySelector(`link[data-cert-font="${project}"]`)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.certFont = project;
    document.head.appendChild(link);
    await new Promise(r => { link.onload = r; link.onerror = r; setTimeout(r, 4000); });
  }
  const faces = project === 'mun'
    ? ['700 120px "Cormorant Garamond"', '600 90px "Cormorant Garamond"', 'italic 500 50px "Cormorant Garamond"']
    : ['800 semi-expanded 120px Archivo'];
  await Promise.all([...faces, '400 40px Inter', '600 40px Inter', '700 40px Inter'].map(f => document.fonts.load(f).catch(() => null)));
}

const loadImage = (src: string) => new Promise<HTMLImageElement | null>(resolve => {
  if (!src) return resolve(null);
  const img = new Image();
  img.crossOrigin = 'anonymous'; // storage images must not taint the canvas, or it can't be saved
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

/** Sets the largest font size ≤ max at which text fits maxWidth. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, max: number, maxWidth: number) {
  let size = max;
  do { ctx.font = font(size); } while (ctx.measureText(text).width > maxWidth && (size -= 2) > 20);
  return size;
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: (size: number) => string, size: number, color: string, maxWidth = 1800) {
  fit(ctx, s, font, size, maxWidth);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(s, x, y);
}

const sans = (w: number) => (size: number) => `${w} ${size}px ${SANS}`;

/** Issue date in Tashkent, e.g. "20 December 2026". */
function issueDate(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tashkent' });
}

/** Frame: heavy outer rule, a band of crossing sine lines, a fine inner rule. */
function frame(ctx: CanvasRenderingContext2D, p: Palette) {
  const o = 48, i = 112; // outer and inner edges of the band
  ctx.save();
  ctx.beginPath();
  ctx.rect(o, o, W - 2 * o, H - 2 * o);
  ctx.rect(i, i, W - 2 * i, H - 2 * i);
  ctx.clip('evenodd');
  ctx.strokeStyle = p.primary;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1.6;
  const mid = (o + i) / 2, amp = (i - o) / 2 - 6, period = 58;
  const wave = (horizontal: boolean, at: number, len: number, phase: number) => {
    ctx.beginPath();
    for (let t = 0; t <= len; t += 4) {
      const off = amp * Math.sin((t / period) * Math.PI * 2 + phase);
      if (horizontal) (t ? ctx.lineTo(t, at + off) : ctx.moveTo(t, at + off));
      else (t ? ctx.lineTo(at + off, t) : ctx.moveTo(at + off, t));
    }
    ctx.stroke();
  };
  for (let k = 0; k < 6; k++) {
    const ph = (k / 6) * Math.PI * 2;
    wave(true, mid, W, ph);
    wave(true, H - mid, W, ph);
    wave(false, mid, H, ph);
    wave(false, W - mid, H, ph);
  }
  ctx.restore();

  ctx.strokeStyle = p.primary;
  ctx.lineWidth = 10;
  ctx.strokeRect(o, o, W - 2 * o, H - 2 * o);
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
  ctx.strokeStyle = p.primary;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(i + 14, i + 14, W - 2 * (i + 14), H - 2 * (i + 14));
}

/** Faint rosette (a hypotrochoid, as on banknotes) behind the text. */
function rosette(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, alpha: number) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 1.4;
  const R = r, rr = r * 0.62, d = r * 0.5;
  ctx.beginPath();
  for (let t = 0; t <= Math.PI * 2 * 31; t += 0.01) {
    const x = (R - rr) * Math.cos(t) + d * Math.cos(((R - rr) / rr) * t);
    const y = (R - rr) * Math.sin(t) - d * Math.sin(((R - rr) / rr) * t);
    t ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Text set around a circle, centred at the top. */
function circleText(ctx: CanvasRenderingContext2D, s: string, cx: number, cy: number, r: number, font: string, color: string) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = [...s];
  const widths = chars.map(c => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let angle = -Math.PI / 2 - total / r / 2;
  chars.forEach((c, n) => {
    const a = angle + widths[n] / r / 2;
    ctx.save();
    ctx.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(c, 0, 0);
    ctx.restore();
    angle += widths[n] / r;
  });
  ctx.restore();
}

/** Text set along the bottom of a circle, upright and left to right. */
function circleTextBottom(ctx: CanvasRenderingContext2D, s: string, cx: number, cy: number, r: number, font: string, color: string) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = [...s];
  const widths = chars.map(c => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let angle = Math.PI / 2 + total / r / 2;
  chars.forEach((c, n) => {
    const a = angle - widths[n] / r / 2;
    ctx.save();
    ctx.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.rotate(a - Math.PI / 2);
    ctx.fillText(c, 0, 0);
    ctx.restore();
    angle -= widths[n] / r;
  });
  ctx.restore();
}

/** The seal: scalloped rosette, filled with the accent for awards. */
function seal(ctx: CanvasRenderingContext2D, p: Palette, cx: number, cy: number, top: string, bottom: string, filled: boolean, logo: HTMLImageElement | null) {
  const R = 140;
  ctx.save();
  // Scalloped edge.
  ctx.beginPath();
  const points = 60;
  for (let k = 0; k <= points * 2; k++) {
    const a = (k / (points * 2)) * Math.PI * 2;
    const r = k % 2 ? R - 10 : R;
    k ? ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)) : ctx.moveTo(cx + r, cy);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? p.accent : p.paper;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = filled ? p.accent : p.primary;
  ctx.stroke();
  const ink = filled ? p.onAccent : p.primary;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, R - 24, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, R - 74, 0, Math.PI * 2); ctx.stroke();
  ctx.letterSpacing = '4px';
  circleText(ctx, top, cx, cy, R - 49, `700 24px ${SANS}`, ink);
  ctx.letterSpacing = '2px';
  circleTextBottom(ctx, bottom, cx, cy, R - 49, `600 19px ${SANS}`, ink);
  ctx.letterSpacing = '0px';
  // Centre: the project mark on a primary disc.
  ctx.fillStyle = p.primary;
  ctx.beginPath(); ctx.arc(cx, cy, R - 82, 0, Math.PI * 2); ctx.fill();
  if (logo) {
    const h = 86, w = (logo.width / logo.height) * h;
    ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h);
  }
  ctx.restore();
}

/** Award ribbon: a banner with notched ends behind the award name. */
function ribbon(ctx: CanvasRenderingContext2D, p: Palette, label: string, cy: number) {
  ctx.font = `700 58px ${SANS}`;
  const w = Math.min(ctx.measureText(label).width + 160, 1500), h = 96, x = W / 2 - w / 2, y = cy - h / 2, n = 30;
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.moveTo(x - n, y); ctx.lineTo(x + w + n, y); ctx.lineTo(x + w, cy); ctx.lineTo(x + w + n, y + h);
  ctx.lineTo(x - n, y + h); ctx.lineTo(x, cy); ctx.closePath();
  ctx.fill();
  ctx.textBaseline = 'middle';
  text(ctx, label, W / 2, cy + 2, sans(700), 58, p.onAccent, w - 80);
  ctx.textBaseline = 'alphabetic';
}

/** A short rule with a diamond in the middle. */
function divider(ctx: CanvasRenderingContext2D, p: Palette, y: number) {
  ctx.fillStyle = p.accent;
  ctx.fillRect(W / 2 - 330, y - 1.5, 290, 3);
  ctx.fillRect(W / 2 + 40, y - 1.5, 290, 3);
  ctx.save();
  ctx.translate(W / 2, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-11, -11, 22, 22);
  ctx.restore();
}

export async function renderCertificate(row: CertificateRow, design: CertificateDesign): Promise<HTMLCanvasElement> {
  const t = certificateText(row);
  const project = t.isDebate ? 'debate' : 'mun';
  const p = PALETTES[project];
  const custom = t.isDebate ? design.debate_background_url : design.background_url;

  await loadFonts(project);
  const QRCode = (await import('qrcode')).default;
  const url = verifyUrl(t.isDebate ? design.debate_site_url : design.site_url, row.certificate_code);
  const [background, logo, signature, qr] = await Promise.all([
    loadImage(custom),
    loadImage(t.isDebate ? design.debate_logo_url : design.logo_url),
    loadImage(design.signature_url),
    loadImage(await QRCode.toDataURL(url, { margin: 0, width: 300, errorCorrectionLevel: 'M', color: { dark: p.primary, light: '#ffffff00' } })),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.textBaseline = 'alphabetic';

  if (background) {
    // An uploaded design brings its own border, logos and seals.
    ctx.drawImage(background, 0, 0, W, H);
  } else {
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);
    rosette(ctx, W / 2, 900, 560, p.primary, 0.05);
    frame(ctx, p);
    // Emblem: the project mark on a primary disc with an accent ring.
    ctx.fillStyle = p.accent;
    ctx.beginPath(); ctx.arc(W / 2, 285, 100, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.primary;
    ctx.beginPath(); ctx.arc(W / 2, 285, 90, 0, Math.PI * 2); ctx.fill();
    if (logo) {
      const h = t.isDebate ? 112 : 128, w = (logo.width / logo.height) * h;
      ctx.drawImage(logo, W / 2 - w / 2, 285 - h / 2, w, h);
    }
  }

  // Issuer line.
  ctx.letterSpacing = '14px';
  text(ctx, `${p.issuer}  ·  FERGANA, UZBEKISTAN`, W / 2, 450, sans(600), 30, p.primary);
  ctx.letterSpacing = '0px';

  // Title.
  if (p.titleCase === 'upper') {
    ctx.letterSpacing = '6px';
    text(ctx, t.title.toUpperCase(), W / 2, 570, s => `800 semi-expanded ${s}px ${p.nameFont}`, 84, p.primary);
    ctx.letterSpacing = '0px';
  } else {
    text(ctx, t.title, W / 2, 572, s => `600 ${s}px ${p.nameFont}`, 104, p.primary);
  }
  text(ctx, t.isDebate ? 'is awarded to' : 'is proudly presented to', W / 2, 655,
    t.isDebate ? sans(400) : (s => `italic 500 ${s}px ${p.nameFont}`), t.isDebate ? 38 : 50, p.muted);

  // Name.
  if (t.isDebate) {
    text(ctx, t.name, W / 2, 815, s => `800 semi-expanded ${s}px ${p.nameFont}`, 136, p.deep, 1800);
  } else {
    text(ctx, t.name, W / 2, 820, s => `700 ${s}px ${p.nameFont}`, 168, p.deep, 1800);
  }
  divider(ctx, p, 880);

  // What they did.
  text(ctx, t.body, W / 2, 970, sans(400), 48, '#1F2937');
  text(ctx, t.event, W / 2, 1040, sans(600), 48, '#1F2937');
  if (t.award) ribbon(ctx, p, t.award, 1150);

  // Footer row: signature · seal · verification.
  const sx = 600, fy = 1440;
  if (signature) {
    const k = Math.min(500 / signature.width, 140 / signature.height);
    const w = signature.width * k, h = signature.height * k;
    ctx.drawImage(signature, sx - w / 2, fy - 6 - h, w, h);
  }
  ctx.fillStyle = p.primary;
  ctx.fillRect(sx - 250, fy, 500, 3);
  ctx.textAlign = 'center';
  let ly = fy + 50;
  if (design.signer_name) { text(ctx, design.signer_name, sx, ly, sans(600), 36, p.deep, 520); ly += 44; }
  if (design.signer_title) text(ctx, design.signer_title, sx, ly, sans(400), 32, p.muted, 520);

  const date = issueDate(row.created_at);
  if (!background) {
    const sealTop = p.issuer;
    seal(ctx, p, W / 2, 1385, sealTop, date ? date.toUpperCase() : 'CERTIFIED', !!t.award, logo);
  }

  const qx = W - 600;
  if (qr) ctx.drawImage(qr, qx - 110, 1250, 220, 220);
  text(ctx, `No. ${row.certificate_code}`, qx, 1515, sans(700), 30, p.deep, 520);
  if (date) text(ctx, `Issued ${date}`, qx, 1553, sans(400), 26, p.muted, 520);

  // Verification address along the bottom, inside the frame.
  ctx.letterSpacing = '2px';
  text(ctx, `Scan the code or visit ${url.replace(/^https?:\/\//, '')} to view this certificate`, W / 2, 1596, sans(400), 24, p.muted, 1900);
  ctx.letterSpacing = '0px';

  return canvas;
}

export const certificateFileName = (row: CertificateRow) =>
  `${certificateText(row).isDebate ? 'Turon Debate' : 'TuronMUN'} certificate - ${row.full_name.trim()} - ${row.event}`.replace(/[\\/:*?"<>|]+/g, '-') + '.png';

export async function downloadCertificate(row: CertificateRow, design: CertificateDesign, canvas?: HTMLCanvasElement) {
  canvas ??= await renderCertificate(row, design);
  const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not create the image');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = certificateFileName(row);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/**
 * Opens a print window with one certificate per A4-landscape page. Call
 * `openPrintWindow()` straight from the click (popup blockers), then this.
 */
export const openPrintWindow = () => window.open('', '_blank');

export async function printCertificates(win: Window, rows: CertificateRow[], design: CertificateDesign, onProgress?: (done: number) => void) {
  const doc = win.document;
  doc.title = 'TuronMUN certificates';
  doc.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Preparing certificates…</p>';
  const pages: string[] = [];
  for (const [i, row] of rows.entries()) {
    const canvas = await renderCertificate(row, design);
    pages.push(canvas.toDataURL('image/jpeg', 0.92));
    onProgress?.(i + 1);
  }
  const style = doc.createElement('style');
  style.textContent = '@page{size:A4 landscape;margin:0}html,body{margin:0}img{display:block;width:100vw;height:auto;page-break-after:always}';
  doc.head.appendChild(style);
  doc.body.innerHTML = '';
  for (const src of pages) {
    const img = doc.createElement('img');
    img.src = src;
    doc.body.appendChild(img);
  }
  await Promise.all([...doc.images].map(img => img.decode().catch(() => null)));
  win.focus();
  win.print();
}
