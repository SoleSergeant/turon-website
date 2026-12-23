// Browser helpers for the end-to-end tests: real turon.one host names, served locally.
// Chromium maps the hosts to e2e/vercel-sim.mjs, which serves dist/ and proxies
// https://api.turon.test to the local Supabase. Nothing goes to the real sites.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../vercel-sim.mjs';
import { anon, PASSWORD } from './db.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node-tools/node_modules/playwright'); }

export const PORT = Number(process.env.E2E_PORT || 8443);
export const SHOTS = join(HERE, '../.state/shots');
mkdirSync(SHOTS, { recursive: true });

const HOSTS = ['turon.one', 'www.turon.one', 'mun.turon.one', 'admin.turon.one', 'chair.turon.one', 'debat.turon.one',
  'vibe.turon.one', 'research.turon.one', 'team.turon.one', 'api.turon.test', 'turon-website-git-test.vercel.app'];

const OPTIONS = {
  env: { ...process.env, HTTPS_PROXY: '', HTTP_PROXY: '', https_proxy: '', http_proxy: '', ALL_PROXY: '', all_proxy: '' },
  // No proxy: the mapped hosts must reach the local server, never the real sites.
  proxy: undefined,
  // Service workers ignore Playwright's ignoreHTTPSErrors; this flag covers them (self-signed certificate).
  args: ['--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=${HOSTS.map((h) => `MAP ${h} 127.0.0.1:${PORT}`).join(',')}`],
};

let server, browser, full;
export async function launch() {
  if (!server) server = await start(PORT);
  if (!browser) {
    browser = await pw.chromium.launch(OPTIONS);
  }
  return browser;
}
export async function close() {
  if (browser) await browser.close();
  if (full) await full.close();
  if (server) await new Promise((ok) => server.close(ok));
  browser = full = server = undefined;
}

// A fresh context with problem tracking. ctx.problems collects console errors,
// page errors and failed API calls (4xx/5xx from Supabase) for the assertions.
export async function context(opts = {}) {
  const b = await launch();
  const ctx = await b.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block', ...opts });
  ctx.problems = [];
  // Third-party requests (Google Fonts, turonmun.com photos) never leave the machine.
  await ctx.route((url) => !HOSTS.includes(url.hostname), (route) => route.abort());
  ctx.on('page', (p) => watch(ctx, p));
  return ctx;
}

// The full Chromium (new headless), for what the small build can't do: showing notifications.
export async function fullChromium(opts = {}) {
  await launch();
  full ??= await pw.chromium.launch({ ...OPTIONS, channel: 'chromium' });
  return full.newContext({ ignoreHTTPSErrors: true, ...opts });
}

const IGNORE = [
  /realtime\/v1/, // the local stack runs without Realtime
  /net::ERR_FAILED/, /ERR_NAME_NOT_RESOLVED/, /fonts\.(googleapis|gstatic)/, /turonmun\.com/,
  /Failed to load resource: net::ERR_FAILED/,
  /WebSocket connection/,
  /Download the React DevTools/,
  /'serviceWorker' property.*sandboxed/, // Playwright's own blocker, inside the email preview (which allows no scripts)
];
function watch(ctx, page) {
  const add = (kind, text) => { if (!IGNORE.some((r) => r.test(text))) ctx.problems.push(`${kind}: ${text}`.slice(0, 500)); };
  page.on('console', (m) => { if (m.type() === 'error') add('console', m.text()); });
  page.on('pageerror', (e) => add('pageerror', e.message));
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (HOSTS.includes(u.hostname) && !r.headers()['x-e2e-local']) {
      console.error(`NOT LOCAL: ${r.url()} did not come from e2e/vercel-sim.mjs. Stopping so nothing touches the real site.`);
      process.exit(2);
    }
    if (u.hostname === 'api.turon.test' && r.status() >= 400 && !u.pathname.startsWith('/realtime')) {
      let body = '';
      try { body = (await r.text()).slice(0, 300); } catch { /* ignore */ }
      add('api', `${r.status()} ${r.request().method()} ${u.pathname}${u.search.slice(0, 120)} ${body}`);
    }
  });
}

// Signed-in page for `email` on `origin`, by putting a real session into localStorage
// the way supabase-js stores it (key sb-<first host label>-auth-token = sb-api-auth-token).
const tokens = {};
// The two-step set-up offered to owners and leads is skipped, as after "Not now"
// (it has its own test in shared.ui.test.mjs).
export async function signedIn(ctx, email, origin) {
  await ctx.addInitScript(() => { try { sessionStorage.setItem('turon-two-step-later', '1'); } catch { /* ignore */ } });
  if (!tokens[email]) {
    const { data, error } = await anon().auth.signInWithPassword({ email, password: PASSWORD });
    if (error) throw new Error(`sign in ${email}: ${error.message}`);
    tokens[email] = data.session;
  }
  await ctx.addInitScript(([key, value]) => {
    try { if (!localStorage.getItem(key)) localStorage.setItem(key, value); } catch { /* ignore */ }
  }, ['sb-api-auth-token', JSON.stringify(tokens[email])]);
  const page = await ctx.newPage();
  if (origin) await page.goto(origin);
  return page;
}
export const forgetTokens = () => { for (const k of Object.keys(tokens)) delete tokens[k]; };

export async function shot(page, name) {
  const file = join(SHOTS, `${name.replace(/[^a-z0-9.-]+/gi, '_')}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

// Wait until the page has settled (network idle, no spinner text).
export async function settle(page, ms = 400) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}
