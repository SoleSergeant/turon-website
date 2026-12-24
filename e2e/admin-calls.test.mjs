// The database calls behind admin buttons that no page test presses: seats, corrections, attendance
// and past awards. Called through the API, because Supabase's rules there (such as "no DELETE
// without WHERE") don't apply when a function is tried in SQL.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { sql, as, anon } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';

const T = (n) => `${n}@test.local`;
let F, committee, staff, seat;
const ok = ({ data, error }) => { assert.ifError(error); return data; };
before(async () => {
  F = await fixtures();
  committee = sql(`SELECT assigned_committee_id FROM applications WHERE id = '${F.app1}'`);
  sql(`DELETE FROM country_assignments WHERE true`);
  sql(`UPDATE committees SET countries = ARRAY['Côte d''Ivoire', 'Uzbekistan'] WHERE id = '${committee}'`);
  sql(`SET session_replication_role = replica; UPDATE applications SET payment_status = 'paid' WHERE id IN ('${F.app1}', '${F.app2}')`);
  staff = await as(T('mun.academics'));
});

test('a delegate gets a seat, another country, and is taken out again', async () => {
  seat = ok(await staff.rpc('assign_seat', { p_application_id: F.app1, p_committee_id: committee, p_country: "Côte d'Ivoire", p_country_code: 'ci' }));
  assert.equal(sql(`SELECT country_name FROM country_assignments WHERE application_id = '${F.app1}'`), "Côte d'Ivoire");
  const twice = await staff.rpc('assign_seat', { p_application_id: F.app2, p_committee_id: committee, p_country: "Côte d'Ivoire", p_country_code: 'ci' });
  assert.ok(twice.error, 'one country, one delegate');
  ok(await staff.rpc('change_seat_country', { p_assignment_id: seat.id, p_country: 'Uzbekistan', p_country_code: 'uz' }));
  assert.equal(sql(`SELECT country_name FROM country_assignments WHERE application_id = '${F.app1}'`), 'Uzbekistan');
  ok(await staff.rpc('unassign_seat', { p_assignment_id: seat.id }));
  assert.equal(sql(`SELECT count(*) FROM country_assignments WHERE application_id = '${F.app1}'`), '0');
});

test("a delegate's details are corrected; a stranger can't", async () => {
  const args = { p_id: F.app1, p_full_name: "Gulnoza O'ktamova", p_email: T('delegate1'), p_phone: '+998901234567', p_institution: 'Школа 5', p_country: 'Uzbekistan', p_payment_status: 'pending' };
  ok(await staff.rpc('update_delegate_info', args));
  assert.equal(sql(`SELECT full_name || '|' || institution FROM applications WHERE id = '${F.app1}'`), "Gulnoza O'ktamova|Школа 5");
  for (const c of [anon(), await as(T('delegate2')), await as(T('mun.desk'))]) assert.ok((await c.rpc('update_delegate_info', { ...args, p_full_name: 'X' })).error);
  assert.equal(sql(`SELECT full_name FROM applications WHERE id = '${F.app1}'`), "Gulnoza O'ktamova");
});

test('attendance and a past award, by owners; the award moves to one person', async () => {
  const owner = await as(T('owner'));
  const add = (n) => sql(`INSERT INTO participations (email, full_name, event, role, season, committee, attended) VALUES ('${T(n)}', '${n}', 'TuronMUN Season 7', 'delegate', 7, 'UNGA', false) RETURNING id`);
  const a = add('delegate1'), b = add('delegate2');
  ok(await owner.rpc('set_participation_attended', { p_id: a, p_attended: true }));
  assert.equal(sql(`SELECT attended FROM participations WHERE id = '${a}'`), 't');
  for (const id of [a, b]) ok(await owner.rpc('set_past_award', { p_season: 7, p_committee: 'UNGA', p_award: 'Best Delegate', p_participation: id }));
  assert.equal(sql(`SELECT string_agg(full_name, ',') FROM participations WHERE award = 'Best Delegate'`), 'delegate2');
  ok(await owner.rpc('set_past_award', { p_season: 7, p_committee: 'UNGA', p_award: 'Best Delegate', p_participation: null }));
  assert.equal(sql(`SELECT count(*) FROM participations WHERE award = 'Best Delegate'`), '0');
  assert.ok((await (await as(T('delegate1'))).rpc('set_participation_attended', { p_id: b, p_attended: true })).error);
});

test('people search and the public debate numbers answer', async () => {
  const lead = await as(T('mun.lead'));
  assert.ok(ok(await lead.rpc('search_users_for_admin', { search_query: 'delegate' })).length);
  const stranger = await (await as(T('nobody'))).rpc('search_users_for_admin', { search_query: 'delegate' });
  assert.ok(stranger.error || !stranger.data?.length, 'strangers find nobody');
  ok(await anon().rpc('debate_side_stats'));
  ok(await anon().rpc('debate_public_results'));
  ok(await (await as(T('debater1'))).rpc('my_debate_assignment'));
});
