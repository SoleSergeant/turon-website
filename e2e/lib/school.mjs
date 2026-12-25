// A running Research School in the local database: week 3, one group with a leader, two teams.
import { sql, sqlRaw, ids, createUser } from './db.mjs';

export const GROUP = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
export const LEADER = 'leader@test.local';
// [email, name, group, team number]
export const PUPILS = [
  ['aziza@test.local', 'Aziza Karimova', GROUP, 1], ['bobur@test.local', 'Bobur Aliyev', GROUP, 1], ['charos@test.local', 'Charos Umarova', GROUP, 1],
  ['davron@test.local', 'Davron Saidov', GROUP, 2], ['elyor@test.local', 'Elyor Tosh', GROUP, null], ['feruza@test.local', 'Feruza Olimova', OTHER, 1], ['gulnoz@test.local', 'Gulnoz Nur', null, null],
];
export const app = (email) => sql(`SELECT id FROM program_applications WHERE captain_id = '${ids[email]}'`);
export const teamId = (no, group = GROUP) => sql(`SELECT id FROM research_teams WHERE group_id = '${group}' AND no = ${no}`);
export const roundId = () => sql(`SELECT id FROM program_rounds WHERE project = 'research' AND is_current`);

export async function school({ week = 3 } = {}) {
  await createUser(LEADER, 'Lola Leader');
  for (const [email, name] of PUPILS) await createUser(email, name);
  const r = roundId();
  sql(`INSERT INTO research_groups (id, round_id, name, leader_name, leader_email) VALUES ('${GROUP}', '${r}', 'Group Ipak', 'Lola Leader', '${LEADER}'), ('${OTHER}', '${r}', 'Group Paxta', NULL, NULL);
    INSERT INTO research_teams (group_id, no) VALUES ('${GROUP}', 1), ('${GROUP}', 2), ('${OTHER}', 1);
    INSERT INTO research_sessions (round_id, week, starts_at, place, join_url, recording_url, slides_url)
      SELECT '${r}', w, now() + (w - ${week}) * interval '7 days' - interval '1 day', CASE WHEN w IN (1, 8) THEN 'Fergana, test hall' END,
        'https://meet.example/w' || w, CASE WHEN w < ${week} THEN 'https://video.example/w' || w END, CASE WHEN w <= ${week} THEN 'https://slides.example/w' || w END FROM generate_series(1, 8) w;
    INSERT INTO research_rounds (round_id, files) VALUES ('${r}', '[{"title":"The sample paper","url":"https://files.example/sample"}]')
      ON CONFLICT (round_id) DO UPDATE SET files = excluded.files;`);
  for (const [email, name, group, team] of PUPILS) {
    sqlRaw(`WITH a AS (INSERT INTO program_applications (round_id, project, captain_id, status) VALUES ('${r}', 'research', '${ids[email]}', 'accepted') RETURNING id),
        m AS (INSERT INTO program_members (application_id, round_id, user_id, is_captain, full_name, email, school, grade, city) SELECT id, '${r}', '${ids[email]}', true, '${name}', '${email}', 'School 12', '10', 'Fergana' FROM a)
      INSERT INTO research_students (application_id, committed_at, adult_at, group_opened_at, group_id, team_id)
        SELECT id, now(), now(), now(), ${group ? `'${group}'` : 'NULL'}, ${team ? `(SELECT id FROM research_teams WHERE group_id = '${group}' AND no = ${team})` : 'NULL'} FROM a;`);
  }
}
