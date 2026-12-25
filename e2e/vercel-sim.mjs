// Local stand-in for Vercel, used by the end-to-end tests (e2e/*.test.mjs).
// It serves dist/ the way the turon-website project does in production:
//   1. middleware.js (redirects and x-middleware-rewrite),
//   2. a file from dist/ (directory -> index.html),
//   3. the vercel.json rewrites, in order,
//   4. the vercel.json headers that match the original path and host.
// It also proxies the host api.turon.test to the local Supabase (127.0.0.1:54321),
// so pages on https:// can reach it without mixed-content blocks.
//
// Usage: node e2e/vercel-sim.mjs [port]   (HTTPS with a throwaway self-signed certificate)
// Browsers reach it with --host-resolver-rules="MAP * 127.0.0.1:<port>".
import https from 'node:https';
import net from 'node:net';
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SUPABASE = new URL(process.env.SUPABASE_LOCAL || 'http://127.0.0.1:54321');
const API_HOST = 'api.turon.test';

const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
// Which projects count as launched (middleware.js reads it instead of the database). Both, unless a
// test sets it: routing.test.mjs checks the sealed state too.
process.env.TURON_LAUNCHED ??= 'vibe,research';
// The middleware reads the Research round's dates with the public key (same one as in build.sh).
process.env.VITE_SUPABASE_URL ??= SUPABASE.origin;
process.env.VITE_SUPABASE_ANON_KEY ??= 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const { default: middleware } = await import(pathToFileURL(join(ROOT, 'middleware.js')).href);

// vercel.json sources here are regex-style path patterns; match them on the whole path.
const pathRe = (source) => new RegExp('^' + source + '$');
const hostOk = (rule, host) => {
  const full = (v) => new RegExp('^(?:' + v + ')$', 'i').test(host);
  for (const c of rule.has || []) if (c.type === 'host' && !full(c.value)) return false;
  for (const c of rule.missing || []) if (c.type === 'host' && full(c.value)) return false;
  return true;
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

function fileFor(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  if (p.includes('..')) return null;
  let f = join(DIST, p);
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  return existsSync(f) && statSync(f).isFile() ? f : null;
}

// Resolve a request the way Vercel would. Returns { status, headers, file?, location? }.
export async function resolve(host, rawUrl) {
  const url = new URL(rawUrl, `https://${host}`);
  const headers = {};
  for (const rule of vercel.headers) {
    if (pathRe(rule.source).test(url.pathname) && hostOk(rule, host)) {
      for (const h of rule.headers) headers[h.key.toLowerCase()] = h.value;
    }
  }
  // The test build talks to the local Supabase through api.turon.test (build.sh), so the
  // enforced CSP has to allow that host where production allows the live project.
  if (headers['content-security-policy']) {
    headers['content-security-policy'] = headers['content-security-policy']
      .replaceAll('acqfxuvnhmmgblkmcpnh.supabase.co', API_HOST);
  }
  const res = await middleware(new Request(url, { headers: { host } }));
  if (res && res.status >= 300 && res.status < 400 && res.headers.get('location')) {
    return { status: res.status, headers, location: res.headers.get('location') };
  }
  // A response of the middleware's own (e.g. 404 for /hub/v/...).
  if (res && res.status >= 400) return { status: res.status, headers };
  const rw = res && res.headers.get('x-middleware-rewrite');
  // … or a 200 with its own content (/research/round.json).
  if (res && !rw && res.body) {
    return { status: res.status, headers: { ...headers, ...Object.fromEntries(res.headers) }, body: await res.text() };
  }
  let path = rw ? new URL(rw).pathname : url.pathname;
  let file = fileFor(path);
  if (!file) {
    for (const r of vercel.rewrites) {
      const m = pathRe(r.source).exec(path);
      if (m && hostOk(r, host)) { file = fileFor(r.destination); path = r.destination; break; }
    }
  }
  // Like Vercel: a rewrite always answers 200 (even to a 404 page); only a path with no file
  // and no rewrite gets the root 404.html with status 404.
  if (!file) {
    const root404 = fileFor('/404.html');
    return root404 ? { status: 404, headers, file: root404 } : { status: 404, headers };
  }
  return { status: 200, headers, file };
}

function proxySupabase(req, res) {
  const opts = {
    host: SUPABASE.hostname, port: SUPABASE.port, method: req.method, path: req.url,
    headers: { ...req.headers, host: `${SUPABASE.hostname}:${SUPABASE.port}` },
  };
  const up = http.request(opts, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}

function cert() {
  const dir = join(ROOT, 'e2e', '.cert');
  const key = join(dir, 'key.pem'), crt = join(dir, 'cert.pem');
  if (!existsSync(crt)) {
    mkdirSync(dir, { recursive: true });
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=turon-e2e',
      '-keyout', key, '-out', crt], { stdio: 'ignore' });
  }
  return { key: readFileSync(key), cert: readFileSync(crt) };
}

export function start(port = 8443) {
  const server = https.createServer(cert(), async (req, res) => {
    res.setHeader('x-e2e-local', '1'); // the tests refuse any page without this mark
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    if (host === API_HOST) return proxySupabase(req, res);
    // Vercel serves its own analytics scripts under /_vercel/; locally they are empty.
    if (req.url.startsWith('/_vercel/')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(''); }
    try {
      const r = await resolve(host, req.url);
      if (r.location) { res.writeHead(r.status, { ...r.headers, location: r.location }); return res.end(); }
      if (r.body !== undefined) { res.writeHead(r.status, r.headers); return res.end(r.body); }
      if (!r.file) { res.writeHead(404, r.headers); return res.end('Not found'); }
      res.writeHead(r.status, { 'content-type': TYPES[extname(r.file)] || 'application/octet-stream', ...r.headers });
      res.end(readFileSync(r.file));
    } catch (e) {
      res.writeHead(500); res.end(String(e && e.stack || e));
    }
  });
  // Realtime: WebSocket upgrades to api.turon.test go straight through to the local Supabase.
  server.on('upgrade', (req, socket, head) => {
    const host = (req.headers.host || '').split(':')[0].toLowerCase();
    if (host !== API_HOST) return socket.destroy();
    const up = net.connect(Number(SUPABASE.port), SUPABASE.hostname, () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (const [k, v] of Object.entries({ ...req.headers, host: `${SUPABASE.hostname}:${SUPABASE.port}` })) lines.push(`${k}: ${v}`);
      up.write(lines.join('\r\n') + '\r\n\r\n');
      if (head?.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] || 8443);
  await start(port);
  console.log(`vercel-sim: https://127.0.0.1:${port} (map hosts with --host-resolver-rules)`);
}
