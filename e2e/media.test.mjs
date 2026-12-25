// Media tasks (091_media_tasks.sql) against the LOCAL database: who sees and may do what, the way a
// task moves, notifications, reminders and devices.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { as, anon, admin, sql, seed, ids } from './lib/db.mjs';

const T = (n) => `${n}@test.local`;
// The cast: accounts from lib/db.mjs that have no other role.
const HEAD = T('captain'), DIRECTOR = T('mate4'), AZIZA = T('mate1'), TIMUR = T('mate2'), OWNER = T('owner');
const P256 = 'B' + 'A'.repeat(86), AUTH = 'A'.repeat(22);
const at = (n) => `https://web.push.apple.com/${n}`;

let owner, head, aziza, timur, outsider, teamDirector;
const P = {}; // name -> media_people id
const ok = (r, why) => { assert.equal(r.error, null, `${why ?? ''} ${r.error?.message}`); return r.data; };
const no = (r, re, why) => { assert.ok(r.error, `should be refused: ${why ?? re}`); if (re) assert.match(r.error.message, re); };
const rows = async (c, table, cols = 'id') => (await c.from(table).select(cols)).data ?? [];
const person = async (c, email, name, level, id = null) => c.rpc('media_save_person', { p_id: id, p_email: email, p_name: name, p_level: level });
const day = (n) => sql(`SELECT (now() AT TIME ZONE 'Asia/Tashkent')::date + ${n}`);
const task = (c, over = {}) => c.rpc('media_save_task', { p_id: null, p_title: 'Recap reel', p_brief: '30 seconds', p_project: 'debate', p_assignee: P.aziza, p_deadline: day(3), ...over });
const status = (id) => sql(`SELECT status FROM media_tasks WHERE id = '${id}'`);
const notices = () => JSON.parse(sql(`SELECT coalesce(json_agg(json_build_array(split_part(email, '@', 1), kind, body) ORDER BY id), '[]') FROM media_notices`));
/** A file that has reached Drive. */
const file = async (c, taskId, name = 'IMG_1.MOV', size = 1000, mime = 'video/quicktime') => {
  const f = ok(await c.rpc('media_begin_file', { p_task: taskId, p_name: name, p_mime: mime, p_size: size }), 'begin');
  sql(`UPDATE media_files SET drive_id = 'd-${f.id}', done_at = now(), upload_url = NULL WHERE id = '${f.id}'`);
  return f.id;
};
const submitted = async (over = {}) => {
  const id = ok(await task(head, over));
  ok(await aziza.rpc('media_submit', { p_task: id, p_files: [await file(aziza, id)], p_note: ' first try ' }));
  return id;
};

before(async () => {
  await seed();
  [owner, head, aziza, timur, outsider, teamDirector] = await Promise.all([OWNER, HEAD, AZIZA, TIMUR, T('nobody'), T('team.director')].map(as));
});
beforeEach(async () => {
  sql('TRUNCATE media_people, media_tasks, media_versions, media_files, media_notices, media_devices, media_drive CASCADE');
  P.head = ok(await person(owner, HEAD.toUpperCase(), 'Hilola Head', 'head'));
  P.director = ok(await person(owner, DIRECTOR, 'Doniyor Director', 'director'));
  P.aziza = ok(await person(head, AZIZA, 'Aziza', 'member'));
  P.timur = ok(await person(head, TIMUR, 'Timur', 'member'));
});

test('levels: only people on the list and owners', async () => {
  const level = async (c) => (await c.rpc('media_level')).data;
  assert.deepEqual([await level(owner), await level(head), await level(aziza), await level(outsider), await level(teamDirector)], ['owner', 'head', 'member', null, null]);
  assert.ok((await anon().rpc('media_level')).error);
});

test('people: a head adds members, only an owner adds or changes heads, emails are for managers', async () => {
  no(await person(head, T('solo'), 'Solo', 'head'), /owner/i);
  no(await person(head, HEAD, 'Hilola', 'member', P.head), /owner/i, 'a head changes a head');
  no(await head.rpc('media_remove_person', { p_id: P.director }), /owner/i);
  no(await person(aziza, T('solo'), 'Solo', 'member'), null, 'a member adds');
  no(await person(outsider, T('nobody'), 'Me', 'head'), null, 'an outsider adds themself');
  no(await person(head, AZIZA, 'Again', 'member'), /already/i);
  no(await person(head, 'not an email', 'X', 'member'), /email/i);
  assert.equal((await aziza.from('media_people').select('id,name,level')).data.length, 4);
  assert.ok((await aziza.from('media_people').select('email')).error);
  no(await aziza.rpc('media_people_list'));
  assert.equal(ok(await head.rpc('media_people_list')).find((p) => p.id === P.aziza).email, AZIZA);
  assert.ok((await head.from('media_people').insert({ email: 'a@b.co', name: 'x', level: 'owner' })).error);
  // Removed, then added again: the same person, so their work keeps its name.
  ok(await head.rpc('media_remove_person', { p_id: P.timur }));
  assert.equal(ok(await person(head, TIMUR, 'Timur B', 'member')), P.timur);
});

test('who sees what', async () => {
  const id = await submitted();
  const other = ok(await task(head, { p_assignee: P.timur, p_title: 'Quote card' }));
  ok(await admin.rpc('media_drive_state', { p_state: 'ok' }));
  ok(await aziza.rpc('media_save_device', { p_endpoint: at('seen'), p_p256dh: P256, p_auth: AUTH }));
  for (const t of ['media_tasks', 'media_versions', 'media_files', 'media_people', 'media_notices', 'media_devices', 'media_drive']) {
    assert.notEqual(sql(`SELECT count(*) FROM ${t}`), '0', `${t}: something to hide`);
    for (const c of [outsider, teamDirector]) {
      const r = await c.from(t).select('id');
      assert.deepEqual([r.error, r.data], [null, []], t);
    }
    assert.ok((await anon().from(t).select('id')).error, t);
  }
  assert.deepEqual((await rows(aziza, 'media_tasks')).map((r) => r.id), [id]);
  assert.deepEqual((await rows(timur, 'media_tasks')).map((r) => r.id), [other]);
  assert.equal((await rows(timur, 'media_versions')).length + (await rows(timur, 'media_files')).length, 0);
  for (const c of [head, owner]) assert.equal((await rows(c, 'media_tasks')).length, 2);
  assert.ok((await head.from('media_files').select('upload_url')).error, 'upload addresses are not readable');
  // Approved: everyone on the list sees the approved version only.
  ok(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: false, p_comment: 'Bigger date' }));
  ok(await aziza.rpc('media_submit', { p_task: id, p_files: [await file(aziza, id, 'b.mov')], p_note: '' }));
  assert.equal((await rows(aziza, 'media_versions')).length, 2);
  ok(await head.rpc('media_review', { p_task: id, p_version: 2, p_ok: true, p_comment: '' }));
  assert.deepEqual((await rows(timur, 'media_tasks')).map((r) => r.id).sort(), [id, other].sort());
  assert.deepEqual((await rows(timur, 'media_versions', 'n')).map((r) => r.n), [2]);
  assert.equal((await rows(timur, 'media_files')).length, 1);
  assert.equal((await rows(outsider, 'media_tasks')).length, 0);
});

test('nobody writes to the tables or calls the server functions directly', async () => {
  const id = ok(await task(head));
  for (const c of [aziza, head, owner]) {
    assert.ok((await c.from('media_tasks').update({ status: 'approved' }).eq('id', id)).error);
    assert.ok((await c.from('media_tasks').delete().eq('id', id)).error);
    assert.ok((await c.from('media_notices').insert({ email: AZIZA, kind: 'new', title: 'x', body: 'x' })).error);
    for (const [fn, args] of [['media_drive_auth_get'], ['media_drive_auth_set', { p_auth: {} }], ['media_drive_state', { p_state: 'ok' }], ['media_push_claim'], ['media_daily'], ['media_tell', { p_email: AZIZA, p_kind: 'new', p_task: null, p_title: 'x', p_body: 'x' }]]) {
      assert.ok((await c.rpc(fn, args)).error, fn);
    }
  }
  assert.equal(status(id), 'todo');
});

test('giving tasks: only managers, with checks', async () => {
  no(await task(aziza), null, 'a member gives a task');
  no(await task(outsider));
  no(await task(head, { p_title: '  ' }), /what it is/i);
  no(await task(head, { p_deadline: day(-1) }), /past/i);
  no(await task(head, { p_deadline: null }), /deadline/i);
  no(await task(head, { p_project: 'nope' }), /project/i);
  ok(await head.rpc('media_remove_person', { p_id: P.timur }));
  no(await task(head, { p_assignee: P.timur }), /list/i);
  ok(await task(owner));
});

test('the way of a task: submit, changes, submit again, approve', async () => {
  const id = ok(await task(head));
  no(await aziza.rpc('media_submit', { p_task: id, p_files: [], p_note: '' }), /choose/i);
  no(await timur.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 5 }), null, "someone else's task");
  no(await head.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 5 }), null, 'the head submits for a member');
  no(await aziza.rpc('media_begin_file', { p_task: id, p_name: 'a.pdf', p_mime: 'application/pdf', p_size: 5 }), /video or photo/i);
  no(await aziza.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 0 }), /empty/i);
  // Still uploading: not sent.
  const half = ok(await aziza.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 5 }));
  no(await aziza.rpc('media_submit', { p_task: id, p_files: [half.id], p_note: '' }), /finish/i);
  no(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: true, p_comment: '' }), /nothing to review/i);
  const f = await file(aziza, id, 'b.mov');
  ok(await aziza.rpc('media_submit', { p_task: id, p_files: [f], p_note: '' }));
  no(await aziza.rpc('media_submit', { p_task: id, p_files: [f], p_note: '' }), /already/i, 'pressed twice');
  no(await aziza.rpc('media_review', { p_task: id, p_version: 1, p_ok: true, p_comment: '' }), null, 'approves own work');
  no(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: false, p_comment: ' ' }), /what should change/i);
  ok(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: false, p_comment: 'Bigger date' }));
  assert.equal(status(id), 'changes');
  no(await owner.rpc('media_review', { p_task: id, p_version: 1, p_ok: true, p_comment: '' }), /nothing to review/i, 'two reviews');
  no(await aziza.rpc('media_submit', { p_task: id, p_files: [f], p_note: '' }), /choose|file/i, 'the old file again');
  ok(await aziza.rpc('media_submit', { p_task: id, p_files: [await file(aziza, id, 'c.mov')], p_note: '' }));
  no(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: true, p_comment: '' }), /newer version/i, 'approves a version they did not see');
  ok(await head.rpc('media_review', { p_task: id, p_version: 2, p_ok: true, p_comment: '' }));
  assert.equal(status(id), 'approved');
  no(await aziza.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 5 }), /approved|closed/i);
});

test('two people press at the same moment: one wins', async () => {
  const id = ok(await task(head));
  const f = await file(aziza, id);
  const sent = await Promise.all([1, 2, 3].map(() => aziza.rpc('media_submit', { p_task: id, p_files: [f], p_note: '' })));
  assert.equal(sent.filter((r) => !r.error).length, 1);
  const seen = await Promise.all([head.rpc('media_review', { p_task: id, p_version: 1, p_ok: true, p_comment: '' }), owner.rpc('media_review', { p_task: id, p_version: 1, p_ok: false, p_comment: 'No' })]);
  assert.equal(seen.filter((r) => !r.error).length, 1);
});

test('editing, giving to someone else and cancelling', async () => {
  const id = ok(await task(head));
  const f = await file(aziza, id);
  ok(await task(head, { p_id: id, p_assignee: P.timur, p_title: 'Recap reel 2' }));
  no(await aziza.rpc('media_submit', { p_task: id, p_files: [f], p_note: '' }), null, 'not their task any more');
  no(await timur.rpc('media_submit', { p_task: id, p_files: [f], p_note: '' }), /choose|file/i, "someone else's file");
  assert.equal((await rows(aziza, 'media_tasks')).length, 0);
  ok(await timur.rpc('media_submit', { p_task: id, p_files: [await file(timur, id)], p_note: '' }));
  no(await task(head, { p_id: id, p_assignee: P.aziza }), /review/i, 'given away while waiting for review');
  no(await task(aziza, { p_id: id }));
  no(await aziza.rpc('media_cancel_task', { p_id: id }));
  ok(await head.rpc('media_cancel_task', { p_id: id }));
  no(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: true, p_comment: '' }), /nothing to review/i);
  const done = await submitted();
  ok(await head.rpc('media_review', { p_task: done, p_version: 1, p_ok: true, p_comment: '' }));
  no(await head.rpc('media_cancel_task', { p_id: done }), /approved/i);
  no(await task(head, { p_id: done }), /approved/i);
  no(await head.rpc('media_delete_task', { p_id: done }), /owner/i);
  ok(await owner.rpc('media_delete_task', { p_id: done }));
  assert.equal(sql(`SELECT count(*) FROM media_tasks WHERE id = '${done}'`), '0');
  // An overdue task can still be edited without moving its deadline.
  sql(`UPDATE media_tasks SET status = 'todo', deadline = '${day(-2)}' WHERE id = '${id}'`);
  ok(await task(head, { p_id: id, p_assignee: P.timur, p_deadline: day(-2) }));
});

test('captions: managers only, on work that was sent', async () => {
  const id = ok(await task(head));
  no(await head.rpc('media_set_caption', { p_task: id, p_caption: 'x' }), /submitted/i);
  const s = await submitted();
  no(await aziza.rpc('media_set_caption', { p_task: s, p_caption: 'x' }));
  ok(await head.rpc('media_set_caption', { p_task: s, p_caption: ' Two lines\n#Turon ' }));
  assert.equal(sql(`SELECT caption FROM media_tasks WHERE id = '${s}'`), 'Two lines\n#Turon');
  ok(await head.rpc('media_set_caption', { p_task: s, p_caption: '' }));
});

test('an upload continues with the same address; a different file gets its own', async () => {
  const id = ok(await task(head));
  const begin = (name, size) => aziza.rpc('media_begin_file', { p_task: id, p_name: name, p_mime: 'video/mp4', p_size: size });
  const a = ok(await begin('a.mov', 5));
  assert.equal(a.url, null);
  assert.equal(a.version, 1);
  sql(`UPDATE media_files SET upload_url = 'https://www.googleapis.com/u', drive_id = 'x' WHERE id = '${a.id}'`);
  const again = ok(await begin('a.mov', 5));
  assert.deepEqual([again.id, again.url], [a.id, 'https://www.googleapis.com/u']);
  assert.notEqual(ok(await begin('a.mov', 6)).id, a.id);
  sql(`UPDATE media_files SET created_at = now() - interval '7 days' WHERE id = '${a.id}'`);
  assert.notEqual(ok(await begin('a.mov', 5)).id, a.id, 'the address lasts a week');
});

test('notifications: the right person, once, naming the task', async () => {
  const id = await submitted();
  assert.deepEqual(notices().map(([who, kind]) => [who, kind]), [['mate1', 'new'], ['captain', 'submitted'], ['mate4', 'submitted']]);
  assert.match(notices()[0][2], /“Recap reel”, due \w{3} \d+ \w+/);
  assert.equal(notices()[1][2], 'Aziza submitted “Recap reel”.');
  ok(await head.rpc('media_review', { p_task: id, p_version: 1, p_ok: false, p_comment: 'Bigger date' }));
  ok(await aziza.rpc('media_submit', { p_task: id, p_files: [await file(aziza, id, 'b.mov')], p_note: '' }));
  ok(await head.rpc('media_review', { p_task: id, p_version: 2, p_ok: true, p_comment: '' }));
  assert.deepEqual(notices().slice(3).map(([who, kind]) => [who, kind]), [['mate1', 'changes'], ['captain', 'submitted'], ['mate4', 'submitted'], ['mate1', 'approved']]);
  assert.equal(notices()[3][2], '“Recap reel”: Bigger date');
  sql('DELETE FROM media_notices');
  // A plain edit says nothing; giving it to someone else tells that person.
  const other = ok(await task(head));
  sql('DELETE FROM media_notices');
  ok(await task(head, { p_id: other, p_brief: 'New text' }));
  assert.deepEqual(notices(), []);
  ok(await task(head, { p_id: other, p_assignee: P.timur }));
  assert.deepEqual(notices().map(([who, kind]) => [who, kind]), [['mate2', 'new']]);
  assert.equal((await rows(timur, 'media_notices')).length, 1);
  assert.equal((await rows(aziza, 'media_notices')).length, 0, 'only your own');
  ok(await timur.rpc('media_read_notices'));
  assert.equal(sql('SELECT count(*) FROM media_notices WHERE read_at IS NOT NULL'), '1');
});

test('reminders: due tomorrow to the member, overdue to the heads, each once', async () => {
  const soon = ok(await task(head, { p_deadline: day(1), p_title: 'Soon' }));
  const late = ok(await task(head, { p_title: 'Late' }));
  ok(await task(head, { p_deadline: day(2), p_title: 'Later' }));
  const sent = await submitted({ p_title: 'Sent' });
  sql(`UPDATE media_tasks SET deadline = '${day(-1)}' WHERE id IN ('${late}', '${sent}'); DELETE FROM media_notices; SELECT media_daily(); SELECT media_daily();`);
  assert.deepEqual(notices().map(([who, kind, body]) => [who, kind, body.match(/“(.+?)”/)[1]]), [['mate1', 'due', 'Soon'], ['captain', 'overdue', 'Late'], ['mate4', 'overdue', 'Late']]);
  // A new deadline earns a new reminder.
  ok(await task(head, { p_id: late, p_deadline: day(1), p_title: 'Late' }));
  sql('DELETE FROM media_notices; SELECT media_daily();');
  assert.deepEqual(notices().map(([who, kind]) => [who, kind]), [['mate1', 'due']]);
  assert.ok(soon);
  assert.equal(sql("SELECT schedule FROM cron.job WHERE jobname = 'media-daily'"), '0 5 * * *');
});

test('phones: only people on the list, only while they are on it', async () => {
  const save = (c, n, endpoint = at(n)) => c.rpc('media_save_device', { p_endpoint: endpoint, p_p256dh: P256, p_auth: AUTH });
  const claim = async () => ok(await admin.rpc('media_push_claim'));
  no(await save(outsider, 'x'));
  no(await save(anon(), 'x'));
  no(await save(aziza, 'x', 'https://evil.example/x'), null, 'only push services');
  ok(await save(head, 'helium', 'https://push.helium.computer/wpush/v2/a')); // Helium has its own push server
  ok(await head.rpc('media_delete_device', { p_endpoint: 'https://push.helium.computer/wpush/v2/a' }));
  ok(await save(aziza, 'aziza')); ok(await save(timur, 'timur')); ok(await save(owner, 'owner'));
  assert.equal((await aziza.from('media_devices').select('endpoint')).data.length, 1);
  assert.ok((await aziza.from('media_devices').select('auth')).error);
  const id = ok(await task(head));
  const due = await claim();
  assert.deepEqual(due.map((d) => [d.endpoint, d.title, d.url]), [[at('aziza'), 'New task', `/tasks/${id}`]]);
  assert.match(due[0].tag, /^[A-Za-z0-9_-]{1,32}$/, 'a push Topic');
  assert.deepEqual(await claim(), [], 'never twice');
  // Removed from the list: the app stops, and so do the notifications.
  ok(await task(head));
  ok(await head.rpc('media_remove_person', { p_id: P.aziza }));
  assert.deepEqual(await claim(), []);
  assert.deepEqual(await rows(aziza, 'media_tasks'), []);
  no(await aziza.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 5 }));
  // Too old to be news.
  ok(await task(head, { p_assignee: P.timur }));
  sql("UPDATE media_notices SET created_at = now() - interval '2 days'");
  assert.deepEqual(await claim(), []);
  // A phone that changes hands; signing out; a dead address.
  ok(await save(timur, 'owner'));
  assert.equal(sql(`SELECT email FROM media_devices WHERE endpoint = '${at('owner')}'`), TIMUR);
  ok(await owner.rpc('media_delete_device', { p_endpoint: at('owner') }));
  assert.equal(sql(`SELECT count(*) FROM media_devices WHERE endpoint = '${at('owner')}'`), '1', "not someone else's");
  ok(await admin.rpc('push_drop_dead', { p_endpoints: [at('owner'), at('timur')] }));
  assert.equal(sql('SELECT count(*) FROM media_devices'), '0', "removing Aziza removed theirs");
});

test('a member reads the public signing key, an outsider does not', async () => {
  sql("DELETE FROM vault.secrets WHERE name = 'push_vapid'");
  await admin.rpc('push_vapid_init', { p_key: { publicKey: 'pub', privateKey: { d: 's' } } });
  assert.equal((await aziza.rpc('media_public_key')).data, 'pub');
  assert.equal((await outsider.rpc('media_public_key')).data, null);
  sql("DELETE FROM vault.secrets WHERE name = 'push_vapid'");
});

test('Drive trouble: Owners hear once per problem; the key never leaves the server', async () => {
  const state = (s, tell = true) => admin.rpc('media_drive_state', { p_state: s, p_account: null, p_tell: tell });
  ok(await state('full')); ok(await state('full'));
  assert.deepEqual(notices().map(([who, kind]) => [who, kind]), [['owner', 'drive']]);
  ok(await state('ok')); ok(await state('broken'));
  assert.equal(notices().length, 2);
  assert.equal((await rows(aziza, 'media_drive', 'state'))[0].state, 'broken');
  assert.ok((await aziza.from('media_drive').select('account')).error);
  ok(await admin.rpc('media_drive_auth_set', { p_auth: { refresh_token: 'r' } }));
  assert.equal(ok(await admin.rpc('media_drive_auth_get')).refresh_token, 'r');
  ok(await admin.rpc('media_drive_auth_set', { p_auth: null }));
  assert.equal(ok(await admin.rpc('media_drive_auth_get')), null);
});

test('previews: the uploader adds one, people who see the work read it', async () => {
  const id = ok(await task(head));
  const f = ok(await aziza.rpc('media_begin_file', { p_task: id, p_name: 'a.mov', p_mime: 'video/mp4', p_size: 5 }));
  const jpg = new Blob([new Uint8Array(200)], { type: 'image/jpeg' });
  const put = (c, name, blob = jpg, type = 'image/jpeg') => c.storage.from('media-previews').upload(name, blob, { contentType: type });
  assert.ok((await put(timur, `${f.id}.jpg`)).error);
  assert.ok((await put(aziza, 'something.jpg')).error);
  assert.ok((await put(aziza, `${f.id}.jpg`, new Blob([new Uint8Array(400_000)], { type: 'image/jpeg' }))).error, 'too large');
  assert.equal((await put(aziza, `${f.id}.jpg`)).error, null);
  const read = async (c) => !(await c.storage.from('media-previews').download(`${f.id}.jpg`)).error;
  assert.deepEqual([await read(aziza), await read(head), await read(timur), await read(outsider), await read(anon())], [true, true, false, false, false]);
});
