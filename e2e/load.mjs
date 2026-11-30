// Load test for conference day, against the LOCAL Supabase only (see README: needs Realtime,
// so start the stack without `-x realtime`). Not part of `npm run test:e2e`.
//
//   node e2e/load.mjs            # both scenarios
//   node e2e/load.mjs mun        # chairs + delegates in live committee sessions
//   node e2e/load.mjs debate     # judges scoring at once
//
// MUN: 4 committees × 30 delegates + 2 chairs each, all signed in with the live session open.
// The chairs run a roll call, build a speakers list, put a motion to a vote and run the timer,
// all four committees at once. Each delegate screen listens the way useMunCommand does and
// re-fetches what changed. Reports realtime delivery (missed, latency) and REST latency.
// MODE=old reproduces the previous unfiltered subscriptions for comparison.
//
// Debate: JUDGES judges (default 20) score every team and vote every pairing at once, each
// save followed by the same five reads the Judging page makes; another N screens poll rankings.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { API, ANON, PASSWORD, sql, sqlRaw, resetDb, createUser, ids } from './lib/db.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(HERE, '../apps/mun/package.json'));
const { createClient } = require('@supabase/supabase-js');
if (!/127\.0\.0\.1|localhost/.test(API)) throw new Error('load.mjs only runs against the local Supabase');

const COMMITTEES = Number(process.env.COMMITTEES || 4);
const DELEGATES = Number(process.env.DELEGATES || 30); // per committee
const JUDGES = Number(process.env.JUDGES || 20);
const TEAMS = Number(process.env.TEAMS || 16);
const MODE = process.env.MODE || 'new';
// One Node process holding 128 users' connections drops some sockets through the local Docker
// proxy (UND_ERR_SOCKET); real users are separate devices. Retry those and count them apart.
// So the harness holds at most MAX_HTTP requests open at once (default 48) and measures each
// request from when it is actually sent ("server time"), not while it waits for a slot.
let socketRetries = 0;
const MAX_HTTP = Number(process.env.MAX_HTTP || 48);
let inFlight = 0;
const waiting = [];
const serverTimes = [];
const slot = () => (inFlight < MAX_HTTP ? (inFlight++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
const release = () => { const next = waiting.shift(); if (next) next(); else inFlight--; };
const retryingFetch = async (url, init) => {
  for (let n = 0; ; n++) {
    await slot();
    const t = Date.now();
    try {
      const r = await fetch(url, init);
      const body = await r.arrayBuffer();
      serverTimes.push(Date.now() - t);
      return new Response(r.status === 204 ? null : body, { status: r.status, statusText: r.statusText, headers: r.headers });
    } catch (e) {
      if (n >= 4 || !/UND_ERR_SOCKET|ECONNRESET|other side closed/.test(String(e.cause?.code || e.cause || e))) throw e;
      socketRetries++;
    } finally { release(); }
    await new Promise((r) => setTimeout(r, 50 * (n + 1)));
  }
};
const opts = { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 100 } }, global: { fetch: retryingFetch } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);
const fmt = (a) => `n=${a.length} p50=${pct(a, 0.5)}ms p95=${pct(a, 0.95)}ms max=${a.length ? Math.max(...a) : 0}ms`;

async function client(email) {
  const c = createClient(API, ANON, opts);
  const { data, error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign in ${email}: ${error.message}`);
  c.realtime.setAuth(data.session.access_token);
  return c;
}

const rest = [];
const errors = [];
async function timed(label, p) {
  const t = Date.now();
  const r = await p;
  rest.push(Date.now() - t);
  if (r.error) errors.push(`${label}: ${r.error.message}`);
  return r;
}

async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}

// ── MUN ────────────────────────────────────────────────────────────────
async function mun() {
  resetDb();
  const committees = [];
  for (let k = 0; k < COMMITTEES; k++) {
    const id = sql(`INSERT INTO committees (name) VALUES ('Load ${k}') RETURNING id`);
    const chairs = [`chair${k}a@load.local`, `chair${k}b@load.local`];
    for (const e of chairs) {
      await createUser(e, e);
      sql(`INSERT INTO admin_users (email, full_name, role, password_hash, is_active, committee_id)
           VALUES ('${e}', '${e}', 'chair', 'existing_user', true, '${id}')`);
    }
    const delegates = [];
    for (let d = 0; d < DELEGATES; d++) {
      const e = `d${k}_${d}@load.local`;
      await createUser(e, e);
      const app = sqlRaw(`INSERT INTO applications (user_id, full_name, email, phone, institution, status, assigned_committee_id, season)
           VALUES ('${ids[e]}', 'Delegate ${k}-${d}', '${e}', '+99890${String(k * 1000 + d).padStart(7, '0')}', 'School', 'approved', '${id}', 8) RETURNING id`);
      delegates.push({ email: e, app });
    }
    const session = sql(`INSERT INTO committee_sessions (committee_id, status, current_mode) VALUES ('${id}', 'active', 'roll_call') RETURNING id`);
    committees.push({ id, chairs, delegates, session });
  }
  console.log(`MUN (${MODE}): ${COMMITTEES} committees × (${DELEGATES} delegates + 2 chairs) = ${COMMITTEES * (DELEGATES + 2)} screens`);

  // Every screen signs in, loads the session and subscribes.
  const screens = [];
  for (const c of committees) {
    for (const e of [...c.chairs, ...c.delegates.map((d) => d.email)]) screens.push({ email: e, committee: c });
  }
  await inBatches(screens, 20, async (s) => {
    s.db = await client(s.email);
    s.got = { speakers: 0, attendance: 0, motions: 0, session: 0, logs: 0, votes: 0, foreign: 0 };
    s.lat = [];
    const pending = {};
    const refetch = (key, q, wait = 250) => {
      if (MODE === 'old') return timed(key, q());
      clearTimeout(pending[key]);
      pending[key] = setTimeout(() => timed(key, q()), wait);
    };
    const sid = s.committee.session;
    const note = (kind) => (payload) => {
      const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
      if (row?.session_id && row.session_id !== sid) s.got.foreign++;
      s.got[kind]++;
      const sent = Number(row?.event_data?.t ?? row?.delegate_country ?? row?.description ?? row?.current_topic);
      if (sent > 1e12) s.lat.push(Date.now() - sent);
    };
    await Promise.all([
      timed('load session', s.db.from('committee_sessions').select('*').eq('committee_id', s.committee.id).order('created_at', { ascending: false }).limit(1).maybeSingle()),
      timed('load speakers', s.db.from('speakers_list').select('*').eq('session_id', sid).order('position')),
      timed('load motions', s.db.from('motions').select('*').eq('session_id', sid).order('created_at', { ascending: false })),
      timed('load attendance', s.db.from('attendance').select('*').eq('session_id', sid)),
      ...(MODE === 'old' ? [timed('load logs', s.db.from('session_logs').select('*').eq('session_id', sid).order('created_at', { ascending: false }).limit(50))] : []),
    ]);
    const loadSpeakers = () => s.db.from('speakers_list').select('*').eq('session_id', sid).order('position');
    const loadAttendance = () => s.db.from('attendance').select('*').eq('session_id', sid);
    const loadLogs = () => s.db.from('session_logs').select('*').eq('session_id', sid).order('created_at', { ascending: false }).limit(50);
    const loadMotions = () => s.db.from('motions').select('*').eq('session_id', sid).order('created_at', { ascending: false });
    // What a delegate actually sees: a speaker added by the chair becomes visible when a fetch returns it.
    s.seen = new Set();
    s.visible = [];
    const see = (r) => { for (const row of r.data || []) if (!s.seen.has(row.id)) { s.seen.add(row.id); const t = Number(row.delegate_country); if (t > 1e12) s.visible.push(Date.now() - t); } };
    const isChair = s.email.startsWith('chair');
    let ch = s.db.channel(`c-${s.email}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'committee_sessions', filter: `committee_id=eq.${s.committee.id}` }, (p) => {
        note('session')(p);
        if (MODE === 'new' && !isChair) refetch('speakers', () => loadSpeakers().then((r) => { see(r); return r; }), 400);
      });
    if (MODE === 'new' && !isChair) {
      // Delegate screens (useMunCommand, isChair false): session row live, lists every 10s.
      s.poll = setInterval(() => { timed('poll speakers', loadSpeakers()).then(see); timed('poll motions', loadMotions()); }, 10_000);
    } else {
      const f = MODE === 'old' ? {} : { filter: `session_id=eq.${sid}` };
      ch = ch
        .on('postgres_changes', { event: '*', schema: 'public', table: 'speakers_list', ...f }, (p) => { note('speakers')(p); refetch('speakers', () => loadSpeakers().then((r) => { see(r); return r; })); })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'motions', ...f }, note('motions'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance', ...f }, (p) => { note('attendance')(p); refetch('attendance', loadAttendance); })
      // The session log is an audit trail: chair screens stopped reading it (nothing shows it).
      if (MODE === 'old') ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'session_logs', ...f }, (p) => { note('logs')(p); refetch('logs', loadLogs); });
      if (MODE === 'old') ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'votes' }, note('votes'));
    }
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error(`subscribe timeout ${s.email}`)), 20000);
      ch.subscribe((st) => { if (st === 'SUBSCRIBED') { clearTimeout(to); res(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { clearTimeout(to); rej(new Error(`${st} ${s.email}`)); } });
    });
  });
  console.log(`  all ${screens.length} screens subscribed; initial loads ${fmt(rest)}`);
  rest.length = 0;
  await sleep(1500);

  // The chairs work, all committees at the same time.
  const t0 = Date.now();
  const chairWrites = [];
  const write = async (label, p, c) => { const t = Date.now(); const r = await p; chairWrites.push(Date.now() - t); if (r.error) errors.push(`chair ${label}: ${r.error.message}`); else if (c) c.sent[label] = (c.sent[label] || 0) + 1; return r; };
  await Promise.all(committees.map(async (c) => {
    c.sent = {};
    const chair = screens.find((s) => s.email === c.chairs[0]).db;
    const sid = c.session;
    // Roll call: one click per delegate.
    for (const d of c.delegates) {
      await write('attendance', chair.from('attendance').upsert({ session_id: sid, application_id: d.app, status: 'present_voting', is_voting: true }, { onConflict: 'session_id,application_id' }), c);
      await sleep(80);
    }
    await write('log', chair.from('session_logs').insert({ session_id: sid, event_type: 'roll_call', message: 'Roll call done', event_data: { t: Date.now() } }), c);
    // Speakers list: 15 delegates added quickly, then the list reordered.
    const added = [];
    for (const d of c.delegates.slice(0, 15)) {
      const r = await write('speaker', chair.from('speakers_list').insert({ session_id: sid, application_id: d.app, delegate_name: d.email, delegate_country: String(Date.now()), position: added.length, status: 'waiting' }).select('id').single(), c);
      if (!r.error) added.push(r.data.id);
      await sleep(120);
    }
    await Promise.all(added.map((id, i) => write('reorder', chair.from('speakers_list').update({ position: added.length - i }).eq('id', id), c)));
    // A motion put to a vote: the chair records every delegate's vote, then the tally.
    const m = await write('motion', chair.from('motions').insert({ session_id: sid, motion_type: 'moderated_caucus', proposer_name: 'Chair', description: String(Date.now()), status: 'voting' }).select('id').single(), c);
    if (!m.error) {
      for (const d of c.delegates) { await write('vote', chair.from('votes').insert({ motion_id: m.data.id, application_id: d.app, vote: 'for' }), c); await sleep(40); }
      await write('tally', chair.from('motions').update({ status: 'passed', votes_for: c.delegates.length }).eq('id', m.data.id), c);
    }
    // Timer: start/pause a few times.
    for (let i = 0; i < 6; i++) {
      await write('timer', chair.from('committee_sessions').update({ timer_running: i % 2 === 0, timer_started_at: new Date().toISOString(), current_topic: String(Date.now()) }).eq('id', sid), c);
      await sleep(300);
    }
    // Two speakers removed (DELETE events can't be filtered: they reach everyone).
    for (const id of added.slice(0, 2)) await write('remove', chair.from('speakers_list').delete().eq('id', id), c);
  }));
  const busy = Date.now() - t0;
  await sleep(MODE === 'new' ? 12000 : 4000); // last events, re-fetches and (delegates) one more poll

  let missedSession = 0;
  let unseen = 0;
  let msgs = 0;
  let foreign = 0;
  const visible = [];
  const lat = [];
  for (const s of screens) {
    clearInterval(s.poll);
    msgs += Object.values(s.got).reduce((a, b) => a + b, 0);
    foreign += s.got.foreign;
    if (s.email.startsWith('chair')) continue;
    const w = s.committee.sent;
    if (s.got.session < (w.timer || 0)) missedSession += (w.timer || 0) - s.got.session;
    unseen += Math.max(0, (w.speaker || 0) - [...s.visible].length);
    visible.push(...s.visible);
    lat.push(...s.lat);
  }
  const limited = (() => { try { return execFileSync('docker', ['logs', '--since', `${Math.ceil((Date.now() - t0) / 1000) + 5}s`, 'supabase_realtime_turontest'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').filter((l) => /RateLimit/.test(l)).length; } catch { return '?'; } })();
  console.log(`  chairs worked for ${(busy / 1000).toFixed(1)}s; chair writes ${fmt(chairWrites)}`);
  console.log(`  realtime: ${msgs} messages to all screens (${foreign} from other committees); rate-limit hits in the Realtime log: ${limited}`);
  console.log(`  delegates: ${missedSession} session updates missed; ${unseen} new speakers never shown`);
  console.log(`  session update → delegate screen ${fmt(lat.filter((x) => x >= 0))}`);
  console.log(`  new speaker → visible on a delegate screen ${fmt(visible)}`);
  console.log(`  re-fetches and polls ${fmt(rest)}`);
  for (const s of screens) s.db.removeAllChannels();
}

// ── Debate judging ─────────────────────────────────────────────────────
async function debate() {
  resetDb();
  const teams = [];
  for (let i = 0; i < TEAMS; i++) teams.push(sql(`INSERT INTO debate_teams (label, name) VALUES ('${String.fromCharCode(65 + (i % 26))}${i >= 26 ? i : ''}', 'Team ${i}') RETURNING id`));
  const judges = [];
  for (let j = 0; j < JUDGES; j++) {
    const e = `judge${j}@load.local`;
    await createUser(e, e);
    sql(`INSERT INTO admin_users (email, full_name, role, password_hash, is_active) VALUES ('${e}', 'Judge ${j}', 'staff', 'existing_user', true);
         INSERT INTO admin_memberships (email, project, role) VALUES ('${e}', 'debate', 'judge');`);
    judges.push(e);
  }
  const debaters = [];
  for (let r = 0; r < TEAMS * 3; r++) {
    const e = `debater${r}@load.local`;
    await createUser(e, e);
    debaters.push(sqlRaw(`INSERT INTO debate_registrations (user_id, full_name, email, phone, institution, status, team_id, agreed_to_rules)
            VALUES ('${ids[e]}', 'Debater ${r}', '${e}', '+99891${String(r).padStart(7, '0')}', 'School', 'approved', '${teams[r % TEAMS]}', true) RETURNING id`));
  }
  // One-on-one round: debaters paired off.
  const pairings = [];
  for (let i = 0; i + 1 < debaters.length; i += 2) pairings.push({ id: sql(`INSERT INTO debate_pairings (round, position, a_id, b_id) VALUES (1, ${i / 2}, '${debaters[i]}', '${debaters[i + 1]}') RETURNING id`), a: debaters[i] });
  console.log(`Debate: ${JUDGES} judges scoring ${TEAMS} teams and voting ${pairings.length} pairings at once`);
  const loadEvent = (db) => Promise.all([
    timed('teams', db.from('debate_teams').select('id, label, name, position').order('label')),
    timed('roster', db.rpc('debate_roster')),
    timed('pairings', db.from('debate_pairings').select('id, round, position, a_id, b_id').order('round').order('position')),
    timed('scores', db.from('debate_scores').select('*')),
    timed('votes', db.from('debate_pair_votes').select('*')),
  ]);
  const dbs = await inBatches(judges, 10, async (e) => ({ e, db: await client(e), id: ids[e] }));
  await Promise.all(dbs.map((j) => loadEvent(j.db)));
  rest.length = 0;
  let stop = false;
  // Half the judges keep the Rankings tab open (polls every 10s; here every 2s to stress it).
  const pollers = dbs.slice(0, Math.ceil(JUDGES / 2)).map(async (j) => { while (!stop) { await loadEvent(j.db); await sleep(2000); } });
  const saves = [];
  const t0 = Date.now();
  await Promise.all(dbs.map(async (j) => {
    for (const team of teams) {
      const t = Date.now();
      const r = await j.db.from('debate_scores').upsert({ judge_id: j.id, judge_name: j.e, team_id: team, scores: { Content: 8, Style: 7 }, total: 15, updated_at: new Date().toISOString() }, { onConflict: 'judge_id,team_id' });
      saves.push(Date.now() - t);
      if (r.error) errors.push(`score: ${r.error.message}`);
      await loadEvent(j.db); // the page reloads after each save
    }
    for (const p of pairings) {
      const t = Date.now();
      const r = await j.db.from('debate_pair_votes').upsert({ judge_id: j.id, judge_name: j.e, pairing_id: p.id, winner_id: p.a, updated_at: new Date().toISOString() }, { onConflict: 'judge_id,pairing_id' });
      saves.push(Date.now() - t);
      if (r.error) errors.push(`vote: ${r.error.message}`);
    }
  }));
  stop = true;
  await Promise.all(pollers);
  const n = Number(sql(`SELECT count(*) FROM debate_scores`));
  console.log(`  ${JUDGES * TEAMS} score sheets + ${JUDGES * pairings.length} votes in ${((Date.now() - t0) / 1000).toFixed(1)}s; saved rows: ${n}/${JUDGES * TEAMS}`);
  console.log(`  saves ${fmt(saves)}`);
  console.log(`  reads ${fmt(rest)}`);
}

const which = process.argv[2];
if (!which || which === 'mun') await mun();
rest.length = 0;
if (!which || which === 'debate') await debate();
console.log(`HTTP server time (all requests) ${fmt(serverTimes)}; local socket retries (harness, not the app): ${socketRetries}`);
console.log(errors.length ? `ERRORS (${errors.length}):\n  ${[...new Set(errors)].slice(0, 10).join('\n  ')}` : 'No errors.');
resetDb();
process.exit(errors.length ? 1 : 0);
