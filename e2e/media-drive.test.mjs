// The Drive function (supabase/functions/media-drive) with the LOCAL database and a fake Google.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { anon, admin, sql, seed, API, ANON, PASSWORD } from './lib/db.mjs';
import { fakeGoogle } from './lib/fake-google.mjs';
import { serve, driveName, RELAY_MAX } from '../apps/mun/supabase/functions/media-drive/core.ts';

const { createClient } = createRequire(new URL('../apps/mun/package.json', import.meta.url))('@supabase/supabase-js');
const T = (n) => `${n}@test.local`;
const HEAD = T('captain'), AZIZA = T('mate1'), TIMUR = T('mate2'), OWNER = T('owner');
const jwt = {}, client = {};
let g, P, task;
const callerFor = (token) => createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
const deps = () => ({ http: g.http, clientId: 'id', clientSecret: 'secret', db: admin, callerFor });
const FN = 'https://fn.test/media-drive';
const call = async (who, action, body = {}, over = {}) => {
  const res = await serve(new Request(FN, { method: 'POST', headers: { authorization: `Bearer ${jwt[who] ?? ''}` }, body: JSON.stringify({ action, ...body }) }), { ...deps(), ...over });
  const text = await res.text();
  assert.ok(!/refresh-1|"access"/.test(text), 'the key is never in an answer');
  return { status: res.status, ...JSON.parse(text) };
};
const connect = () => call(OWNER, 'connected', { code: 'good' });
const start = (over = {}, who = AZIZA) => call(who, 'start', { task, name: 'IMG_1.MOV', mime: 'video/quicktime', size: 300, ...over });
const upload = async (over = {}) => {
  const s = await start(over);
  assert.equal(s.status, 200, s.error);
  const size = over.size ?? 300;
  assert.equal(g.put(s.url, `bytes 0-${size - 1}/${size}`, Buffer.alloc(size, 7)).status, 200);
  const f = await call(AZIZA, 'finish', { file: s.file });
  assert.equal(f.status, 200, f.error);
  return s.file;
};
const notices = () => sql("SELECT count(*) FROM media_notices WHERE kind = 'drive'");

before(async () => {
  await seed();
  for (const e of [OWNER, HEAD, AZIZA, TIMUR, T('nobody')]) {
    jwt[e] = (await anon().auth.signInWithPassword({ email: e, password: PASSWORD })).data.session.access_token;
    client[e] = callerFor(jwt[e]);
  }
});
beforeEach(async () => {
  g = fakeGoogle();
  sql(`TRUNCATE media_people, media_tasks, media_versions, media_files, media_notices, media_devices, media_drive CASCADE; SELECT media_drive_auth_set(null);
    INSERT INTO media_people (email, name, level) VALUES ('${HEAD}', 'Hilola', 'head'), ('${AZIZA}', 'Aziza', 'member'), ('${TIMUR}', 'Timur', 'member');`);
  P = Object.fromEntries(JSON.parse(sql('SELECT json_agg(json_build_array(name, id)) FROM media_people')));
  task = (await client[HEAD].rpc('media_save_task', { p_id: null, p_title: 'Recap reel / final', p_brief: '', p_project: 'debate', p_assignee: P.Aziza, p_deadline: '2099-01-01' })).data;
});

test('names', () => {
  assert.equal(driveName('Recap reel', 2, 1, 'IMG_4182.MOV', 'video/quicktime'), 'Recap reel v2.mov');
  assert.equal(driveName(' A/B\n c ', 1, 3, 'photo', 'image/jpeg'), 'A B c v1 (3).jpg');
});

test('only an owner connects; the folder is made and shared, view only, with the team', async () => {
  for (const who of [HEAD, AZIZA]) for (const a of ['status', 'connect', 'connected', 'disconnect']) assert.equal((await call(who, a, { code: 'good' })).status, 403, `${who} ${a}`);
  assert.equal((await call(T('nobody'), 'start')).status, 403);
  assert.equal((await call('visitor', 'status')).status, 401);
  assert.equal((await call(OWNER, 'status')).state, 'off');
  const { url } = await call(OWNER, 'connect', { state: 'a'.repeat(32) });
  const q = new URL(url).searchParams;
  assert.deepEqual([q.get('scope'), q.get('access_type'), q.get('redirect_uri')], ['https://www.googleapis.com/auth/drive.file', 'offline', 'https://team.turon.one/tasks/drive']);
  assert.equal((await call(OWNER, 'connected', { code: 'bad' })).status, 400);
  g.scope = 'openid';
  assert.match((await connect()).error, /tick/);
  g.scope = 'https://www.googleapis.com/auth/drive.file';
  g.noAccount.add(TIMUR);
  const c = await connect();
  assert.deepEqual([c.state, c.account, c.failed], ['ok', 'files@test.local', [TIMUR]]);
  const root = g.byName('Turon Media');
  assert.deepEqual(g.perms.get(root.id).filter((p) => p.role !== 'owner').map((p) => [p.emailAddress, p.role]), [[HEAD, 'reader'], [AZIZA, 'reader']]);
  assert.equal((await call(OWNER, 'status', {}, { clientId: undefined })).configured, false);
});

test('an upload: folders once, the right name, Google told which page sends it', async () => {
  await connect();
  const s = await start();
  assert.equal(g.uploads.get(s.url).origin, 'https://team.turon.one');
  assert.equal((await call(AZIZA, 'finish', { file: s.file })).code, 'incomplete');
  assert.deepEqual((await start()).url, s.url, 'the same file goes on where it was');
  assert.notEqual((await start({ restart: true })).url, s.url, 'or starts over when Google forgot the address');
  const file = await upload();
  const id = sql(`SELECT drive_id FROM media_files WHERE id = '${file}'`);
  const today = sql("SELECT (now() AT TIME ZONE 'Asia/Tashkent')::date");
  assert.deepEqual(g.path(id), ['Turon Media', 'Turon Debate', `${today} Recap reel final`, 'Recap reel final v1.mov']);
  assert.equal(sql(`SELECT upload_url IS NULL AND done_at IS NOT NULL FROM media_files WHERE id = '${file}'`), 't');
  const second = await upload({ name: 'b.jpg', mime: 'image/jpeg', size: 10 });
  assert.equal(g.files.get(sql(`SELECT drive_id FROM media_files WHERE id = '${second}'`)).name, 'Recap reel final v1 (2).jpg');
  // Renamed: the same folder.
  await client[HEAD].rpc('media_save_task', { p_id: task, p_title: 'New name', p_brief: '', p_project: 'debate', p_assignee: P.Aziza, p_deadline: '2099-01-01' });
  await upload({ name: 'c.mov' });
  assert.equal(g.names(g.byName('Turon Debate').id).length, 1);
  assert.equal([...g.files.values()].filter((f) => f.name === 'Turon Media').length, 1);
});

test("nobody uploads to, finishes or takes out someone else's file", async () => {
  await connect();
  assert.equal((await start({}, TIMUR)).status, 403);
  assert.equal((await start({}, HEAD)).status, 403);
  assert.equal((await start({ mime: 'text/html' })).status, 400);
  const s = await start();
  for (const a of ['finish', 'discard']) for (const who of [TIMUR, HEAD]) assert.equal((await call(who, a, { file: s.file })).status, 404);
  const put = await serve(new Request(`${FN}?file=${s.file}`, { method: 'PUT', headers: { authorization: `Bearer ${jwt[TIMUR]}`, 'x-content-range': 'bytes 0-0/300' }, body: 'x' }), deps());
  assert.equal(put.status, 404);
});

test('a size that does not match is refused', async () => {
  await connect();
  const s = await start();
  g.put(s.url, 'bytes 0-99/100', Buffer.alloc(100));
  assert.equal((await call(AZIZA, 'finish', { file: s.file })).code, 'restart');
});

test('taking a file out before sending; not after', async () => {
  await connect();
  const file = await upload();
  const id = sql(`SELECT drive_id FROM media_files WHERE id = '${file}'`);
  assert.equal((await call(AZIZA, 'discard', { file })).ok, true);
  assert.equal(g.files.get(id).trashed, true);
  const sent = await upload();
  assert.equal((await client[AZIZA].rpc('media_submit', { p_task: task, p_files: [sent], p_note: '' })).error, null);
  assert.equal((await call(AZIZA, 'discard', { file: sent })).status, 409);
});

test('no Drive, a full Drive, a lost connection: said plainly, Owners told once each', async () => {
  assert.equal((await start()).code, 'drive'); assert.equal((await start()).code, 'drive');
  assert.equal(notices(), '1');
  await connect();
  g.usage = g.limit - 100;
  assert.equal((await start()).code, 'full'); assert.equal((await start()).code, 'full');
  assert.equal(notices(), '2');
  g.usage = 0;
  assert.equal((await start()).status, 200);
  assert.equal(sql('SELECT state FROM media_drive'), 'ok');
  g.revoked = true;
  assert.equal((await start({ name: 'x.mov' })).code, 'drive'); assert.equal((await start({ name: 'x.mov' })).code, 'drive');
  assert.equal(notices(), '3');
  assert.equal((await call(OWNER, 'status')).state, 'broken');
  g.revoked = false; g.down = true;
  assert.equal((await start({ name: 'x.mov' })).code, 'retry', 'a hiccup is not a lost connection');
  assert.equal(notices(), '3');
  g.down = false;
  assert.equal((await call(OWNER, 'disconnect')).state, 'off');
  assert.equal(sql('SELECT media_drive_auth_get() IS NULL'), 't');
});

test('sharing follows the list; a deleted main folder is made again', async () => {
  await connect();
  const root = () => g.byName('Turon Media') && [...g.files.values()].find((f) => f.name === 'Turon Media' && !f.trashed);
  const shared = () => g.perms.get(root().id).filter((p) => p.role !== 'owner').map((p) => p.emailAddress).sort();
  await client[HEAD].rpc('media_remove_person', { p_id: P.Timur });
  await client[HEAD].rpc('media_save_person', { p_id: null, p_email: T('solo'), p_name: 'Solo', p_level: 'member' });
  assert.equal((await call(AZIZA, 'share')).status, 403);
  assert.deepEqual((await call(HEAD, 'share')).failed, []);
  assert.deepEqual(shared(), [HEAD, AZIZA, T('solo')].sort());
  root().trashed = true;
  await upload();
  assert.deepEqual(shared(), [HEAD, AZIZA, T('solo')].sort());
});

test('the caption goes to Drive too; a Drive problem does not lose it', async () => {
  await connect();
  const file = await upload();
  await client[AZIZA].rpc('media_submit', { p_task: task, p_files: [file], p_note: '' });
  assert.equal((await call(AZIZA, 'caption', { task, caption: 'x' })).status, 403);
  assert.deepEqual(await call(HEAD, 'caption', { task, caption: ' Hello\n#Turon ' }), { status: 200, ok: true, drive: true });
  assert.equal(g.files.get(sql(`SELECT drive_id FROM media_files WHERE id = '${file}'`)).description, 'Hello\n#Turon');
  g.down = true;
  assert.equal((await call(HEAD, 'caption', { task, caption: 'Later' })).drive, false);
  assert.equal(sql('SELECT caption FROM media_tasks'), 'Later');
});

test('approval deletes the older versions; a Drive hiccup leaves them for the next approval', async () => {
  await connect();
  const round = async (ok) => {
    const file = await upload({ name: `${Math.random()}.mov` });
    const id = sql(`SELECT drive_id FROM media_files WHERE id = '${file}'`), n = Number(sql('SELECT coalesce(max(n), 0) + 1 FROM media_versions'));
    assert.ifError((await client[AZIZA].rpc('media_submit', { p_task: task, p_files: [file], p_note: '' })).error);
    assert.ifError((await client[HEAD].rpc('media_review', { p_task: task, p_version: n, p_ok: ok, p_comment: ok ? '' : 'Again' })).error);
    return id;
  };
  const old = [await round(false), await round(false)];
  assert.equal((await call(HEAD, 'clean')).ok, true);
  assert.equal(sql('SELECT count(*) FROM media_versions'), '2', 'nothing goes before the approval');
  const kept = await round(true);
  assert.equal((await call(AZIZA, 'clean')).status, 403);
  g.down = true;
  assert.equal((await call(HEAD, 'clean')).code, 'retry');
  assert.equal(sql('SELECT count(*) FROM media_versions'), '3');
  g.down = false;
  g.files.delete(old[0]); // somebody removed one in Drive already
  assert.equal((await call(HEAD, 'clean')).ok, true);
  assert.equal(sql('SELECT n || review FROM media_versions'), '3approved');
  assert.equal(sql('SELECT drive_id FROM media_files'), kept);
  assert.equal(g.files.get(old[1]).trashed, true);
  assert.ok(!g.files.get(kept).trashed);
});

test('pieces through us, and downloading the original', async () => {
  await connect();
  const s = await start({ size: 300 });
  const piece = async (range, body) => (await serve(new Request(`${FN}?file=${s.file}`, { method: 'PUT', headers: { authorization: `Bearer ${jwt[AZIZA]}`, 'x-content-range': range }, body }), deps())).json();
  assert.deepEqual(await piece('bytes */300', ''), { status: 308, range: null });
  assert.equal((await piece('bytes 0-299/300', Buffer.alloc(300, 1))).status, 200);
  await call(AZIZA, 'finish', { file: s.file });
  const get = (who) => serve(new Request(`${FN}?file=${s.file}`, { headers: { authorization: `Bearer ${jwt[who]}` } }), deps());
  const mine = await get(AZIZA);
  assert.deepEqual([mine.status, mine.headers.get('content-type'), (await mine.arrayBuffer()).byteLength], [200, 'video/quicktime', 300]);
  assert.equal((await get(TIMUR)).status, 404);
  sql(`UPDATE media_files SET size = ${RELAY_MAX + 1}`);
  assert.equal((await get(AZIZA)).status, 413);
});
