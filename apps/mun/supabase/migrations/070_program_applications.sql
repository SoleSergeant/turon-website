-- 070_program_applications.sql
-- Shared application system for Vibe Turon (teams) and Turon Research
-- (individuals). docs/ADMIN_V2_SPEC.md, section 2.
--
--   program_rounds        one current round per project; questions as jsonb
--   program_applications  one per team (Vibe) or person (Research); the captain applies
--   program_members       the people on it; one team per person per round
--
-- Applicants and staff write only through the RPCs below. Safe to re-run.

-- ── Tables ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.program_rounds (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project    text NOT NULL CHECK (project IN ('vibe','research')),
  name       text NOT NULL,
  opens_at   timestamptz,
  closes_at  timestamptz,
  team_max   int NOT NULL DEFAULT 1 CHECK (team_max BETWEEN 1 AND 10),
  questions  jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(questions) = 'array'),
  is_current boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (project <> 'research' OR team_max = 1),
  CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS program_rounds_one_current ON public.program_rounds (project) WHERE is_current;

CREATE TABLE IF NOT EXISTS public.program_applications (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id            uuid NOT NULL REFERENCES public.program_rounds(id) ON DELETE CASCADE,
  project             text NOT NULL CHECK (project IN ('vibe','research')),
  captain_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_name           text,
  join_code           text UNIQUE CHECK (join_code IS NULL OR join_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  answers             jsonb NOT NULL DEFAULT '{}'::jsonb,
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','waitlisted','rejected')),
  admin_notes         text,
  decided_by          text,
  decided_at          timestamptz,
  decision_emailed_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (round_id, captain_id)
);
CREATE INDEX IF NOT EXISTS program_applications_project_idx ON public.program_applications (project, status);
CREATE INDEX IF NOT EXISTS program_applications_captain_idx ON public.program_applications (captain_id);

CREATE TABLE IF NOT EXISTS public.program_members (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.program_applications(id) ON DELETE CASCADE,
  round_id       uuid NOT NULL REFERENCES public.program_rounds(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_captain     boolean NOT NULL DEFAULT false,
  full_name      text NOT NULL,
  email          text,
  phone          text,
  telegram       text,
  school         text,
  grade          text,
  city           text,
  checked_in_at  timestamptz,
  checked_in_by  text,
  joined_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (round_id, user_id)
);
CREATE INDEX IF NOT EXISTS program_members_application_idx ON public.program_members (application_id);
CREATE INDEX IF NOT EXISTS program_members_user_idx ON public.program_members (user_id);

ALTER TABLE public.program_rounds       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_members      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.program_rounds FROM anon;
GRANT SELECT ON public.program_rounds TO anon;
REVOKE ALL ON public.program_applications, public.program_members FROM anon;

-- ── Triggers ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_program_rounds_lock_questions()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.questions IS DISTINCT FROM OLD.questions
     AND EXISTS (SELECT 1 FROM public.program_applications WHERE round_id = OLD.id) THEN
    RAISE EXCEPTION 'The questions can''t change once someone has applied.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS program_rounds_lock_questions ON public.program_rounds;
CREATE TRIGGER program_rounds_lock_questions BEFORE UPDATE ON public.program_rounds
  FOR EACH ROW EXECUTE FUNCTION public.trg_program_rounds_lock_questions();

CREATE OR REPLACE FUNCTION public.trg_program_applications_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.project := (SELECT project FROM public.program_rounds WHERE id = NEW.round_id);
  ELSE
    NEW.round_id := OLD.round_id;
    NEW.project := OLD.project;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS program_applications_stamp ON public.program_applications;
CREATE TRIGGER program_applications_stamp BEFORE INSERT OR UPDATE ON public.program_applications
  FOR EACH ROW EXECUTE FUNCTION public.trg_program_applications_stamp();

CREATE OR REPLACE FUNCTION public.trg_program_members_round()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.round_id := (SELECT round_id FROM public.program_applications WHERE id = NEW.application_id);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS program_members_round ON public.program_members;
CREATE TRIGGER program_members_round BEFORE INSERT OR UPDATE OF application_id, round_id ON public.program_members
  FOR EACH ROW EXECUTE FUNCTION public.trg_program_members_round();

REVOKE EXECUTE ON FUNCTION public.trg_program_rounds_lock_questions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_program_applications_stamp() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_program_members_round() FROM PUBLIC, anon, authenticated;

-- ── Internal helpers (called only from the SECURITY DEFINER RPCs) ────
CREATE OR REPLACE FUNCTION public.program_round_open(r public.program_rounds)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT r.is_current AND r.opens_at IS NOT NULL AND r.closes_at IS NOT NULL
     AND now() >= r.opens_at AND now() < r.closes_at;
$$;

CREATE OR REPLACE FUNCTION public.program_new_join_code()
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE
  -- No 0/O, 1/I/L.
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code  text;
BEGIN
  LOOP
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_code := '';
    FOR i IN 0..5 LOOP
      v_code := v_code || substr(alphabet, 1 + (get_byte(v_bytes, i) % length(alphabet)), 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.program_applications WHERE join_code = v_code);
  END LOOP;
  RETURN v_code;
END;
$$;

-- Validates a question list; raises on the first problem.
CREATE OR REPLACE FUNCTION public.program_check_questions(p_questions jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  q   jsonb;
  ids text[] := '{}';
  v_id text;
BEGIN
  IF jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Questions must be a list' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_questions) > 30 THEN
    RAISE EXCEPTION 'At most 30 questions' USING ERRCODE = '22023';
  END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    v_id := nullif(btrim(q ->> 'id'), '');
    IF jsonb_typeof(q) <> 'object' OR v_id IS NULL OR nullif(btrim(q ->> 'label'), '') IS NULL THEN
      RAISE EXCEPTION 'Every question needs an id and a label' USING ERRCODE = '22023';
    END IF;
    IF v_id = ANY (ids) THEN
      RAISE EXCEPTION 'Two questions share the id %', v_id USING ERRCODE = '22023';
    END IF;
    ids := ids || v_id;
    IF coalesce(q ->> 'type', '') NOT IN ('short','long','choice') THEN
      RAISE EXCEPTION 'Question "%" has an unknown type', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    IF q ->> 'type' = 'choice' AND (jsonb_typeof(q -> 'options') IS DISTINCT FROM 'array' OR jsonb_array_length(q -> 'options') = 0) THEN
      RAISE EXCEPTION 'Question "%" needs at least one option', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    IF q ? 'required' AND jsonb_typeof(q -> 'required') <> 'boolean' THEN
      RAISE EXCEPTION 'Question "%": required must be true or false', q ->> 'label' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  RETURN p_questions;
END;
$$;

-- Keeps only answers to known questions; checks required / options / length.
CREATE OR REPLACE FUNCTION public.program_clean_answers(p_questions jsonb, p_answers jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  q   jsonb;
  v   text;
  lim int;
  v_out jsonb := '{}'::jsonb;
BEGIN
  IF p_answers IS NOT NULL AND jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'Answers must be an object' USING ERRCODE = '22023';
  END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    v := nullif(btrim(coalesce(p_answers, '{}'::jsonb) ->> (q ->> 'id')), '');
    IF v IS NULL THEN
      IF coalesce((q ->> 'required')::boolean, false) THEN
        RAISE EXCEPTION 'Please answer: %', q ->> 'label' USING ERRCODE = '22023';
      END IF;
      CONTINUE;
    END IF;
    IF q ->> 'type' = 'choice' AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(q -> 'options') o WHERE o = v) THEN
      RAISE EXCEPTION 'Pick one of the options for: %', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    lim := CASE WHEN q ->> 'type' = 'long' THEN 5000 ELSE 500 END;
    IF length(v) > lim THEN
      RAISE EXCEPTION 'The answer to "%" is too long', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object(q ->> 'id', v);
  END LOOP;
  RETURN v_out;
END;
$$;

-- {full_name, email, phone, telegram, school, grade, city}; email defaults to p_auth_email.
CREATE OR REPLACE FUNCTION public.program_clean_profile(p_profile jsonb, p_auth_email text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  p  jsonb := coalesce(p_profile, '{}'::jsonb);
  f  text;
  v  text;
  lim int;
  v_out jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(p) <> 'object' THEN
    RAISE EXCEPTION 'Profile must be an object' USING ERRCODE = '22023';
  END IF;
  FOREACH f IN ARRAY ARRAY['full_name','email','phone','telegram','school','grade','city'] LOOP
    v := nullif(btrim(p ->> f), '');
    lim := CASE f WHEN 'full_name' THEN 120 WHEN 'email' THEN 200 WHEN 'phone' THEN 40 WHEN 'telegram' THEN 64
                  WHEN 'grade' THEN 20 WHEN 'city' THEN 80 ELSE 160 END;
    IF v IS NOT NULL AND length(v) > lim THEN
      RAISE EXCEPTION 'Too long: %', replace(f, '_', ' ') USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object(f, v);
  END LOOP;
  IF v_out ->> 'full_name' IS NULL THEN
    RAISE EXCEPTION 'Please enter your full name' USING ERRCODE = '22023';
  END IF;
  v_out := jsonb_set(v_out, '{email}', to_jsonb(lower(coalesce(v_out ->> 'email', nullif(btrim(p_auth_email), '')))));
  IF v_out ->> 'email' IS NULL OR v_out ->> 'email' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Please enter a valid email address' USING ERRCODE = '22023';
  END IF;
  RETURN v_out;
END;
$$;

-- Internal: only the SECURITY DEFINER RPCs (owned by postgres) call these.
REVOKE EXECUTE ON FUNCTION public.program_round_open(public.program_rounds) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.program_new_join_code() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.program_check_questions(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.program_clean_answers(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.program_clean_profile(jsonb, text) FROM PUBLIC, anon, authenticated;

-- Row visibility for program_applications: captain, member, or the
-- project's owner / lead / reviewer. (SECURITY DEFINER so the two tables'
-- policies don't recurse into each other.)
CREATE OR REPLACE FUNCTION public.program_app_visible(p_application_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.program_applications a
    WHERE a.id = p_application_id
      AND (a.captain_id = auth.uid()
           OR EXISTS (SELECT 1 FROM public.program_members m WHERE m.application_id = a.id AND m.user_id = auth.uid())
           OR public.has_project_role(a.project, ARRAY['lead','reviewer']))
  );
$$;
REVOKE ALL ON FUNCTION public.program_app_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.program_app_visible(uuid) TO authenticated;

-- ── RLS ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Anyone can read program rounds" ON public.program_rounds;
CREATE POLICY "Anyone can read program rounds" ON public.program_rounds
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Applicants and project staff read applications" ON public.program_applications;
CREATE POLICY "Applicants and project staff read applications" ON public.program_applications
  FOR SELECT TO authenticated
  USING (captain_id = (SELECT auth.uid()) OR public.program_app_visible(id));

DROP POLICY IF EXISTS "Owner deletes applications" ON public.program_applications;
CREATE POLICY "Owner deletes applications" ON public.program_applications
  FOR DELETE TO authenticated USING ((SELECT public.is_owner()));

-- Own row; the captain sees the team; project owner / lead / reviewer see all.
DROP POLICY IF EXISTS "Members, captain and project staff read members" ON public.program_members;
CREATE POLICY "Members, captain and project staff read members" ON public.program_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.program_applications a
               WHERE a.id = application_id
                 AND (a.captain_id = (SELECT auth.uid())
                      OR public.has_project_role(a.project, ARRAY['lead','reviewer']))));

-- ── Applicant RPCs ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.apply_to_round(p_round_id uuid, p_team_name text, p_answers jsonb, p_profile jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid  uuid := auth.uid();
  r      public.program_rounds;
  v_prof jsonb;
  v_ans  jsonb;
  v_team text := nullif(btrim(coalesce(p_team_name, '')), '');
  v_app  uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.program_rounds WHERE id = p_round_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Round not found'; END IF;
  IF NOT public.program_round_open(r) THEN
    RAISE EXCEPTION 'Applications are closed.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.program_members WHERE round_id = r.id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'You have already applied or joined a team in this round.' USING ERRCODE = '23505';
  END IF;
  v_prof := public.program_clean_profile(p_profile, auth.jwt() ->> 'email');
  v_ans  := public.program_clean_answers(r.questions, p_answers);
  IF r.team_max = 1 THEN v_team := NULL; END IF;
  IF v_team IS NOT NULL AND length(v_team) > 80 THEN
    RAISE EXCEPTION 'The team name is too long' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.program_applications (round_id, project, captain_id, team_name, join_code, answers)
  VALUES (r.id, r.project, v_uid, v_team, CASE WHEN r.team_max > 1 THEN public.program_new_join_code() END, v_ans)
  RETURNING id INTO v_app;

  INSERT INTO public.program_members (application_id, round_id, user_id, is_captain, full_name, email, phone, telegram, school, grade, city)
  VALUES (v_app, r.id, v_uid, true, v_prof ->> 'full_name', v_prof ->> 'email', v_prof ->> 'phone',
          v_prof ->> 'telegram', v_prof ->> 'school', v_prof ->> 'grade', v_prof ->> 'city');
  RETURN v_app;
END;
$$;

-- Captain only; while the round is open and the application is pending.
CREATE OR REPLACE FUNCTION public.update_my_application(p_application_id uuid, p_team_name text, p_answers jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a public.program_applications;
  r public.program_rounds;
  v_team text := nullif(btrim(coalesce(p_team_name, '')), '');
BEGIN
  SELECT * INTO a FROM public.program_applications WHERE id = p_application_id FOR UPDATE;
  IF NOT FOUND OR a.captain_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the captain can edit the application' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM public.program_rounds WHERE id = a.round_id;
  IF NOT public.program_round_open(r) THEN RAISE EXCEPTION 'Applications are closed.' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'pending' THEN RAISE EXCEPTION 'This application has already been decided.' USING ERRCODE = 'P0001'; END IF;
  IF r.team_max = 1 THEN v_team := NULL; END IF;
  IF v_team IS NOT NULL AND length(v_team) > 80 THEN
    RAISE EXCEPTION 'The team name is too long' USING ERRCODE = '22023';
  END IF;
  UPDATE public.program_applications
     SET team_name = v_team, answers = public.program_clean_answers(r.questions, p_answers)
   WHERE id = a.id;
END;
$$;

-- Your own member row.
CREATE OR REPLACE FUNCTION public.update_my_profile(p_member_id uuid, p_profile jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m public.program_members;
  a public.program_applications;
  r public.program_rounds;
  v_prof jsonb;
BEGIN
  SELECT * INTO m FROM public.program_members WHERE id = p_member_id;
  IF NOT FOUND OR m.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only edit your own details' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.program_applications WHERE id = m.application_id;
  SELECT * INTO r FROM public.program_rounds WHERE id = a.round_id;
  IF NOT public.program_round_open(r) THEN RAISE EXCEPTION 'Applications are closed.' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'pending' THEN RAISE EXCEPTION 'This application has already been decided.' USING ERRCODE = 'P0001'; END IF;
  v_prof := public.program_clean_profile(p_profile, auth.jwt() ->> 'email');
  UPDATE public.program_members
     SET full_name = v_prof ->> 'full_name', email = v_prof ->> 'email', phone = v_prof ->> 'phone',
         telegram = v_prof ->> 'telegram', school = v_prof ->> 'school', grade = v_prof ->> 'grade', city = v_prof ->> 'city'
   WHERE id = m.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_team(p_code text, p_profile jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid  uuid := auth.uid();
  a      public.program_applications;
  r      public.program_rounds;
  v_prof jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.program_applications
   WHERE join_code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'))
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No team has this code. Check it with your captain.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO r FROM public.program_rounds WHERE id = a.round_id;
  IF NOT public.program_round_open(r) THEN RAISE EXCEPTION 'Applications are closed.' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'pending' THEN RAISE EXCEPTION 'This team has already been decided and can''t change.' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.program_members WHERE round_id = r.id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'You are already in a team in this round. Leave it first.' USING ERRCODE = '23505';
  END IF;
  IF (SELECT count(*) FROM public.program_members WHERE application_id = a.id) >= r.team_max THEN
    RAISE EXCEPTION 'This team is full (% people).', r.team_max USING ERRCODE = 'P0001';
  END IF;
  v_prof := public.program_clean_profile(p_profile, auth.jwt() ->> 'email');
  INSERT INTO public.program_members (application_id, round_id, user_id, is_captain, full_name, email, phone, telegram, school, grade, city)
  VALUES (a.id, r.id, v_uid, false, v_prof ->> 'full_name', v_prof ->> 'email', v_prof ->> 'phone',
          v_prof ->> 'telegram', v_prof ->> 'school', v_prof ->> 'grade', v_prof ->> 'city');
  UPDATE public.program_applications SET updated_at = now() WHERE id = a.id;
  RETURN a.id;
END;
$$;

-- A member leaves. A captain alone withdraws the whole application; a
-- captain with teammates must remove them first.
CREATE OR REPLACE FUNCTION public.leave_team(p_application_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a public.program_applications;
  r public.program_rounds;
  m public.program_members;
BEGIN
  SELECT * INTO a FROM public.program_applications WHERE id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found'; END IF;
  SELECT * INTO m FROM public.program_members WHERE application_id = a.id AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'You are not on this team' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.program_rounds WHERE id = a.round_id;
  IF NOT public.program_round_open(r) THEN RAISE EXCEPTION 'Applications are closed.' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'pending' THEN RAISE EXCEPTION 'This application has already been decided.' USING ERRCODE = 'P0001'; END IF;
  IF m.is_captain THEN
    IF EXISTS (SELECT 1 FROM public.program_members WHERE application_id = a.id AND id <> m.id) THEN
      RAISE EXCEPTION 'You are the captain. Remove your teammates first, then withdraw.' USING ERRCODE = 'P0001';
    END IF;
    DELETE FROM public.program_applications WHERE id = a.id;
  ELSE
    DELETE FROM public.program_members WHERE id = m.id;
    UPDATE public.program_applications SET updated_at = now() WHERE id = a.id;
  END IF;
END;
$$;

-- The captain removes a teammate.
CREATE OR REPLACE FUNCTION public.remove_team_member(p_member_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m public.program_members;
  a public.program_applications;
  r public.program_rounds;
BEGIN
  SELECT * INTO m FROM public.program_members WHERE id = p_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
  SELECT * INTO a FROM public.program_applications WHERE id = m.application_id FOR UPDATE;
  IF a.captain_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the captain can remove teammates' USING ERRCODE = '42501';
  END IF;
  IF m.is_captain THEN RAISE EXCEPTION 'The captain can''t be removed. Use "Withdraw" instead.' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO r FROM public.program_rounds WHERE id = a.round_id;
  IF NOT public.program_round_open(r) THEN RAISE EXCEPTION 'Applications are closed.' USING ERRCODE = 'P0001'; END IF;
  IF a.status <> 'pending' THEN RAISE EXCEPTION 'This application has already been decided.' USING ERRCODE = 'P0001'; END IF;
  DELETE FROM public.program_members WHERE id = m.id;
  UPDATE public.program_applications SET updated_at = now() WHERE id = a.id;
END;
$$;

-- My application(s) for a project, newest round first, as a jsonb array:
-- [{ id, round_id, round_name, opens_at, closes_at, team_max, is_open, is_current,
--    project, team_name, join_code, status, answers, is_captain, my_member_id,
--    created_at, updated_at,
--    members: [{ id, is_captain, full_name, joined_at, is_me,
--                email, phone, telegram, school, grade, city  -- contact fields only on my own row
--              }] }]
CREATE OR REPLACE FUNCTION public.my_program_applications(p_project text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(x.j ORDER BY x.created DESC), '[]'::jsonb)
  FROM (
    SELECT r.created_at AS created, jsonb_build_object(
      'id', a.id, 'round_id', r.id, 'round_name', r.name, 'opens_at', r.opens_at, 'closes_at', r.closes_at,
      'team_max', r.team_max, 'is_open', public.program_round_open(r), 'is_current', r.is_current,
      'project', a.project, 'team_name', a.team_name, 'join_code', a.join_code, 'status', a.status,
      'answers', a.answers, 'is_captain', me.is_captain, 'my_member_id', me.id,
      'created_at', a.created_at, 'updated_at', a.updated_at,
      'members', (
        SELECT coalesce(jsonb_agg(
          jsonb_build_object('id', pm.id, 'is_captain', pm.is_captain, 'full_name', pm.full_name,
                             'joined_at', pm.joined_at, 'is_me', pm.user_id = auth.uid())
          || CASE WHEN pm.user_id = auth.uid() THEN jsonb_build_object(
               'email', pm.email, 'phone', pm.phone, 'telegram', pm.telegram,
               'school', pm.school, 'grade', pm.grade, 'city', pm.city) ELSE '{}'::jsonb END
          ORDER BY pm.is_captain DESC, pm.joined_at), '[]'::jsonb)
        FROM public.program_members pm WHERE pm.application_id = a.id)
    ) AS j
    FROM public.program_members me
    JOIN public.program_applications a ON a.id = me.application_id
    JOIN public.program_rounds r ON r.id = a.round_id
    WHERE me.user_id = auth.uid() AND a.project = p_project
  ) x;
$$;

-- ── Staff RPCs ───────────────────────────────────────────────────────
-- Accept / waitlist / reject (owner, lead, reviewer of the project).
-- p_status NULL keeps the status and only saves the note; p_note NULL keeps the note.
CREATE OR REPLACE FUNCTION public.decide_program_application(p_id uuid, p_status text, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a public.program_applications;
BEGIN
  SELECT * INTO a FROM public.program_applications WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found'; END IF;
  IF NOT public.has_project_role(a.project, ARRAY['lead','reviewer']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('pending','accepted','waitlisted','rejected') THEN
    RAISE EXCEPTION 'Unknown status %', p_status USING ERRCODE = '22023';
  END IF;
  UPDATE public.program_applications
     SET status      = coalesce(p_status, status),
         admin_notes = CASE WHEN p_note IS NULL THEN admin_notes ELSE nullif(btrim(p_note), '') END,
         decided_by  = CASE WHEN p_status IS NOT NULL AND p_status IS DISTINCT FROM a.status THEN lower(auth.jwt() ->> 'email') ELSE decided_by END,
         decided_at  = CASE WHEN p_status IS NOT NULL AND p_status IS DISTINCT FROM a.status THEN now() ELSE decided_at END,
         -- A changed decision can be emailed again.
         decision_emailed_at = CASE WHEN p_status IS NOT NULL AND p_status IS DISTINCT FROM a.status THEN NULL ELSE decision_emailed_at END
   WHERE id = p_id;
  IF p_status IS NOT NULL AND p_status IS DISTINCT FROM a.status THEN
    PERFORM public.log_activity('status_changed', a.project || '_application', p_id::text,
      format('%s application %s: %s → %s', a.project,
             coalesce(a.team_name, (SELECT full_name FROM public.program_members WHERE application_id = a.id AND is_captain LIMIT 1)),
             a.status, p_status));
  END IF;
END;
$$;

-- After the decision email went out (owner only, like the email itself).
CREATE OR REPLACE FUNCTION public.mark_program_decision_emailed(p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can send decision emails' USING ERRCODE = '42501';
  END IF;
  UPDATE public.program_applications SET decision_emailed_at = now() WHERE id = ANY (p_ids);
END;
$$;

-- Door list: members of accepted applications, no contact details or answers.
CREATE OR REPLACE FUNCTION public.program_checkin_list(p_round_id uuid)
RETURNS TABLE(member_id uuid, application_id uuid, full_name text, team_name text, status text, is_captain boolean, checked_in_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_project text;
BEGIN
  SELECT project INTO v_project FROM public.program_rounds WHERE id = p_round_id;
  IF v_project IS NULL THEN RAISE EXCEPTION 'Round not found'; END IF;
  IF NOT public.has_project_role(v_project, ARRAY['lead','desk']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT m.id, a.id, m.full_name, a.team_name, a.status, m.is_captain, m.checked_in_at
      FROM public.program_members m
      JOIN public.program_applications a ON a.id = m.application_id
     WHERE a.round_id = p_round_id AND a.status = 'accepted'
     ORDER BY lower(coalesce(a.team_name, m.full_name)), m.is_captain DESC, lower(m.full_name);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_program_check_in(p_member_id uuid, p_checked boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_project text;
  v_status  text;
  v_at      timestamptz := CASE WHEN p_checked THEN now() END;
BEGIN
  SELECT a.project, a.status INTO v_project, v_status
    FROM public.program_members m JOIN public.program_applications a ON a.id = m.application_id
   WHERE m.id = p_member_id;
  IF v_project IS NULL THEN RAISE EXCEPTION 'Person not found'; END IF;
  IF NOT public.has_project_role(v_project, ARRAY['lead','desk']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'accepted' THEN
    RAISE EXCEPTION 'Only accepted teams can be checked in' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.program_members
     SET checked_in_at = v_at, checked_in_by = CASE WHEN p_checked THEN lower(auth.jwt() ->> 'email') END
   WHERE id = p_member_id;
  RETURN v_at;
END;
$$;

-- New round (owner): becomes current, copies the previous round's questions.
CREATE OR REPLACE FUNCTION public.start_program_round(p_project text, p_name text, p_team_max int)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prev jsonb;
  v_id   uuid;
  v_max  int := CASE WHEN p_project = 'research' THEN 1 ELSE coalesce(p_team_max, 4) END;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can start a new round' USING ERRCODE = '42501';
  END IF;
  IF p_project NOT IN ('vibe','research') THEN RAISE EXCEPTION 'Unknown project %', p_project USING ERRCODE = '22023'; END IF;
  IF nullif(btrim(coalesce(p_name, '')), '') IS NULL THEN RAISE EXCEPTION 'Give the round a name' USING ERRCODE = '22023'; END IF;
  IF v_max NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Team size must be 1 to 10' USING ERRCODE = '22023'; END IF;

  SELECT questions INTO v_prev FROM public.program_rounds
   WHERE project = p_project ORDER BY is_current DESC, created_at DESC LIMIT 1;
  UPDATE public.program_rounds SET is_current = false WHERE project = p_project AND is_current;
  INSERT INTO public.program_rounds (project, name, team_max, questions, is_current)
  VALUES (p_project, btrim(p_name), v_max, coalesce(v_prev, '[]'::jsonb), true)
  RETURNING id INTO v_id;
  PERFORM public.log_activity('round_started', p_project || '_round', v_id::text, format('Started %s', btrim(p_name)));
  RETURN v_id;
END;
$$;

-- Dates, questions, team size (owner / lead). NULL questions or team_max = keep;
-- NULL dates = not set (the round is closed until both are set).
CREATE OR REPLACE FUNCTION public.update_program_round(p_round_id uuid, p_opens_at timestamptz, p_closes_at timestamptz, p_questions jsonb, p_team_max int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r       public.program_rounds;
  v_max   int;
  v_big   int;
BEGIN
  SELECT * INTO r FROM public.program_rounds WHERE id = p_round_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Round not found'; END IF;
  IF NOT public.has_project_role(r.project, ARRAY['lead']) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_opens_at IS NOT NULL AND p_closes_at IS NOT NULL AND p_closes_at <= p_opens_at THEN
    RAISE EXCEPTION 'The closing date must be after the opening date' USING ERRCODE = '22023';
  END IF;
  v_max := CASE WHEN r.project = 'research' THEN 1 ELSE coalesce(p_team_max, r.team_max) END;
  IF v_max NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Team size must be 1 to 10' USING ERRCODE = '22023'; END IF;
  SELECT max(c) INTO v_big FROM (SELECT count(*) c FROM public.program_members WHERE round_id = r.id GROUP BY application_id) t;
  IF v_big IS NOT NULL AND v_max < v_big THEN
    RAISE EXCEPTION 'A team already has % people; the team size can''t go below that', v_big USING ERRCODE = 'P0001';
  END IF;
  IF p_questions IS NOT NULL THEN
    PERFORM public.program_check_questions(p_questions);
  END IF;
  UPDATE public.program_rounds
     SET opens_at = p_opens_at, closes_at = p_closes_at, team_max = v_max,
         questions = coalesce(p_questions, questions)
   WHERE id = r.id;
  PERFORM public.log_activity('round_updated', r.project || '_round', r.id::text, format('Edited %s', r.name));
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.apply_to_round(uuid, text, jsonb, jsonb)', 'public.update_my_application(uuid, text, jsonb)',
    'public.update_my_profile(uuid, jsonb)', 'public.join_team(text, jsonb)', 'public.leave_team(uuid)',
    'public.remove_team_member(uuid)', 'public.my_program_applications(text)',
    'public.decide_program_application(uuid, text, text)', 'public.mark_program_decision_emailed(uuid[])',
    'public.program_checkin_list(uuid)', 'public.set_program_check_in(uuid, boolean)',
    'public.start_program_round(text, text, int)',
    'public.update_program_round(uuid, timestamptz, timestamptz, jsonb, int)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

-- ── Seed: the first rounds (closed until a lead sets dates) ──────────
INSERT INTO public.program_rounds (project, name, team_max, is_current, questions)
SELECT 'vibe', 'Vibe Turon 2027', 4, true, $j$[
  {"id": "idea", "label": "What do you want to build, and what problem does it solve?", "type": "long", "required": true},
  {"id": "why", "label": "Why does this problem matter to you?", "type": "long", "required": true},
  {"id": "skills", "label": "What skills does your team bring?", "help": "Design, code, research, pitching: anything counts. If you are applying alone, tell us about yourself.", "type": "long", "required": true},
  {"id": "laptop", "label": "Will you have a laptop at the event?", "type": "choice", "options": ["Yes, everyone on the team has one", "Some of us do", "No"], "required": true}
]$j$::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.program_rounds WHERE project = 'vibe');

INSERT INTO public.program_rounds (project, name, team_max, is_current, questions)
SELECT 'research', 'Turon Research — first intake', 1, true, $j$[
  {"id": "topic", "label": "What question or topic would you like to research?", "type": "long", "required": true},
  {"id": "why", "label": "Why does it interest you?", "type": "long", "required": true},
  {"id": "experience", "label": "Any research or project experience so far?", "help": "School projects, olympiads, competitions or your own reading. \"None yet\" is a fine answer.", "type": "long", "required": false},
  {"id": "heard_from", "label": "How did you hear about Turon Research?", "type": "choice", "options": ["Telegram", "Instagram", "School", "A friend", "Other"], "required": false}
]$j$::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.program_rounds WHERE project = 'research');
