// Shared test data: a MUN committee with a chair and delegates, a contact message,
// a volunteer, two debaters on teams, and open Vibe/Research rounds with one
// application each (made through the real applicant RPCs).
import assert from 'node:assert/strict';
import { seed, as, sql, sqlRaw, ids } from './db.mjs';

export async function fixtures() {
  const F = {};
  await seed();
  // Start from known committees (a fresh setup also has the four defaults from 075).
  sql(`DELETE FROM committees`);
  F.committee = sql(`INSERT INTO committees (name, total_spots, countries) VALUES ('UNSC', 15, '{France,Japan}') RETURNING id`);
  F.committee2 = sql(`INSERT INTO committees (name) VALUES ('WHO') RETURNING id`);
  sql(`INSERT INTO admin_users (email, full_name, role, password_hash, is_active, committee_id)
       VALUES ('chair@test.local', 'Chara Chair', 'chair', 'existing_user', true, '${F.committee}')`);
  F.app1 = sqlRaw(`INSERT INTO applications (user_id, full_name, email, phone, institution, status, assigned_committee_id, season)
       VALUES ('${ids['delegate1@test.local']}', 'Delia One', 'delegate1@test.local', '+998900000001', 'School 1', 'approved', '${F.committee}', 8) RETURNING id`);
  F.app2 = sqlRaw(`INSERT INTO applications (user_id, full_name, email, phone, institution, status, assigned_committee_id, season)
       VALUES ('${ids['delegate2@test.local']}', 'Delia Two', 'delegate2@test.local', '+998900000002', 'School 2', 'approved', '${F.committee2}', 8) RETURNING id`);
  sql(`INSERT INTO contact_messages (full_name, email, message) VALUES ('Guest', 'guest@test.local', 'Hello')`);
  sqlRaw(`INSERT INTO volunteer_applications (user_id, full_name, email, telegram_or_phone, location, what_you_bring, date_of_birth, commit_to_deposit, season)
       VALUES ('${ids['volunteer@test.local']}', 'Vera Volunteer', 'volunteer@test.local', '@vera', 'Fergana', 'Energy', '2009-01-01', true, 8)`);
  F.team = sql(`INSERT INTO debate_teams (label, name) VALUES ('A', 'Alpha') RETURNING id`);
  F.team2 = sql(`INSERT INTO debate_teams (label, name) VALUES ('B', 'Beta') RETURNING id`);
  F.reg1 = sqlRaw(`INSERT INTO debate_registrations (user_id, full_name, email, phone, institution, status, team_id, agreed_to_rules)
       VALUES ('${ids['debater1@test.local']}', 'Dana Debater', 'debater1@test.local', '+998900000011', 'School 3', 'approved', '${F.team}', true) RETURNING id`);
  F.reg2 = sqlRaw(`INSERT INTO debate_registrations (user_id, full_name, email, phone, institution, status, team_id, agreed_to_rules)
       VALUES ('${ids['debater2@test.local']}', 'Dima Debater', 'debater2@test.local', '+998900000012', 'School 4', 'approved', '${F.team2}', true) RETURNING id`);
  sql(`UPDATE program_rounds SET opens_at = now() - interval '1 day', closes_at = now() + interval '7 days'`);
  F.vibeRound = sql(`SELECT id FROM program_rounds WHERE project = 'vibe' AND is_current`);
  F.researchRound = sql(`SELECT id FROM program_rounds WHERE project = 'research' AND is_current`);
  const vibeAnswers = { idea: 'A bus timetable bot', why: 'Buses are late', skills: 'Code', laptop: 'Some of us do' };
  let r = await (await as('captain@test.local')).rpc('apply_to_round', { p_round_id: F.vibeRound, p_team_name: 'Bus Busters', p_answers: vibeAnswers,
    p_profile: { full_name: 'Kamol Captain', phone: '+998901112233', telegram: '@kamol', school: 'School 5', grade: '10', city: 'Fergana' } });
  assert.ifError(r.error);
  F.vibeApp = r.data;
  F.code = sql(`SELECT join_code FROM program_applications WHERE id = '${F.vibeApp}'`);
  r = await (await as('mate1@test.local')).rpc('join_team', { p_code: F.code, p_profile: { full_name: 'Mona Mate', phone: '+998905556677' } });
  assert.ifError(r.error);
  r = await (await as('student@test.local')).rpc('apply_to_round', { p_round_id: F.researchRound, p_team_name: null,
    p_answers: { wonder: 'How much water does cotton farming use?', why: 'My family farms', time: 'Yes', net: 'Yes' }, p_profile: { full_name: 'Sara Student' } });
  assert.ifError(r.error);
  F.researchApp = r.data;
  sql(`UPDATE program_applications SET admin_notes = 'internal note' WHERE id IN ('${F.vibeApp}', '${F.researchApp}')`);
  sql(`INSERT INTO telegram_templates (name, body) VALUES ('Hello', 'Hi {name}')`);
  sql(`INSERT INTO activity_log (action, entity, summary) VALUES ('test', 'test', 'seeded')`);
  return F;
}
