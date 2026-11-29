-- 069_admin_memberships.sql
-- Per-project admin access (docs/ADMIN_V2_SPEC.md, sections 1 and 2).
--
-- One person = one admin_users row (name, is_active) + any number of
-- admin_memberships rows (project, role). An owner (project 'all') passes every
-- check. MUN chairs / co-chairs stay as before (admin_users.role + committee_id).
--
-- Make the first owner (SQL editor, once; put in your own email and name):
--   with u as (insert into public.admin_users (email, full_name, role, password_hash, is_active) values (lower('you@example.com'), 'Your Name', 'staff', 'existing_user', true) on conflict (email) do update set is_active = true returning email) insert into public.admin_memberships (email, project, role, created_by) select email, 'all', 'owner', 'sql editor' from u on conflict do nothing;
--
-- Safe to re-run.

-- ── admin_users: staff rows get role 'staff' ─────────────────────────
ALTER TABLE public.admin_users DROP CONSTRAINT IF EXISTS admin_users_role_check;
ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_role_check
  CHECK (role::text = ANY (ARRAY['staff','sg','academics','logistics','registration','chair','co_chair','judge'])) NOT VALID;

-- ── admin_memberships ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_memberships (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      text NOT NULL,
  project    text NOT NULL,
  role       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text,
  CONSTRAINT admin_memberships_email_lower CHECK (email = lower(btrim(email))),
  CONSTRAINT admin_memberships_pair CHECK (
       (project = 'all'      AND role = 'owner')
    OR (project = 'mun'      AND role IN ('lead','academics','logistics','desk'))
    OR (project = 'debate'   AND role IN ('lead','reviewer','judge','desk'))
    OR (project = 'vibe'     AND role IN ('lead','reviewer','desk'))
    OR (project = 'research' AND role IN ('lead','reviewer'))
  ),
  CONSTRAINT admin_memberships_unique UNIQUE (email, project, role),
  -- A membership can't outlive its admin_users row (renames follow it).
  CONSTRAINT admin_memberships_email_fkey FOREIGN KEY (email)
    REFERENCES public.admin_users(email) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS admin_memberships_project_idx ON public.admin_memberships (project, role);

ALTER TABLE public.admin_memberships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_memberships FROM anon;

-- ── Helper functions ─────────────────────────────────────────────────
-- All read the signed-in email from the JWT; an inactive admin_users row
-- switches every membership of that person off.

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_memberships m
    JOIN public.admin_users u ON u.email = m.email AND u.is_active
    WHERE m.email = lower(auth.jwt() ->> 'email')
      AND m.project = 'all' AND m.role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_project_role(p_project text, p_roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_owner() OR EXISTS (
    SELECT 1 FROM public.admin_memberships m
    JOIN public.admin_users u ON u.email = m.email AND u.is_active
    WHERE m.email = lower(auth.jwt() ->> 'email')
      AND m.project = p_project AND m.role = ANY (p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_project_member(p_project text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_owner() OR EXISTS (
    SELECT 1 FROM public.admin_memberships m
    JOIN public.admin_users u ON u.email = m.email AND u.is_active
    WHERE m.email = lower(auth.jwt() ->> 'email') AND m.project = p_project
  );
$$;

CREATE OR REPLACE FUNCTION public.is_any_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_memberships m
    JOIN public.admin_users u ON u.email = m.email AND u.is_active
    WHERE m.email = lower(auth.jwt() ->> 'email')
  );
$$;

CREATE OR REPLACE FUNCTION public.my_memberships()
RETURNS TABLE(project text, role text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.project, m.role
  FROM public.admin_memberships m
  JOIN public.admin_users u ON u.email = m.email AND u.is_active
  WHERE m.email = lower(auth.jwt() ->> 'email')
  ORDER BY CASE m.project WHEN 'all' THEN 0 WHEN 'mun' THEN 1 WHEN 'debate' THEN 2 WHEN 'vibe' THEN 3 ELSE 4 END, m.role;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.is_owner()', 'public.has_project_role(text, text[])', 'public.is_project_member(text)',
    'public.is_any_admin()', 'public.my_memberships()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

-- ── Legacy names, re-defined on memberships ──────────────────────────
-- They keep their existing grants (CREATE OR REPLACE keeps the ACL), so the
-- policies on anon-readable tables that call them keep working.

-- MUN check. Old names: sg/admin/superadmin → lead, registration → desk;
-- 'judge' means a Turon Debate judge; chair/co_chair still read admin_users.
CREATE OR REPLACE FUNCTION public.has_admin_role(roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_owner()
    OR EXISTS (
      SELECT 1 FROM public.admin_memberships m
      JOIN public.admin_users u ON u.email = m.email AND u.is_active
      WHERE m.email = lower(auth.jwt() ->> 'email')
        AND (
          (m.project = 'mun' AND m.role = ANY (ARRAY(
             SELECT CASE r WHEN 'sg' THEN 'lead' WHEN 'admin' THEN 'lead' WHEN 'superadmin' THEN 'lead'
                           WHEN 'registration' THEN 'desk' ELSE r END
             FROM unnest(roles) AS r)))
          OR (m.project = 'debate' AND m.role = 'judge' AND 'judge' = ANY (roles))
        )
    )
    OR (roles && ARRAY['chair','co_chair'] AND EXISTS (
      SELECT 1 FROM public.admin_users
      WHERE email = lower(auth.jwt() ->> 'email') AND is_active AND role::text = ANY (roles)
    ));
$$;

CREATE OR REPLACE FUNCTION public.is_sg()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_owner();
$$;

CREATE OR REPLACE FUNCTION public.is_academic_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_project_role('mun', ARRAY['lead','academics']);
$$;

-- Guards the MUN tables only: Vibe / Research / Debate staff don't see delegates.
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_project_member('mun');
$$;

-- Results, standings, pairings, scores: debate lead, reviewer, judge.
CREATE OR REPLACE FUNCTION public.can_see_debate_event()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_project_role('debate', ARRAY['lead','reviewer','judge']);
$$;

CREATE OR REPLACE FUNCTION public.is_debate_judge()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_project_role('debate', ARRAY['judge']);
$$;

-- ── admin_users ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Active admins can read admin_users" ON public.admin_users;
DROP POLICY IF EXISTS "Admins can read admin_users" ON public.admin_users;
CREATE POLICY "Admins can read admin_users" ON public.admin_users
  FOR SELECT TO authenticated USING ((SELECT public.is_any_admin()));

-- Staff rows change only through add/remove_admin_membership (or an owner).
-- MUN lead / academics still manage chair and co-chair accounts.
DROP POLICY IF EXISTS "SG or Academics manage admin_users" ON public.admin_users;
DROP POLICY IF EXISTS "Owner or MUN academics manage admin_users" ON public.admin_users;
CREATE POLICY "Owner or MUN academics manage admin_users" ON public.admin_users
  FOR ALL TO authenticated
  USING ((SELECT public.is_owner())
    OR ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])) AND role::text IN ('chair','co_chair')))
  WITH CHECK ((SELECT public.is_owner())
    OR ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])) AND role::text IN ('chair','co_chair')));

-- ── admin_memberships policies (reads only; writes go through the RPCs) ─
DROP POLICY IF EXISTS "Read own, project or all memberships" ON public.admin_memberships;
CREATE POLICY "Read own, project or all memberships" ON public.admin_memberships
  FOR SELECT TO authenticated
  USING (email = lower((SELECT auth.jwt()) ->> 'email')
    OR (SELECT public.is_owner())
    OR public.has_project_role(project, ARRAY['lead']));

-- ── MUN: contact messages, form and fees, deleting applications ──────
DROP POLICY IF EXISTS "SG can manage contact messages" ON public.contact_messages;
DROP POLICY IF EXISTS "MUN lead or academics manage contact messages" ON public.contact_messages;
CREATE POLICY "MUN lead or academics manage contact messages" ON public.contact_messages
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])))
  WITH CHECK ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])));

DROP POLICY IF EXISTS "SG can manage form settings" ON public.form_settings;
DROP POLICY IF EXISTS "MUN lead or academics manage form settings" ON public.form_settings;
CREATE POLICY "MUN lead or academics manage form settings" ON public.form_settings
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])))
  WITH CHECK ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])));

DROP POLICY IF EXISTS "SG can delete applications" ON public.applications;
DROP POLICY IF EXISTS "MUN lead or academics delete applications" ON public.applications;
CREATE POLICY "MUN lead or academics delete applications" ON public.applications
  FOR DELETE TO authenticated
  USING ((SELECT public.has_project_role('mun', ARRAY['lead','academics'])));

-- Was is_sg() (the old SG = today's MUN lead).
DROP POLICY IF EXISTS "SG can delete volunteer applications" ON public.volunteer_applications;
DROP POLICY IF EXISTS "MUN lead deletes volunteer applications" ON public.volunteer_applications;
CREATE POLICY "MUN lead deletes volunteer applications" ON public.volunteer_applications
  FOR DELETE TO authenticated
  USING ((SELECT public.has_project_role('mun', ARRAY['lead'])));

-- ── site_content: owner writes (set_vibe_status is the one exception) ─
DROP POLICY IF EXISTS "SG can edit site content" ON public.site_content;
DROP POLICY IF EXISTS "Owner edits site content" ON public.site_content;
CREATE POLICY "Owner edits site content" ON public.site_content
  FOR ALL TO authenticated
  USING ((SELECT public.is_owner())) WITH CHECK ((SELECT public.is_owner()));

-- ── Telegram: owner only ─────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['telegram_batches','telegram_outbox','telegram_sender','telegram_templates'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Academic staff manage ' || t, t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Owner manages ' || t, t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_owner())) WITH CHECK ((SELECT public.is_owner()))',
                     'Owner manages ' || t, t);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.telegram_claim_next()
RETURNS SETOF public.telegram_outbox LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can send Telegram messages' USING ERRCODE = '42501';
  END IF;
  UPDATE public.telegram_outbox
     SET status = 'failed', finished_at = now(),
         error = 'Interrupted while sending. Check in Telegram whether it arrived.'
   WHERE status = 'sending' AND claimed_at < now() - interval '10 minutes';
  RETURN QUERY
  UPDATE public.telegram_outbox o
     SET status = 'sending', claimed_at = now(), attempts = o.attempts + 1
   WHERE o.id = (
     SELECT x.id FROM public.telegram_outbox x
       JOIN public.telegram_batches b ON b.id = x.batch_id
      WHERE x.status = 'queued' AND b.status = 'active'
      ORDER BY b.created_at, x.position
      LIMIT 1
      FOR UPDATE OF x SKIP LOCKED)
  RETURNING o.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.telegram_complete(p_id uuid, p_ok boolean, p_error text DEFAULT NULL::text, p_pause boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.telegram_outbox;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can send Telegram messages' USING ERRCODE = '42501';
  END IF;
  UPDATE public.telegram_outbox
     SET status = CASE WHEN p_ok THEN 'sent' WHEN p_pause THEN 'queued' ELSE 'failed' END,
         error = CASE WHEN p_ok THEN NULL ELSE p_error END,
         finished_at = CASE WHEN p_pause AND NOT p_ok THEN NULL ELSE now() END
   WHERE id = p_id RETURNING * INTO r;
  IF NOT FOUND THEN RETURN; END IF;

  IF p_ok AND r.recipient_id IS NOT NULL THEN
    IF r.recipient_type = 'delegate' THEN
      UPDATE public.applications SET contacted = true, contacted_at = now() WHERE id = r.recipient_id;
    ELSIF r.recipient_type = 'debater' THEN
      UPDATE public.debate_registrations SET contacted_at = now() WHERE id = r.recipient_id;
    END IF;
  END IF;

  IF p_pause THEN
    UPDATE public.telegram_batches SET status = 'paused', note = p_error WHERE id = r.batch_id;
  ELSIF NOT EXISTS (SELECT 1 FROM public.telegram_outbox WHERE batch_id = r.batch_id AND status IN ('queued', 'sending')) THEN
    UPDATE public.telegram_batches SET status = 'done' WHERE id = r.batch_id AND status = 'active';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.telegram_heartbeat(p_state text, p_message text DEFAULT NULL::text, p_account text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can run the sender' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.telegram_sender (id, last_seen, state, message, account)
  VALUES (1, now(), p_state, p_message, p_account)
  ON CONFLICT (id) DO UPDATE SET last_seen = now(), state = EXCLUDED.state, message = EXCLUDED.message,
    account = coalesce(EXCLUDED.account, public.telegram_sender.account);
END;
$$;

-- ── Turon Debate ─────────────────────────────────────────────────────
-- registrations: lead manages; reviewer reads + decides; desk uses
-- debate_checkin_list() (no contact details); judges use debate_roster().
DROP POLICY IF EXISTS "SG or Academics manage debate registrations" ON public.debate_registrations;
DROP POLICY IF EXISTS "Staff read debate registrations" ON public.debate_registrations;
DROP POLICY IF EXISTS "Debate lead or reviewer read registrations" ON public.debate_registrations;
DROP POLICY IF EXISTS "Debate lead manages registrations" ON public.debate_registrations;
DROP POLICY IF EXISTS "Debate reviewer decides registrations" ON public.debate_registrations;
CREATE POLICY "Debate lead or reviewer read registrations" ON public.debate_registrations
  FOR SELECT TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead','reviewer'])));
CREATE POLICY "Debate lead manages registrations" ON public.debate_registrations
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead'])))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead'])));
CREATE POLICY "Debate reviewer decides registrations" ON public.debate_registrations
  FOR UPDATE TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['reviewer'])))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['reviewer'])));

-- teams: read by lead/reviewer/judge (can_see_debate_event, existing policy); lead manages.
DROP POLICY IF EXISTS "SG or Academics manage teams" ON public.debate_teams;
DROP POLICY IF EXISTS "Staff read debate teams" ON public.debate_teams;
DROP POLICY IF EXISTS "Debate lead manages teams" ON public.debate_teams;
CREATE POLICY "Debate lead manages teams" ON public.debate_teams
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead'])))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead'])));

-- pairings = starting a round: lead or judge.
DROP POLICY IF EXISTS "SG or Academics manage pairings" ON public.debate_pairings;
DROP POLICY IF EXISTS "Debate lead or judge manage pairings" ON public.debate_pairings;
CREATE POLICY "Debate lead or judge manage pairings" ON public.debate_pairings
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead','judge'])))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead','judge'])));

-- scores / votes: judges (and the lead) write their own; the lead enters paper
-- sheets and clears; reading stays on can_see_debate_event().
DROP POLICY IF EXISTS "Judges write their own scores" ON public.debate_scores;
DROP POLICY IF EXISTS "SG or Academics clear scores" ON public.debate_scores;
DROP POLICY IF EXISTS "SG or Academics enter paper scores" ON public.debate_scores;
DROP POLICY IF EXISTS "Debate lead manages scores" ON public.debate_scores;
CREATE POLICY "Judges write their own scores" ON public.debate_scores
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead','judge'])) AND judge_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead','judge'])) AND judge_id = (SELECT auth.uid()));
CREATE POLICY "Debate lead manages scores" ON public.debate_scores
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead'])))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead'])));

DROP POLICY IF EXISTS "Judges write their own votes" ON public.debate_pair_votes;
DROP POLICY IF EXISTS "SG or Academics clear votes" ON public.debate_pair_votes;
DROP POLICY IF EXISTS "SG or Academics enter paper votes" ON public.debate_pair_votes;
DROP POLICY IF EXISTS "Debate lead manages votes" ON public.debate_pair_votes;
CREATE POLICY "Judges write their own votes" ON public.debate_pair_votes
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead','judge'])) AND judge_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead','judge'])) AND judge_id = (SELECT auth.uid()));
CREATE POLICY "Debate lead manages votes" ON public.debate_pair_votes
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('debate', ARRAY['lead'])))
  WITH CHECK ((SELECT public.has_project_role('debate', ARRAY['lead'])));

-- Debate certificates live in participations (role debater / judge).
DROP POLICY IF EXISTS "Debate lead reads debate participations" ON public.participations;
CREATE POLICY "Debate lead reads debate participations" ON public.participations
  FOR SELECT TO authenticated
  USING (role IN ('debater','judge') AND (SELECT public.has_project_role('debate', ARRAY['lead'])));

-- Registration guard: the debate lead and reviewers may set status / notes.
CREATE OR REPLACE FUNCTION public.trg_debate_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cfg jsonb;
  deadline text;
BEGIN
  IF public.has_project_role('debate', ARRAY['lead','reviewer']) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    -- site_content only holds what an admin changed; the site's default is "open, no deadline".
    SELECT value INTO cfg FROM public.site_content WHERE key = 'debate';
    deadline := NULLIF(cfg ->> 'registration_deadline', '');
    IF COALESCE((cfg ->> 'registration_open')::boolean, true) = false
       OR (deadline IS NOT NULL AND now() >= deadline::timestamptz) THEN
      RAISE EXCEPTION 'Registration is closed.' USING ERRCODE = 'P0001';
    END IF;
    NEW.admin_notes := NULL;
    NEW.reviewed_at := NULL;
    NEW.decision_emailed_at := NULL;
    NEW.status := 'pending';
    NEW.team_id := NULL;
    NEW.slot := NULL;
  ELSE
    NEW.admin_notes := OLD.admin_notes;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.decision_emailed_at := OLD.decision_emailed_at;
    NEW.status := OLD.status;
    NEW.user_id := OLD.user_id;
    NEW.team_id := OLD.team_id;
    NEW.slot := OLD.slot;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_debate_guard() FROM PUBLIC, anon, authenticated;

-- Check-in at the door.
--   delegate        MUN lead / academics / logistics / desk
--   chair           a MUN chair or co-chair: same MUN roles;
--                   a debate judge (admin_users id): debate lead / desk
--   debater         debate lead / desk (approved registrations only)
CREATE OR REPLACE FUNCTION public.set_check_in(p_kind text, p_id uuid, p_checked boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid;
  v_at    timestamptz := CASE WHEN p_checked THEN now() ELSE NULL END;
  v_mun   boolean := public.has_project_role('mun', ARRAY['lead','academics','logistics','desk']);
  v_deb   boolean := public.has_project_role('debate', ARRAY['lead','desk']);
  v_row   public.admin_users;
BEGIN
  SELECT id INTO v_admin FROM public.admin_users WHERE email = lower(auth.jwt() ->> 'email');

  IF p_kind = 'delegate' THEN
    IF NOT v_mun THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
    UPDATE public.applications
      SET checked_in_at = v_at, checked_in_by = CASE WHEN p_checked THEN v_admin END
      WHERE id = p_id;
  ELSIF p_kind = 'chair' THEN
    SELECT * INTO v_row FROM public.admin_users WHERE id = p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Person not found'; END IF;
    IF v_row.role IN ('chair', 'co_chair') THEN
      IF NOT v_mun THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
    ELSIF v_row.role = 'judge' OR EXISTS (
            SELECT 1 FROM public.admin_memberships m
            WHERE m.email = v_row.email AND m.project = 'debate' AND m.role = 'judge') THEN
      IF NOT v_deb THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
    ELSE
      RAISE EXCEPTION 'Only chairs and judges are checked in here';
    END IF;
    UPDATE public.admin_users
      SET checked_in_at = v_at, checked_in_by = CASE WHEN p_checked THEN v_admin END
      WHERE id = p_id;
  ELSIF p_kind = 'debater' THEN
    IF NOT v_deb THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
    UPDATE public.debate_registrations
      SET checked_in_at = v_at, checked_in_by = CASE WHEN p_checked THEN v_admin END
      WHERE id = p_id AND status = 'approved';
  ELSE
    RAISE EXCEPTION 'Unknown kind %', p_kind;
  END IF;
  RETURN v_at;
END;
$$;
REVOKE ALL ON FUNCTION public.set_check_in(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_check_in(text, uuid, boolean) TO authenticated;

-- The debate door list without contact details (debate lead / desk).
-- kind 'debater' → id is debate_registrations.id; kind 'judge' → admin_users.id
-- (pass it to set_check_in as 'debater' / 'chair').
CREATE OR REPLACE FUNCTION public.debate_checkin_list()
RETURNS TABLE(kind text, id uuid, full_name text, institution text, team_id uuid, team_label text, team_name text, checked_in_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_project_role('debate', ARRAY['lead','desk']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT 'debater'::text, r.id, r.full_name, r.institution, r.team_id, t.label, t.name, r.checked_in_at
      FROM public.debate_registrations r
      LEFT JOIN public.debate_teams t ON t.id = r.team_id
     WHERE r.status = 'approved'
    UNION ALL
    SELECT 'judge'::text, u.id, coalesce(nullif(btrim(u.full_name::text), ''), u.email::text), NULL::text, NULL::uuid, NULL::text, NULL::text, u.checked_in_at
      FROM public.admin_users u
     WHERE u.is_active AND (u.role = 'judge' OR EXISTS (
             SELECT 1 FROM public.admin_memberships m
             WHERE m.email = u.email AND m.project = 'debate' AND m.role = 'judge'))
    ORDER BY 1, 3;
END;
$$;
REVOKE ALL ON FUNCTION public.debate_checkin_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.debate_checkin_list() TO authenticated;

-- Debate history / certificates: debate lead. Judges come from memberships.
CREATE OR REPLACE FUNCTION public.record_debate_history(p_event text, p_awards jsonb DEFAULT '{}'::jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_n integer := 0;
  v_k integer;
BEGIN
  IF NOT public.has_project_role('debate', ARRAY['lead']) THEN
    RAISE EXCEPTION 'Only the Turon Debate lead can save debate history' USING ERRCODE = '42501';
  END IF;
  IF nullif(trim(p_event), '') IS NULL THEN
    RAISE EXCEPTION 'Event name is required';
  END IF;

  INSERT INTO public.participations (user_id, email, full_name, event, role, committee, award, attended)
  SELECT DISTINCT ON (lower(r.email))
         r.user_id, lower(r.email), r.full_name, trim(p_event), 'debater',
         CASE WHEN t.id IS NOT NULL THEN
           'Team ' || t.label || coalesce(' · ' || nullif(trim(t.name), ''), '') || coalesce(' (' || nullif(trim(t.position), '') || ')', '')
         END,
         nullif(trim(p_awards ->> r.id::text), ''),
         CASE WHEN r.checked_in_at IS NOT NULL
                OR EXISTS (SELECT 1 FROM public.debate_scores s WHERE s.team_id = r.team_id)
                OR EXISTS (SELECT 1 FROM public.debate_pairings p JOIN public.debate_pair_votes v ON v.pairing_id = p.id
                            WHERE r.id IN (p.a_id, p.b_id))
              THEN true END
    FROM public.debate_registrations r
    LEFT JOIN public.debate_teams t ON t.id = r.team_id
   WHERE r.status = 'approved'
   ORDER BY lower(r.email), r.created_at DESC
  ON CONFLICT (email, event, role) DO UPDATE
    SET user_id = EXCLUDED.user_id, full_name = EXCLUDED.full_name, committee = EXCLUDED.committee,
        award = EXCLUDED.award, attended = EXCLUDED.attended;
  GET DIAGNOSTICS v_k = ROW_COUNT; v_n := v_n + v_k;

  INSERT INTO public.participations (user_id, email, full_name, event, role, attended)
  SELECT au.id, lower(u.email), coalesce(nullif(trim(u.full_name), ''), u.email), trim(p_event), 'judge',
         CASE WHEN u.checked_in_at IS NOT NULL
                OR EXISTS (SELECT 1 FROM public.debate_scores s WHERE s.judge_id = au.id)
                OR EXISTS (SELECT 1 FROM public.debate_pair_votes v WHERE v.judge_id = au.id)
              THEN true END
    FROM public.admin_users u
    LEFT JOIN auth.users au ON lower(au.email) = lower(u.email)
   WHERE u.is_active AND u.email IS NOT NULL
     AND (u.role = 'judge' OR EXISTS (
           SELECT 1 FROM public.admin_memberships m
           WHERE m.email = u.email AND m.project = 'debate' AND m.role = 'judge'))
  ON CONFLICT (email, event, role) DO UPDATE
    SET user_id = EXCLUDED.user_id, full_name = EXCLUDED.full_name, attended = EXCLUDED.attended;
  GET DIAGNOSTICS v_k = ROW_COUNT; v_n := v_n + v_k;

  PERFORM public.log_activity('debate_history_saved', 'participation', trim(p_event),
    format('Saved %s to participation history (%s rows)', trim(p_event), v_n));
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.record_debate_history(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_debate_history(text, jsonb) TO authenticated;

-- ── Membership RPCs ──────────────────────────────────────────────────
-- Owner: any valid (project, role). A project lead: only reviewer / desk in
-- their own project. Creates the admin_users row when missing.
CREATE OR REPLACE FUNCTION public.add_admin_membership(p_email text, p_full_name text, p_project text, p_role text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email  text := lower(btrim(coalesce(p_email, '')));
  v_name   text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_owner  boolean := public.is_owner();
  v_user   public.admin_users;
  v_id     uuid;
BEGIN
  IF v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address' USING ERRCODE = '22023';
  END IF;
  IF NOT (
       (p_project = 'all'      AND p_role = 'owner')
    OR (p_project = 'mun'      AND p_role IN ('lead','academics','logistics','desk'))
    OR (p_project = 'debate'   AND p_role IN ('lead','reviewer','judge','desk'))
    OR (p_project = 'vibe'     AND p_role IN ('lead','reviewer','desk'))
    OR (p_project = 'research' AND p_role IN ('lead','reviewer'))
  ) THEN
    RAISE EXCEPTION 'There is no % level in %', p_role, p_project USING ERRCODE = '22023';
  END IF;
  IF NOT v_owner THEN
    IF NOT EXISTS (
         SELECT 1 FROM public.admin_memberships m
         JOIN public.admin_users u ON u.email = m.email AND u.is_active
         WHERE m.email = lower(auth.jwt() ->> 'email') AND m.project = p_project AND m.role = 'lead')
       OR p_role NOT IN ('reviewer','desk') THEN
      RAISE EXCEPTION 'Only an owner can add this level' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_user FROM public.admin_users WHERE email = v_email;
  IF NOT FOUND THEN
    INSERT INTO public.admin_users (email, full_name, role, password_hash, is_active)
    VALUES (v_email, coalesce(v_name, split_part(v_email, '@', 1)), 'staff', 'existing_user', true);
  ELSIF NOT coalesce(v_user.is_active, false) THEN
    IF NOT v_owner THEN
      RAISE EXCEPTION '% is switched off. Ask an owner to switch the account back on.', v_email USING ERRCODE = '42501';
    END IF;
    UPDATE public.admin_users SET is_active = true, full_name = coalesce(v_name, full_name) WHERE id = v_user.id;
  ELSIF v_name IS NOT NULL AND nullif(btrim(coalesce(v_user.full_name, '')), '') IS NULL THEN
    UPDATE public.admin_users SET full_name = v_name WHERE id = v_user.id;
  END IF;

  INSERT INTO public.admin_memberships (email, project, role, created_by)
  VALUES (v_email, p_project, p_role, lower(auth.jwt() ->> 'email'))
  ON CONFLICT (email, project, role) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.admin_memberships WHERE email = v_email AND project = p_project AND role = p_role;
  ELSE
    PERFORM public.log_activity('membership_added', 'admin_membership', v_id::text,
      format('Added %s as %s %s', v_email, p_project, p_role));
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_admin_membership(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m public.admin_memberships;
BEGIN
  SELECT * INTO m FROM public.admin_memberships WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found'; END IF;
  IF NOT public.is_owner() THEN
    IF m.role NOT IN ('reviewer','desk') OR NOT EXISTS (
         SELECT 1 FROM public.admin_memberships x
         JOIN public.admin_users u ON u.email = x.email AND u.is_active
         WHERE x.email = lower(auth.jwt() ->> 'email') AND x.project = m.project AND x.role = 'lead') THEN
      RAISE EXCEPTION 'Only an owner can remove this level' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF m.project = 'all' AND NOT EXISTS (
       SELECT 1 FROM public.admin_memberships x
       JOIN public.admin_users u ON u.email = x.email AND u.is_active
       WHERE x.project = 'all' AND x.role = 'owner' AND x.id <> m.id) THEN
    RAISE EXCEPTION 'This is the last owner. Add another owner first.';
  END IF;
  DELETE FROM public.admin_memberships WHERE id = p_id;
  PERFORM public.log_activity('membership_removed', 'admin_membership', p_id::text,
    format('Removed %s as %s %s', m.email, m.project, m.role));
END;
$$;

-- Owner: everyone. A lead: the memberships of the projects they lead.
CREATE OR REPLACE FUNCTION public.list_admin_memberships()
RETURNS TABLE(id uuid, email text, full_name text, is_active boolean, project text, role text, created_at timestamptz, created_by text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.id, m.email, u.full_name::text, coalesce(u.is_active, false), m.project, m.role, m.created_at, m.created_by
  FROM public.admin_memberships m
  JOIN public.admin_users u ON u.email = m.email
  WHERE public.is_owner()
     OR EXISTS (SELECT 1 FROM public.admin_memberships x
                JOIN public.admin_users xu ON xu.email = x.email AND xu.is_active
                WHERE x.email = lower(auth.jwt() ->> 'email') AND x.role = 'lead' AND x.project = m.project)
  ORDER BY lower(coalesce(u.full_name::text, m.email)), m.project, m.role;
$$;

-- Vibe status switch (counts as opening / closing applications).
CREATE OR REPLACE FUNCTION public.set_vibe_status(p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_project_role('vibe', ARRAY['lead']) THEN
    RAISE EXCEPTION 'Only an owner or the Vibe Turon lead can change the status' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('coming_soon','open','finished') THEN
    RAISE EXCEPTION 'Unknown status %', p_status USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.site_content (key, value)
  VALUES ('vibe', jsonb_build_object('status', p_status))
  ON CONFLICT (key) DO UPDATE SET value = coalesce(public.site_content.value, '{}'::jsonb) || jsonb_build_object('status', p_status);
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.add_admin_membership(text, text, text, text)', 'public.remove_admin_membership(uuid)',
    'public.list_admin_memberships()', 'public.set_vibe_status(text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;
