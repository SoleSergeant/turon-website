// media-drive's logic: who may do what, folders and names, uploads. index.ts hands it the real
// Google and database; the tests hand it a fake Google and the local database.
//
// POST { action, ... }  status | connect | connected | disconnect | share   (Owners; share: also Heads)
//                       start | finish | discard                            (the person with the task)
//                       caption | clean                                     (Heads and Owners)
// PUT  ?file=<id>       one piece of an upload, for browsers Google refuses
// GET  ?file=<id>       the original, up to RELAY_MAX (larger ones download from Drive itself)
import { consentUrl, drive, driveWith, exchange, GoogleError, SCOPE, type Drive, type Http } from './google.ts';

export const SITE = 'https://team.turon.one';
const REDIRECT = `${SITE}/tasks/drive`;
export const RELAY_MAX = 20 * 1024 * 1024;
const LOW = 200 * 1024 * 1024; // less space than this counts as full on the settings page
const PIECE_MAX = 8 * 1024 * 1024;

export const PROJECTS: Record<string, string> = { turon: 'All of Turon', mun: 'TuronMUN', debate: 'Turon Debate', vibe: 'Vibe Turon', research: 'Turon Research' };

// A Supabase client: this file has no imports from outside, so that Node can run it.
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export interface Deps { http: Http; clientId?: string; clientSecret?: string; db: Db; callerFor: (jwt: string) => Db }

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-application-name, x-content-range',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Shown to the person as it is. `code` lets the page react: drive | full | incomplete | restart. */
class Refusal extends Error {
  status: number; code?: string;
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}

const EXT: Record<string, string> = { 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/webp': 'webp' };
// eslint-disable-next-line no-control-regex -- control characters are what it removes
const tidy = (s: string) => s.replace(/[\u0000-\u001f/\\]+/g, ' ').replace(/\s+/g, ' ').trim();
/** "Recap reel v2.mov"; several photos in one version: "Recap reel v2 (2).jpg". */
export function driveName(title: string, version: number, part: number, name: string, mime: string) {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toLowerCase() ?? EXT[mime] ?? 'file';
  return `${tidy(title)} v${version}${part > 1 ? ` (${part})` : ''}.${ext}`;
}

export async function serve(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const caller = deps.callerFor(jwt);
    const { data: level, error } = await caller.rpc('media_level');
    if (error) throw new Refusal(401, 'Sign in again.');
    if (!level) throw new Refusal(403, 'You are not on the media team list.');
    const ask = new Service(deps, caller, level);
    const file = new URL(req.url).searchParams.get('file');
    if (req.method === 'PUT' && file) return json(await ask.piece(file, req));
    if (req.method === 'GET' && file) return await ask.original(file);
    if (req.method !== 'POST') throw new Refusal(405, 'Not allowed');
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case 'status': return json(await ask.status());
      case 'connect': return json(ask.connect(String(body.state ?? '')));
      case 'connected': return json(await ask.connected(String(body.code ?? '')));
      case 'disconnect': return json(await ask.disconnect());
      case 'share': return json(await ask.share());
      case 'start': return json(await ask.start(body));
      case 'finish': return json(await ask.finish(String(body.file)));
      case 'discard': return json(await ask.discard(String(body.file)));
      case 'caption': return json(await ask.caption(String(body.task), String(body.caption ?? '')));
      case 'clean': return json(await ask.clean());
      default: throw new Refusal(400, 'Unknown action');
    }
  } catch (e) {
    if (e instanceof Refusal) return json({ error: e.message, code: e.code }, e.status);
    console.error('media-drive:', (e as Error).message);
    return json({ error: 'Google Drive didn’t answer. Try again in a minute.', code: 'retry' }, 502);
  }
}

class Service {
  deps: Deps; caller: Db; level: string; auth: { refresh_token: string; root?: string } | null = null;
  constructor(deps: Deps, caller: Db, level: string) { this.deps = deps; this.caller = caller; this.level = level; }

  owner() { if (this.level !== 'owner') throw new Refusal(403, 'Only an owner can do this.'); }
  manager() { if (!['owner', 'head', 'director'].includes(this.level)) throw new Refusal(403, 'Only the Head or Director of Media can do this.'); }

  /** An RPC with our rights; a failure here is ours, not the person's. */
  async server(fn: string, args?: Record<string, unknown>) {
    const { data, error } = await this.deps.db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  }
  /** An RPC as the person: the database's own words are written for them. */
  async asCaller(fn: string, args: Record<string, unknown>) {
    const { data, error } = await this.caller.rpc(fn, args);
    if (error) throw new Refusal(error.code === '42501' ? 403 : 400, error.message);
    return data;
  }

  /** The connected Drive. Trouble is noted, and Owners are told once. */
  async drive(): Promise<Drive> {
    const { http, clientId, clientSecret } = this.deps;
    this.auth = await this.server('media_drive_auth_get');
    if (!this.auth || !clientId || !clientSecret) throw await this.trouble('off');
    try {
      return await drive(http, clientId, clientSecret, this.auth.refresh_token);
    } catch (e) {
      if (e instanceof GoogleError && e.kind === 'revoked') throw await this.trouble('broken');
      throw e;
    }
  }
  async trouble(state: 'off' | 'broken' | 'full') {
    await this.server('media_drive_state', { p_state: state, p_tell: true });
    return state === 'full'
      ? new Refusal(409, 'Google Drive is full. The owners have been told; try again later. Your note is kept.', 'full')
      : new Refusal(409, 'Google Drive isn’t connected right now. The owners have been told; try again later. Your note is kept.', 'drive');
  }
  /** Runs Drive work; if Google says "full" or "not yours any more" in the middle, that is noted too. */
  async noting<T>(work: () => Promise<T>): Promise<T> {
    try { return await work(); } catch (e) {
      if (e instanceof GoogleError && (e.kind === 'full' || e.kind === 'revoked')) throw await this.trouble(e.kind === 'full' ? 'full' : 'broken');
      throw e;
    }
  }

  /** "Turon Media": found by its mark, made (and shared) again if someone deleted it. */
  async root(d: Drive) {
    const id = await d.folder('Turon Media', null, { turon: 'media' });
    if (this.auth && this.auth.root !== id) {
      this.auth.root = id;
      await this.server('media_drive_auth_set', { p_auth: this.auth });
      await this.sync(d, id);
    }
    return id;
  }
  /** View-only access for exactly the people on the list. Returns the emails Google refused. */
  async sync(d: Drive, root: string): Promise<string[]> {
    const { data, error } = await this.deps.db.from('media_people').select('email').is('removed_at', null);
    if (error) throw new Error(error.message);
    const wanted = new Set<string>(data.map((p: { email: string }) => p.email));
    const now = (await d.permissions(root)).filter(p => p.role !== 'owner');
    const failed: string[] = [];
    for (const p of now) if (!p.emailAddress || !wanted.has(p.emailAddress.toLowerCase())) await d.unshare(root, p.id);
    const have = new Set(now.map(p => p.emailAddress?.toLowerCase()));
    const me = (await d.about()).email.toLowerCase();
    for (const email of wanted) {
      if (have.has(email) || email === me) continue;
      // An email without a Google account can't be given access quietly.
      try { await d.share(root, email); } catch { failed.push(email); }
    }
    return failed;
  }

  // ── Connection ──
  async status() {
    this.owner();
    const configured = !!(this.deps.clientId && this.deps.clientSecret);
    const { data } = await this.deps.db.from('media_drive').select('state, account').maybeSingle();
    if (!configured || !data || data.state === 'off') return { configured, state: 'off' };
    try {
      const d = await this.drive();
      const a = await d.about();
      const state = a.limit !== null && a.limit - a.used < LOW ? 'full' : 'ok';
      if (state !== data.state) await this.server('media_drive_state', { p_state: state, p_account: a.email });
      return { configured, state, account: a.email, used: a.used, limit: a.limit };
    } catch (e) {
      if (e instanceof Refusal) return { configured, state: e.code === 'drive' ? 'broken' : data.state, account: data.account };
      throw e;
    }
  }
  connect(state: string) {
    this.owner();
    if (!this.deps.clientId || !this.deps.clientSecret) throw new Refusal(409, 'The Google keys aren’t set up on the server yet.');
    if (!/^[\w-]{16,100}$/.test(state)) throw new Refusal(400, 'Start again.');
    return { url: consentUrl(this.deps.clientId, REDIRECT, state) };
  }
  async connected(code: string) {
    this.owner();
    const { http, clientId, clientSecret } = this.deps;
    if (!clientId || !clientSecret) throw new Refusal(409, 'The Google keys aren’t set up on the server yet.');
    let t;
    try { t = await exchange(http, clientId, clientSecret, code, REDIRECT); } catch (e) {
      if (e instanceof GoogleError && e.kind === 'revoked') throw new Refusal(400, 'That Google sign-in has expired. Connect again.');
      throw e;
    }
    if (!(t.scope ?? '').split(' ').includes(SCOPE)) throw new Refusal(400, 'Google Drive access wasn’t ticked. Connect again and tick the box.');
    if (!t.refresh_token) throw new Refusal(400, 'Google didn’t give a lasting connection. Connect again.');
    const d = driveWith(http, t.access_token);
    const { email } = await d.about();
    this.auth = { refresh_token: t.refresh_token };
    const root = await d.folder('Turon Media', null, { turon: 'media' });
    this.auth.root = root;
    await this.server('media_drive_auth_set', { p_auth: this.auth });
    await this.server('media_drive_state', { p_state: 'ok', p_account: email });
    return { ...(await this.status()), failed: await this.sync(d, root) };
  }
  async disconnect() {
    this.owner();
    const auth = await this.server('media_drive_auth_get');
    await this.server('media_drive_auth_set', { p_auth: null });
    await this.server('media_drive_state', { p_state: 'off' });
    // Google forgets it too; if it can't be reached, our copy is gone anyway.
    if (auth) await this.deps.http('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: auth.refresh_token }).toString() }).catch(() => {});
    return this.status();
  }
  async share() {
    this.manager();
    if (!(await this.server('media_drive_auth_get'))) return { failed: [] }; // shared when it is connected
    return this.noting(async () => {
      const d = await this.drive();
      return { failed: await this.sync(d, await this.root(d)) };
    });
  }

  // ── Uploads ──
  async start(b: Record<string, unknown>) {
    const f = await this.asCaller('media_begin_file', { p_task: b.task, p_name: String(b.name ?? ''), p_mime: String(b.mime ?? ''), p_size: Number(b.size) });
    if (f.url && !b.restart) return { file: f.id, url: f.url, resumed: true };
    return this.noting(async () => {
      const d = await this.drive();
      const a = await d.about();
      if (a.limit !== null && a.limit - a.used < f.size) throw await this.trouble('full');
      const root = await this.root(d);
      const project = await d.folder(PROJECTS[f.project], root, { project: f.project });
      const folder = await d.folder(`${f.given} ${tidy(f.title)}`, project, { task: f.task });
      const id = await d.newId();
      const url = await d.startUpload({ id, parent: folder, mime: f.mime, size: f.size, description: '', name: driveName(f.title, f.version, f.part, f.name, f.mime), props: { file: f.id } }, SITE);
      const { error } = await this.deps.db.from('media_files').update({ drive_id: id, upload_url: url, created_at: new Date().toISOString() }).eq('id', f.id);
      if (error) throw new Error(error.message);
      await this.server('media_drive_state', { p_state: 'ok', p_account: a.email });
      return { file: f.id, url, resumed: false };
    });
  }
  /** The person's own file, not sent yet. */
  async mine(id: string) {
    const [{ data: f }, { data: me }] = await Promise.all([
      this.deps.db.from('media_files').select('*').eq('id', id).maybeSingle(), this.caller.rpc('media_me')]);
    if (!f || !me || f.uploaded_by !== me) throw new Refusal(404, 'Choose the file again.', 'restart');
    return f;
  }
  async finish(id: string) {
    const f = await this.mine(id);
    if (f.done_at) return { ok: true };
    if (!f.drive_id) throw new Refusal(409, 'The upload hasn’t finished.', 'incomplete');
    return this.noting(async () => {
      const d = await this.drive();
      let size: number;
      try { size = await d.size(f.drive_id); } catch (e) {
        if (e instanceof GoogleError && e.kind === 'gone') throw new Refusal(409, 'The upload hasn’t finished.', 'incomplete');
        throw e;
      }
      if (size !== Number(f.size)) throw new Refusal(409, 'The file arrived incomplete. Choose it again.', 'restart');
      const { error } = await this.deps.db.from('media_files').update({ done_at: new Date().toISOString(), upload_url: null }).eq('id', id);
      if (error) throw new Error(error.message);
      return { ok: true };
    });
  }
  /** Taken out before sending: the row goes, a finished file goes to Drive's trash. */
  async discard(id: string) {
    const f = await this.mine(id);
    if (f.version_id) throw new Refusal(409, 'This file was already sent.');
    const { error } = await this.deps.db.from('media_files').delete().eq('id', id).is('version_id', null);
    if (error) throw new Error(error.message);
    await this.deps.db.storage.from('media-previews').remove([`${id}.jpg`]);
    if (f.done_at) await this.drive().then(d => d.trash(f.drive_id)).catch(e => console.error('media-drive discard:', e.message));
    return { ok: true };
  }
  async piece(id: string, req: Request) {
    const f = await this.mine(id);
    const range = req.headers.get('x-content-range') ?? '';
    if (!f.upload_url) throw new Refusal(409, 'Choose the file again.', 'restart');
    if (!/^bytes (\d+-\d+|\*)\/\d+$/.test(range)) throw new Refusal(400, 'Bad piece');
    const body = await req.arrayBuffer();
    if (body.byteLength > PIECE_MAX) throw new Refusal(413, 'Bad piece');
    const res = await this.deps.http(f.upload_url, { method: 'PUT', headers: { 'Content-Range': range }, body, redirect: 'manual' });
    await res.body?.cancel();
    return { status: res.status, range: res.headers.get('range') };
  }
  async original(id: string) {
    const { data: f } = await this.caller.from('media_files').select('name, mime, size, drive_id, done_at').eq('id', id).maybeSingle();
    if (!f?.done_at) throw new Refusal(404, 'This file isn’t here any more.');
    if (f.size > RELAY_MAX) throw new Refusal(413, 'This file is too large for here. Open it in Google Drive.', 'large');
    let res: Response;
    try { res = await (await this.drive()).content(f.drive_id); } catch (e) {
      if (e instanceof GoogleError && e.kind === 'gone') throw new Refusal(404, 'This file was removed from Google Drive.');
      throw e;
    }
    return new Response(res.body, { headers: { ...CORS, 'Content-Type': f.mime, 'Cache-Control': 'private, no-store' } });
  }

  // ── After approval ──
  /**
   * Deletes the older versions of approved work: files (to Drive's trash, 30 days), pictures, rows.
   * Takes every approved task, so what one call couldn't finish goes with the next approval.
   */
  async clean() {
    this.manager();
    const { data, error } = await this.deps.db.from('media_versions').select('id, media_tasks!inner(status), media_files(id, drive_id)').eq('review', 'changes').eq('media_tasks.status', 'approved');
    if (error) throw new Error(error.message);
    if (!data.length) return { ok: true };
    return this.noting(async () => {
      const d = await this.drive();
      for (const v of data) {
        for (const f of v.media_files) {
          try { await d.trash(f.drive_id); } catch (e) { if (!(e instanceof GoogleError && e.kind === 'gone')) throw e; }
        }
        // Drive first: while the rows are here, a failed run can be repeated.
        if (v.media_files.length) await this.deps.db.storage.from('media-previews').remove(v.media_files.map((f: { id: string }) => `${f.id}.jpg`));
        const { error } = await this.deps.db.from('media_versions').delete().eq('id', v.id);
        if (error) throw new Error(error.message);
      }
      return { ok: true };
    });
  }

  // ── Caption ──
  /** Saved here first; Drive's copy in the file description is a convenience, so its failure is only reported. */
  async caption(task: string, caption: string) {
    await this.asCaller('media_set_caption', { p_task: task, p_caption: caption });
    try {
      const { data, error } = await this.deps.db.from('media_versions').select('n, media_files(drive_id)').eq('task_id', task).order('n', { ascending: false }).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      const d = await this.drive();
      for (const f of data?.media_files ?? []) await d.describe(f.drive_id, caption.trim());
      return { ok: true, drive: true };
    } catch (e) {
      console.error('media-drive caption:', (e as Error).message);
      return { ok: true, drive: false };
    }
  }
}
