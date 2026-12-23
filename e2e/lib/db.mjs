// Test database helpers: talk to the LOCAL Supabase only (never turon-one).
// Setup is in e2e/README.md (supabase start + migrations + baseline dump).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(HERE, '../../apps/mun/package.json'));
const { createClient } = require('@supabase/supabase-js');

export const API = process.env.SUPABASE_LOCAL || 'http://127.0.0.1:54321';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API)) {
  throw new Error(`Refusing to run tests against ${API}: local Supabase only`);
}
// Well-known keys of every local `supabase start` stack (not secrets).
export const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
export const SERVICE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
export const PASSWORD = 'Test-pass-2026';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(API, SERVICE, opts);
export const anon = () => createClient(API, ANON, opts);

const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER || 'supabase_db_turontest';

// Run SQL as postgres inside the local DB container. Returns stdout (tuples only).
export function sql(text) {
  return execFileSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-v', 'ON_ERROR_STOP=1', '-At', '-q', '-c', 'SET client_min_messages = warning', '-f', '-'], { input: text, encoding: 'utf8' }).trim();
}

// Empty every table, then put back the rows the migrations create (seasons, form settings...).
export function resetDb() {
  const baseline = readFileSync(join(HERE, '../.state/baseline.sql'), 'utf8');
  sql(`
    DO $$ DECLARE t text; BEGIN
      SELECT string_agg(format('public.%I', tablename), ', ') INTO t FROM pg_tables WHERE schemaname = 'public';
      EXECUTE 'TRUNCATE ' || t || ' RESTART IDENTITY CASCADE';
    END $$;
    TRUNCATE auth.users CASCADE;
    SET session_replication_role = replica;
    ${baseline.replace(/^SELECT pg_catalog\.set_config\('search_path', '', false\);$/m, '')}
    SET session_replication_role = DEFAULT;
  `);
}

// The test cast. Staff: [email, name, [[project, role], ...]].
export const STAFF = [
  ['owner@test.local', 'Olim Owner', [['all', 'owner']]],
  ['mun.lead@test.local', 'Malika MUN Lead', [['mun', 'lead']]],
  ['mun.academics@test.local', 'Akmal Academics', [['mun', 'academics']]],
  ['mun.logistics@test.local', 'Lola Logistics', [['mun', 'logistics']]],
  ['mun.desk@test.local', 'Dilshod MUN Desk', [['mun', 'desk']]],
  ['debate.lead@test.local', 'Bekzod Debate Lead', [['debate', 'lead']]],
  ['debate.reviewer@test.local', 'Rano Debate Reviewer', [['debate', 'reviewer']]],
  ['debate.judge@test.local', 'Jasur Judge', [['debate', 'judge']]],
  ['debate.judge2@test.local', 'Javohir Judge', [['debate', 'judge']]],
  ['debate.desk@test.local', 'Diyor Debate Desk', [['debate', 'desk']]],
  ['vibe.lead@test.local', 'Vali Vibe Lead', [['vibe', 'lead']]],
  ['vibe.reviewer@test.local', 'Vasila Vibe Reviewer', [['vibe', 'reviewer']]],
  ['vibe.desk@test.local', 'Vohid Vibe Desk', [['vibe', 'desk']]],
  ['research.lead@test.local', 'Ra\'no Research Lead', [['research', 'lead']]],
  ['research.reviewer@test.local', 'Rustam Research Reviewer', [['research', 'reviewer']]],
  ['team.director@test.local', 'Diana Director', [['team', 'director']]],
];
export const USERS = [
  'chair@test.local', 'cochair@test.local',
  'delegate1@test.local', 'delegate2@test.local', 'delegate3@test.local',
  'captain@test.local', 'mate1@test.local', 'mate2@test.local', 'mate3@test.local', 'mate4@test.local',
  'solo@test.local', 'student@test.local', 'student2@test.local',
  'debater1@test.local', 'debater2@test.local', 'debater3@test.local', 'debater4@test.local',
  'volunteer@test.local', 'nobody@test.local',
];

export const ids = {};

export async function createUser(email, name) {
  const { data, error } = await admin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name || email.split('@')[0] },
  });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  ids[email] = data.user.id;
  return data.user.id;
}

// Fresh DB with every account above (staff with their memberships).
export async function seed() {
  resetDb();
  for (const [email, name, roles] of STAFF) {
    await createUser(email, name);
    sql(`INSERT INTO public.admin_users (email, full_name, role, password_hash, is_active)
         VALUES ('${email}', '${name.replace(/'/g, "''")}', 'staff', 'existing_user', true);
         ${roles.map(([p, r]) => `INSERT INTO public.admin_memberships (email, project, role) VALUES ('${email}', '${p}', '${r}');`).join('\n')}`);
  }
  for (const email of USERS) await createUser(email);
  return ids;
}

// A signed-in client for one of the accounts.
const sessions = {};
export async function as(email) {
  if (!email) return anon();
  if (!sessions[email]) {
    const c = anon();
    const { data, error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
    if (error) throw new Error(`sign in ${email}: ${error.message}`);
    sessions[email] = data.session.access_token;
  }
  return createClient(API, ANON, { ...opts, global: { headers: { Authorization: `Bearer ${sessions[email]}` } } });
}
export const forgetSessions = () => { for (const k of Object.keys(sessions)) delete sessions[k]; };

// Fixture rows that skip the app's guard triggers (e.g. "Please sign in to apply").
export const sqlRaw = (text) => sql(`SET session_replication_role = replica;\n${text}`);
