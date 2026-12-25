# Admin v2: per-project access + Vibe Turon / Turon Research applications

The build spec for the four-project admin panel (admin.turon.one). The source of
who-can-do-what is the "Admin levels" sheet (summarised in the table below).
Database: Supabase project `turon-one` (ref `acqfxuvnhmmgblkmcpnh`). It holds no
real data yet, so no data migration is needed, but migrations must still be
safe to re-run (`IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP POLICY IF EXISTS`).
New migrations start at `069_`.

## 1. Who can do what

Projects: `all` (Turon as a whole), `mun`, `debate`, `vibe`, `research`.
Levels per project:

| project  | roles                                   |
|----------|-----------------------------------------|
| all      | owner                                   |
| mun      | lead, academics, logistics, desk        |
| debate   | lead, reviewer, judge, desk             |
| vibe     | lead, reviewer, desk                    |
| research | lead, reviewer                          |
| team     | director (090; team.turon.one/admin)    |

An **owner** passes every check in every project. MUN chairs/co-chairs stay as
today (`admin_users.role in ('chair','co_chair')` + `committee_id`); they are
not memberships.

| Permission | Who |
|---|---|
| Add/remove admins | owner: anyone. A project lead: only `reviewer` and `desk` in their own project (debate leads also cannot add judges or leads). |
| Seasons, activity log, team page, all website text (`site_content`) | owner |
| Applications to join the team: read, note, accept/waitlist/reject | owner, team director |
| Join form and dates, team list, team rounds; add/remove directors | owner |
| Send decision emails, export applicants (CSV) | owner |
| Start a new application round (Vibe/Research) | owner |
| Telegram (all `telegram_*` tables, every project) | owner |
| **MUN** overview/analytics | owner, lead, academics, logistics (overview) |
| MUN delegate applications, accept/waitlist/reject, chair applications, committees & seats, schedule & resources, awards & certificates | owner, lead, academics |
| MUN volunteer applications | owner, lead, logistics |
| MUN form and fees, contact messages | owner, lead, academics |
| MUN check-in | owner, lead, academics, logistics, desk |
| **Debate** see registrations, accept/waitlist/reject | owner, lead, reviewer |
| Debate teams and rounds, certificates | owner, lead |
| Debate start a round | owner, lead, judge |
| Debate score rounds | owner, lead, judge (judges may score any round) |
| Debate results and standings | owner, lead, reviewer, judge |
| Debate check-in | owner, lead, desk |
| **Vibe/Research** see applications (full answers + contact details), accept/waitlist/reject | owner, lead, reviewer |
| Vibe/Research application dates (open/close) and questions | owner, lead |
| Vibe status switch (Coming soon / Registration open / Finished) | owner, lead (counts as "dates") |
| Vibe check-in | owner, lead, desk |
| Desk anywhere | sees name, team/committee and status only, never phone/email/answers |

No scoring of applications: decisions are accept / waitlist / reject only.

## 2. Database contract

### Tables
- `admin_memberships(id uuid pk, email text not null` (stored lowercased)`, project text, role text, created_at timestamptz, created_by text)`;
  CHECK that (project, role) is one of the pairs in section 1; UNIQUE (email, project, role).
  An admin also needs an active `admin_users` row (that's where `full_name` and `is_active` live; deactivating the row switches all memberships off).
  `admin_users.role` stays for chairs; staff rows get role `'staff'` (add it to the role CHECK).
- `program_rounds(id uuid pk, project text check in ('vibe','research'), name text, opens_at timestamptz null, closes_at timestamptz null, team_max int not null default 1 check 1..10, questions jsonb not null default '[]', is_current bool default true, created_at)`.
  Only one current round per project (partial unique index). `questions` = `[{id, label, help?, type: 'short'|'long'|'choice', options?: string[], required: bool}]`.
  Questions can't change once the round has any application (trigger).
  A round is **open** when `now()` is between `opens_at` and `closes_at` (both set).
- `program_applications(id uuid pk, round_id fk, project text, captain_id uuid → auth.users, team_name text null, join_code text unique null` (6 chars, no look-alike characters; only when `team_max > 1`)`, answers jsonb, status text check in ('pending','accepted','waitlisted','rejected') default 'pending', admin_notes text, decided_by text, decided_at, decision_emailed_at, created_at, updated_at)`; UNIQUE (round_id, captain_id).
- `program_members(id uuid pk, application_id fk on delete cascade, round_id, user_id uuid, is_captain bool, full_name, email, phone, telegram, school, grade, city, checked_in_at timestamptz null, checked_in_by text, joined_at)`; UNIQUE (round_id, user_id): one team per person per round.
  Research: always one member (the applicant). Vibe: 1..team_max members; alone is fine.

### Helper functions (SECURITY DEFINER, STABLE, `SET search_path = public`)
- `is_owner()`, `has_project_role(p_project text, p_roles text[])` (owner always true), `is_project_member(p_project text)`, `is_any_admin()`.
- `my_memberships()` → `table(project text, role text)` for the signed-in user (+ `('all','owner')` rows as stored).
- Legacy names keep working for the MUN tables, re-defined on memberships:
  - `has_admin_role(roles text[])` = MUN check; translate old names: `sg/admin/superadmin → lead`, `registration → desk`, `academics`, `logistics`, `judge → debate judge`.
  - `is_sg()` = `is_owner()`. Policies that must stay open to the MUN lead/academics (contact_messages, form_settings, applications delete) are rewritten to `has_project_role('mun', ...)`.
  - `is_academic_staff()` = `has_project_role('mun', array['lead','academics'])`.
  - `is_active_admin()` = `is_project_member('mun')` (it guards MUN tables; Vibe staff must not see MUN delegates).
  - Debate functions/policies (`can_see_debate_event`, `is_debate_judge`, debate_* tables, `debate_registrations`, debate check-in) move to `has_project_role('debate', ...)` per section 1.
  - `telegram_*` → `is_owner()`. `site_content` write → `is_owner()`.
- RPCs (SECURITY DEFINER, check the caller themselves, `GRANT EXECUTE ... TO authenticated` only):
  - `add_admin_membership(p_email, p_full_name, p_project, p_role)` / `remove_admin_membership(p_id)`: rules in section 1; creates the `admin_users` row if missing. Writes to `activity_log` if it exists.
  - `list_admin_memberships()`: owner sees all; a lead sees their project's.
  - `set_vibe_status(p_status)`: owner or vibe lead; updates only `status` inside `site_content` key `vibe` (insert the row from `{}` if missing; the app merges with code defaults).
  - Applicant side: `apply_to_round(p_round_id, p_team_name, p_answers jsonb, p_profile jsonb)`, `update_my_application(p_application_id, p_team_name, p_answers)`, `update_my_profile(p_member_id, p_profile)`, `join_team(p_code, p_profile)`, `leave_team(p_application_id)`, `remove_team_member(p_member_id)` (captain), `my_program_applications(p_project)` (returns my application(s) with members, status and the round's name/dates). All writes only while the round is open and the application is `pending`; team size ≤ `team_max`; a person can't be in two teams of one round. `p_profile` = `{full_name, email, phone, telegram, school, grade, city}` (email defaults to the auth email).
  - Staff side: `decide_program_application(p_id, p_status, p_note)` (owner/lead/reviewer of that project), `program_checkin_list(p_round_id)` → name, team, status, checked_in_at only (owner/lead/desk), `set_program_check_in(p_member_id, p_checked bool)` (owner/lead/desk; only accepted teams).
  - `start_program_round(p_project, p_name, p_team_max)` (owner): makes it current, copies the previous round's questions.
  - `update_program_round(p_round_id, p_opens_at, p_closes_at, p_questions, p_team_max)` (owner/lead; questions locked once applications exist).
- RLS: `program_rounds` readable by everyone (the public form needs questions); writes only through the RPCs. `program_applications` / `program_members`: the applicant reads own rows (captain or member); owner/lead/reviewer of the project read all of that project; no direct writes from the client except through RPCs (staff updates of `admin_notes` may use a policy for lead/reviewer). Desk never selects these tables directly.
- Revoke EXECUTE from `anon` on every new function except what the public pages need (`program_rounds` is a table read, so none).

## 3. App contract (apps/mun)
- `useAdminRole` keeps its export for old pages but is built on `my_memberships()`: it exposes `memberships`, `isOwner`, `can(project, roles)` and a legacy MUN `role` (`owner or mun lead → 'sg'`, `academics`, `logistics`, `desk → 'registration'`, debate `judge → 'judge'`).
- `src/lib/adminNav.ts`: four projects (TuronMUN, Turon Debate, Vibe Turon, Turon Research) + shared groups; every tab declares `{ project, roles }`; the switcher shows only projects the user is in. `AdminRoute` takes the same `{ project, roles }`. Keep `tests/adminNav.test.ts` passing (update it).
- New admin pages:
  - **Accounts** (`/accounts`): owner sees everyone, grouped by person, with their memberships; leads see and manage only Reviewer/Desk in their project. Add by email + name + project + level.
  - **Applications** (`/vibe/applications`, `/research/applications`): list (search, status filter, counts), detail panel (team, members with contact details, answers matched to questions, admin note), Accept / Waitlist / Reject. Owner-only: CSV export and the decision email.
  - **Round** (`/vibe/round`, `/research/round`): dates (open/close), questions editor (add, edit, reorder, remove; read-only with a note once applications exist), team size (Vibe), Vibe status switch (`set_vibe_status`). Owner-only: "Start a new round".
  - **Check-in** (`/vibe/check-in`): accepted teams, name + team + status, tick to check in.
- Public pages:
  - `vibe.turon.one/apply` (and `/vibe/apply` on the app host): sign in (reuse existing auth pages and return to /apply), then either "Apply" (captain: profile + team name + questions; alone is fine) or "Join a team" (code + profile). After that: status, the join code to share, members (captain can remove; members can leave) while the round is open. Closed round → a clear message. The Vibe landing's Register button goes to `/apply` when `registration_url` is empty.
  - `research.turon.one/apply`: its own four-step form since 2026-12-25 (`pages/research/ResearchApply.tsx`), individual only (no team, no code). Route it in root `middleware.js` + `vercel.json` to the React app with the MUN app's headers; the static research site keeps its CSP.
- Copy: plain English, no "part of Turon" / "a Turon project" wording, no exclamation marks, no AI-sounding filler. Vibe Turon is "a hackathon", never "vibeathon".
- Email (`supabase/functions/send-email`): switch from Resend to Gmail SMTP on port 465 (`denomailer` or similar), secrets `GMAIL_USER`, `GMAIL_APP_PASSWORD`, optional `EMAIL_FROM_NAME`. Same request format as today. Program decision emails are allowed for owners only (the function checks the caller).
- Telegram server sender: built 2026-11-30 (migrations 072 + 073, Edge Functions `telegram-send` and `telegram-login`, pg_cron every 15 s; login from the admin page, session in Vault); the desktop app is retired. Setup and behaviour: `docs/TELEGRAM_SENDER_SETUP.md`. Telegram admin pages are owner-only.

## 4. Deviations and additions (database builder, migrations 069 + 070)
No spec name was renamed. Additions and choices the spec left open:

- **Return types.** `add_admin_membership` → `uuid` (the membership id; adding an existing one returns its id). `list_admin_memberships()` → `table(id, email, full_name, is_active, project, role, created_at, created_by)`. `apply_to_round` / `join_team` → `uuid` (application id). `start_program_round` → `uuid`. `set_program_check_in` → `timestamptz` (null when unticked). Others return `void`.
- **`my_program_applications(p_project)`** returns one `jsonb` array: `[{ id, round_id, round_name, opens_at, closes_at, team_max, is_open, is_current, project, team_name, join_code, status, answers, is_captain, my_member_id, created_at, updated_at, members: [{ id, is_captain, full_name, joined_at, is_me, + email/phone/telegram/school/grade/city on your own row only }] }]`. `admin_notes` is not included.
- **`program_checkin_list(p_round_id)`** → `table(member_id, application_id, full_name, team_name, status, is_captain, checked_in_at)`, accepted applications only.
- **`decide_program_application`**: `p_status` null = keep status (save the note only); `p_note` null = keep the note, `''` clears it. A real status change sets `decided_by/decided_at` and clears `decision_emailed_at` so the new decision can be emailed.
- **New: `mark_program_decision_emailed(p_ids uuid[])`** (owner only) stamps `decision_emailed_at` after the email goes out.
- **New: `debate_checkin_list()`** (debate owner/lead/desk) → `table(kind 'debater'|'judge', id, full_name, institution, team_id, team_label, team_name, checked_in_at)`; no phone/email. The debate desk no longer reads `debate_registrations` directly, so the debate check-in page must use this list (`id` goes to `set_check_in('debater'|'chair', id, …)`). Judges are now debate `judge` memberships (admin_users role `staff`), not `admin_users.role = 'judge'`.
- **New: `program_app_visible(uuid)`** (internal policy helper, authenticated only). Internal non-callable helpers: `program_round_open`, `program_new_join_code`, `program_check_questions`, `program_clean_answers`, `program_clean_profile`.
- **`update_program_round`**: `p_questions` / `p_team_max` null = keep; null dates = not set (closed). Team size can't drop below the biggest team. Research is always `team_max = 1`. A round is open only while it is current and `opens_at <= now() < closes_at`.
- **`leave_team`**: a captain alone withdraws (deletes) the application; a captain with teammates must remove them first. Captain is never removable.
- **Profiles**: `full_name` required; email defaults to the sign-in email; length limits on every field. Answers: only known question ids are kept; required, choice options and length (500 short/choice, 5000 long) are checked.
- **Policies the spec didn't name**: owner can delete program applications (members cascade). `admin_users` is readable by any active admin (was MUN staff only). Debate: lead manages registrations/teams/scores/votes; reviewer reads registrations and may UPDATE them (accept/waitlist/reject, notes); lead **and judges** manage pairings (= start a round); judges and lead write their own scores/votes; `can_see_debate_event()` = debate lead/reviewer/judge. Debate lead reads debater/judge rows in `participations` and runs `record_debate_history`. MUN volunteer delete moved from `is_sg()` (now owner) to MUN lead. `admin_memberships.email` has a FK to `admin_users(email)` (ON UPDATE/DELETE CASCADE).
- **Known gap (spec-mandated):** `is_active_admin()` = any MUN membership, so the **MUN desk** still reads full `applications` rows (as the old registration role did). Hiding MUN contact details from the desk needs a MUN check-in RPC later.
- **Applicants read their application only through `my_program_applications()`** (migration 071). The direct select policies on `program_applications` / `program_members` are staff-only (owner, project lead, reviewer), plus your own member row, so applicants never see `admin_notes` or a teammate's contact details.
- **Email (`send-email`)**: decision kinds (`decision_accepted`, `decision_rejected`, `debate_decision`, `program_decision`) are owner only, per section 1 ("Send decision emails: owner"). MUN and debate decision buttons should be hidden for non-owners. `seat_assigned`/`payment_reminder`: MUN lead/academics/logistics; `message_reply`: MUN lead/academics; `custom`: MUN lead/academics/logistics or debate lead/reviewer; unknown kinds: owner. When Gmail fails part-way the function answers 200 with the sent addresses in `delivered`, the rest in `skipped` and the reason in `error`.

## 5. Review fixes (071 + app)
- `071_admin_v2_fixes.sql`: applicants no longer select `program_applications` / `program_members` directly (see above).
- Debate check-in reads `debate_checkin_list()` (judges from memberships, no contact details). Judging shows only Rankings to debate reviewers.
- Decision emails and applicant CSV exports are shown to owners only (Delegates, Debate registrations, Vibe/Research applications).
- `sendEmails()` throws `EmailError` when send-email reports a part-way Gmail failure (`error` + `skipped`), so pages record who was emailed and show the rest as not sent.
