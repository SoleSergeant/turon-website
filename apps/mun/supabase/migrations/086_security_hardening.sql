-- 086_security_hardening.sql
-- Fixes from the December 2026 security audit. Tests: e2e/hardening.test.mjs. Safe to re-run.
--  1. debaters can't set their check-in, "contacted" or email; history never overwrites another account
--  2. only owners change an admin's email (memberships follow it); the admin list is owners and leads only
--  3. MUN desk and logistics no longer read whole applications: they get two narrow functions
--  4. a delegate's name is locked once there is a decision
--  5. application files are private, and every bucket has a list of allowed file types
--  6. contact form: limit per visitor
--  7. who staff may email, and how many a day (used by the send-email function)
--  8. the pg_cron log is trimmed
--  9. two-step sign-in: once an admin has it on, admin access needs the code
-- 10. a graded position paper can't be changed or deleted by its delegate
-- 11. Vibe / Research / team applications always use the account's own email

-- 1. Debate -------------------------------------------------------------------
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
    NEW.contacted_at := NULL;
    NEW.checked_in_at := NULL;
    NEW.checked_in_by := NULL;
    NEW.status := 'pending';
    NEW.team_id := NULL;
    NEW.slot := NULL;
    -- History and certificates are matched by email, so it is always the account's own.
    NEW.email := COALESCE(lower(auth.jwt() ->> 'email'), NEW.email);
  ELSE
    NEW.admin_notes := OLD.admin_notes;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.decision_emailed_at := OLD.decision_emailed_at;
    NEW.contacted_at := OLD.contacted_at;
    NEW.status := OLD.status;
    NEW.user_id := OLD.user_id;
    NEW.email := OLD.email;
    NEW.team_id := OLD.team_id;
    NEW.slot := OLD.slot;
    -- The door desk checks in accepted debaters through set_check_in().
    IF OLD.status <> 'approved' OR NOT public.has_project_role('debate', ARRAY['desk']) THEN
      NEW.checked_in_at := OLD.checked_in_at;
      NEW.checked_in_by := OLD.checked_in_by;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_debate_guard() FROM PUBLIC, anon, authenticated;

-- Same function as 069, with one more condition: a row that belongs to another account stays as it is.
DO $$
DECLARE
  src text := pg_get_functiondef('public.record_debate_history(text, jsonb)'::regprocedure);
  fixed text;
BEGIN
  IF src LIKE '%participations.user_id = EXCLUDED.user_id%' THEN RETURN; END IF;
  fixed := regexp_replace(src, '(attended = EXCLUDED\.attended);',
    E'\\1\n    WHERE participations.user_id IS NULL OR participations.user_id = EXCLUDED.user_id;', 'g');
  IF fixed = src THEN RAISE EXCEPTION 'record_debate_history() is not the expected version'; END IF;
  EXECUTE fixed;
END $$;

-- 2. Admin accounts -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_admin_users_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- No signed-in user = SQL editor or service role.
  IF auth.uid() IS NULL OR public.is_owner() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND lower(btrim(NEW.email)) IS DISTINCT FROM lower(btrim(OLD.email)) THEN
    RAISE EXCEPTION 'Only an owner can change an admin''s email.' USING ERRCODE = '42501';
  END IF;
  IF (TG_OP = 'DELETE' OR NEW.is_active IS DISTINCT FROM OLD.is_active)
     AND EXISTS (SELECT 1 FROM public.admin_memberships m WHERE m.email = OLD.email) THEN
    RAISE EXCEPTION 'This person also has another admin role. Ask an owner.' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_admin_users_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS admin_users_guard ON public.admin_users;
CREATE TRIGGER admin_users_guard BEFORE UPDATE OR DELETE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION public.trg_admin_users_guard();

CREATE OR REPLACE FUNCTION public.is_any_lead()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_memberships m
    JOIN public.admin_users u ON u.email = m.email AND u.is_active
    WHERE m.email = lower(auth.jwt() ->> 'email') AND m.role IN ('owner', 'lead')
  );
$$;
REVOKE ALL ON FUNCTION public.is_any_lead() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_any_lead() TO authenticated;

-- MUN academics still see chairs ("Owner or MUN academics manage admin_users"); everyone sees their own row.
DROP POLICY IF EXISTS "Admins can read admin_users" ON public.admin_users;
DROP POLICY IF EXISTS "Owners and leads read admin_users" ON public.admin_users;
CREATE POLICY "Owners and leads read admin_users" ON public.admin_users
  FOR SELECT TO authenticated USING ((SELECT public.is_any_lead()));

-- 3. MUN desk and logistics -------------------------------------------------------
ALTER POLICY "Users can read own application" ON public.applications
  USING (user_id = (SELECT auth.uid()) OR email = ((SELECT auth.jwt()) ->> 'email') OR (SELECT public.is_academic_staff()));
ALTER POLICY "Users can read own volunteer application" ON public.volunteer_applications
  USING (user_id = (SELECT auth.uid()) OR email = ((SELECT auth.jwt()) ->> 'email')
         OR (SELECT public.has_project_role('mun', ARRAY['lead','academics','logistics'])));
ALTER POLICY "Staff read participations" ON public.participations
  USING ((SELECT public.is_academic_staff()));

-- Accepted delegates with a committee, and chairs: what the door needs and nothing else.
CREATE OR REPLACE FUNCTION public.mun_checkin_list()
RETURNS TABLE (kind text, id uuid, full_name text, committee_id uuid, country text, role text, payment_status text, checked_in_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_project_role('mun', ARRAY['lead','academics','logistics','desk']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT 'delegate'::text, a.id, a.full_name::text, a.assigned_committee_id,
           (SELECT coalesce(c.country, c.country_name)::text FROM public.country_assignments c WHERE c.application_id = a.id LIMIT 1),
           NULL::text, a.payment_status::text, a.checked_in_at
      FROM public.applications a
     WHERE a.status = 'approved' AND a.assigned_committee_id IS NOT NULL
       AND a.season = (SELECT s.number FROM public.seasons s WHERE s.is_current LIMIT 1)
    UNION ALL
    SELECT 'chair'::text, u.id, coalesce(nullif(btrim(u.full_name), ''), 'Chair')::text, u.committee_id,
           NULL::text, u.role::text, NULL::text, u.checked_in_at
      FROM public.admin_users u
     WHERE u.role IN ('chair', 'co_chair') AND u.is_active AND u.committee_id IS NOT NULL
    ORDER BY 3;
END;
$$;

-- Numbers for the MUN overview page: no names or contact details.
CREATE OR REPLACE FUNCTION public.mun_application_stats()
RETURNS TABLE (id uuid, status text, payment_status text, payment_amount numeric, assigned_committee_id uuid,
               application_type text, checked_in_at timestamptz, created_at timestamptz, decision_emailed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_project_role('mun', ARRAY['lead','academics','logistics']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT a.id, a.status::text, a.payment_status::text, a.payment_amount::numeric, a.assigned_committee_id,
           a.application_type::text, a.checked_in_at, a.created_at, a.decision_emailed_at
      FROM public.applications a
     WHERE a.season = (SELECT s.number FROM public.seasons s WHERE s.is_current LIMIT 1);
END;
$$;

-- 4. Name on an application -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_own_application_name(p_full_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := btrim(p_full_name);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF v_name IS NULL OR v_name = '' THEN RAISE EXCEPTION 'Name cannot be empty'; END IF;
  UPDATE public.applications SET full_name = v_name, updated_at = now()
   WHERE (user_id = auth.uid() OR email = auth.jwt() ->> 'email')
     AND coalesce(status, 'pending') = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Your name is locked because your application has a decision. Write to us to correct it.' USING ERRCODE = 'P0001';
  END IF;
END;
$$;

-- 5. Files ------------------------------------------------------------------------
UPDATE storage.buckets SET public = false, file_size_limit = 10485760, allowed_mime_types = ARRAY[
  'image/jpeg','image/png','image/webp','application/pdf','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] WHERE id = 'applications';
UPDATE storage.buckets SET allowed_mime_types = ARRAY[
  'image/jpeg','image/png','image/webp','image/avif','image/gif'] WHERE id = 'committees';
UPDATE storage.buckets SET allowed_mime_types = ARRAY[
  'image/jpeg','image/png','image/webp','image/avif','image/gif','application/pdf','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'video/mp4'] WHERE id = 'resources';

-- A chair opens the position papers of their own committee.
CREATE OR REPLACE FUNCTION public.can_read_paper_file(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_name LIKE 'position\_papers/%' AND EXISTS (
    SELECT 1 FROM public.position_papers p
    WHERE (p.file_url = p_name OR right(p.file_url, length(p_name) + 1) = '/' || p_name)
      AND public.is_chair_of(p.committee_id));
$$;

DROP POLICY IF EXISTS "applications auth insert" ON storage.objects;
CREATE POLICY "applications auth insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'applications' AND (storage.foldername(name))[1] IN ('photos', 'position_papers'));
DROP POLICY IF EXISTS "applications auth update" ON storage.objects;
CREATE POLICY "applications auth update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'applications' AND (owner = auth.uid() OR public.is_academic_staff()))
  WITH CHECK (bucket_id = 'applications' AND (storage.foldername(name))[1] IN ('photos', 'position_papers'));
DROP POLICY IF EXISTS "applications auth delete" ON storage.objects;
CREATE POLICY "applications auth delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'applications' AND (owner = auth.uid() OR public.is_academic_staff()));
DROP POLICY IF EXISTS "applications owner or staff read" ON storage.objects;
CREATE POLICY "applications owner or staff read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'applications' AND (owner = auth.uid() OR public.is_academic_staff() OR public.can_read_paper_file(name)));

-- 6. Contact form -------------------------------------------------------------------
-- One row per message for an hour, holding a hash of the visitor's address (not the address).
CREATE TABLE IF NOT EXISTS public.contact_rate (
  visitor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contact_rate_idx ON public.contact_rate (visitor, created_at);
ALTER TABLE public.contact_rate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_rate FROM anon, authenticated;
COMMENT ON TABLE public.contact_rate IS 'Contact form limit. Only trg_contact_rate_limit() uses it, so it has no policies on purpose.';

CREATE OR REPLACE FUNCTION public.trg_contact_rate_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h json := nullif(current_setting('request.headers', true), '')::json;
  ip text := coalesce(h ->> 'cf-connecting-ip', nullif(btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''));
  v text;
BEGIN
  IF public.is_active_admin() THEN RETURN NEW; END IF;
  IF (SELECT count(*) FROM public.contact_messages
      WHERE lower(email) = lower(NEW.email) AND created_at > now() - interval '1 hour') >= 3 THEN
    RAISE EXCEPTION 'Too many messages from this address. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  IF ip IS NOT NULL THEN
    v := encode(sha256(convert_to(ip || current_date::text, 'UTF8')), 'hex');
    DELETE FROM public.contact_rate WHERE created_at < now() - interval '1 hour';
    -- 10, not 3: a whole school can share one address.
    IF (SELECT count(*) FROM public.contact_rate WHERE visitor = v) >= 10 THEN
      RAISE EXCEPTION 'Too many messages. Please try again later.' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public.contact_rate (visitor) VALUES (v);
  END IF;
  -- A ceiling for the database only; one visitor can no longer reach it.
  IF (SELECT count(*) FROM public.contact_messages WHERE created_at > now() - interval '1 hour') >= 300 THEN
    RAISE EXCEPTION 'The contact form is busy. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_contact_rate_limit() FROM public, anon, authenticated;

-- 7. Email ----------------------------------------------------------------------------
-- Of these addresses, the ones the caller may write to: owners anyone; staff only people in their project.
CREATE OR REPLACE FUNCTION public.allowed_email_recipients(p_kind text, p_emails text[])
RETURNS TABLE (email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT public.is_owner() AS own,
           public.has_project_role('mun', ARRAY['lead','academics']) AS academic,
           public.has_project_role('mun', ARRAY['lead','academics','logistics']) AS mun,
           public.has_project_role('mun', ARRAY['lead','logistics']) AS volunteers,
           public.has_project_role('debate', ARRAY['lead','reviewer']) AS debate
  ), asked AS (SELECT DISTINCT lower(btrim(e)) AS e FROM unnest(p_emails) AS e)
  SELECT a.e FROM asked a, me
  WHERE me.own
     OR (p_kind = 'message_reply' AND me.academic AND EXISTS (SELECT 1 FROM public.contact_messages c WHERE lower(c.email) = a.e))
     OR (p_kind IN ('custom', 'seat_assigned', 'payment_reminder') AND me.mun AND (
           EXISTS (SELECT 1 FROM public.applications x WHERE lower(x.email) = a.e)
        OR EXISTS (SELECT 1 FROM public.admin_users u WHERE u.email = a.e AND u.role IN ('chair', 'co_chair'))))
     OR (p_kind = 'custom' AND me.volunteers AND EXISTS (SELECT 1 FROM public.volunteer_applications x WHERE lower(x.email) = a.e))
     OR (p_kind = 'custom' AND me.debate AND EXISTS (SELECT 1 FROM public.debate_registrations x WHERE lower(x.email) = a.e));
$$;

-- Emails the caller may still send in this 24 hours; NULL = no limit (owners).
CREATE OR REPLACE FUNCTION public.email_allowance_left()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.is_owner() THEN NULL ELSE greatest(0, 300 - coalesce((
    SELECT sum(jsonb_array_length(l.details -> 'recipients')) FROM public.activity_log l
    WHERE lower(l.actor_email) = lower(auth.jwt() ->> 'email') AND l.action = 'email_sent'
      AND l.created_at > now() - interval '24 hours'
      AND jsonb_typeof(l.details -> 'recipients') = 'array'), 0))::integer END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.mun_checkin_list()', 'public.mun_application_stats()', 'public.can_read_paper_file(text)',
    'public.allowed_email_recipients(text, text[])', 'public.email_allowance_left()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

-- 8. The Telegram timer writes a log row every 15 seconds: keep three days ----------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('trim-cron-log', '17 22 * * *',
      $job$DELETE FROM cron.job_run_details WHERE start_time < now() - interval '3 days'$job$);
  END IF;
END $$;

-- 9. Two-step sign-in ------------------------------------------------------------------------
-- True when the account has no authenticator app set up, or this sign-in passed the code.
-- Someone who hasn't set it up is not locked out; someone who has can't be let in by a password alone.
CREATE OR REPLACE FUNCTION public.two_step_ok()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', '') = 'aal2' OR NOT EXISTS (
    SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified');
$$;
REVOKE ALL ON FUNCTION public.two_step_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.two_step_ok() TO authenticated;

-- Every admin check goes through these functions, so the rule is added inside them.
-- my_memberships() stays as it is: the panel needs it to know that it should ask for the code.
DO $$
DECLARE
  f regprocedure;
  src text;
  needle text := $n$email = lower(auth.jwt() ->> 'email')$n$;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.is_owner()', 'public.has_project_role(text, text[])', 'public.is_any_admin()',
    'public.is_project_member(text)', 'public.has_admin_role(text[])', 'public.is_any_lead()',
    'public.add_admin_membership(text, text, text, text)', 'public.remove_admin_membership(uuid)']::regprocedure[] LOOP
    src := pg_get_functiondef(f);
    IF src LIKE '%two_step_ok%' THEN CONTINUE; END IF;
    IF position(needle IN src) = 0 THEN RAISE EXCEPTION '% is not the expected version', f; END IF;
    EXECUTE replace(src, needle, needle || ' AND public.two_step_ok()');
  END LOOP;
END $$;

-- 10. Position papers ------------------------------------------------------------------------
-- guard_fields (054) keeps the grade out of the delegate's hands; this closes the paper once it is graded.
CREATE OR REPLACE FUNCTION public.trg_graded_paper_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (OLD.score IS NOT NULL OR OLD.feedback IS NOT NULL OR OLD.chair_feedback IS NOT NULL OR OLD.reviewed_at IS NOT NULL)
     AND NOT (public.is_academic_staff() OR public.is_chair_of(OLD.committee_id)) THEN
    RAISE EXCEPTION 'Your paper has been reviewed, so it can''t be changed any more.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_graded_paper_lock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS graded_lock ON public.position_papers;
CREATE TRIGGER graded_lock BEFORE UPDATE OR DELETE ON public.position_papers
  FOR EACH ROW EXECUTE FUNCTION public.trg_graded_paper_lock();

-- Papers are private files now, so the row holds the file's path (their own) instead of a public link.
DO $$
DECLARE
  src text := pg_get_functiondef('public.trg_position_papers_guard()'::regprocedure);
  old_part text := $o$NEW.file_url !~* '^https://'$o$;
BEGIN
  IF src LIKE '%position_papers/%' THEN RETURN; END IF;
  IF position(old_part IN src) = 0 THEN RAISE EXCEPTION 'trg_position_papers_guard() is not the expected version'; END IF;
  EXECUTE replace(src, old_part, old_part || $n$
     AND NEW.file_url NOT LIKE 'position_papers/' || NEW.application_id || '\_%'$n$);
END $$;

-- 11. The account's email wins over a typed one, so nobody applies in someone else's name -----
DO $$
DECLARE
  src text := pg_get_functiondef('public.program_clean_profile(jsonb, text)'::regprocedure);
  old_part text := $o$coalesce(v_out ->> 'email', nullif(btrim(p_auth_email), ''))$o$;
BEGIN
  IF position(old_part IN src) > 0 THEN
    EXECUTE replace(src, old_part, $n$coalesce(nullif(btrim(p_auth_email), ''), v_out ->> 'email')$n$);
  ELSIF position($n$coalesce(nullif(btrim(p_auth_email), ''), v_out ->> 'email')$n$ IN src) = 0 THEN
    RAISE EXCEPTION 'program_clean_profile() is not the expected version';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
