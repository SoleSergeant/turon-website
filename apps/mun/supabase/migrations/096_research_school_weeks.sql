-- 096: Turon Research, stage 2 (the eight weeks of the Research School).
--
--   research_rounds.files  the starter pack: [{ "title": …, "url": "https://…" }]
--   research_sessions      one row per week that has a date: join link, recording, slides
--   research_groups        workshop groups; the leader signs in with leader_email (no admin account)
--   research_teams         teams 1–6 of a group; they write one paper
--   research_parts         the parts of that paper; one student leads a part, or the whole team writes it
--   research_comments      what the group leader wrote in the margin
--   research_attendance    who came, per week
--
-- Students and group leaders never touch the tables; they use the functions below. The Lead writes
-- weeks and groups directly (RLS). The list of parts is repeated in lib/researchSchool.ts.

-- ── 1. Tables ────────────────────────────────────────────────────────
ALTER TABLE public.research_rounds ADD COLUMN IF NOT EXISTS files jsonb NOT NULL DEFAULT '[]'
  CHECK (jsonb_typeof(files) = 'array' AND length(files::text) <= 10000);

CREATE TABLE IF NOT EXISTS public.research_sessions (
  round_id      uuid NOT NULL REFERENCES public.program_rounds(id) ON DELETE CASCADE,
  week          int  NOT NULL CHECK (week BETWEEN 1 AND 8),
  starts_at     timestamptz,
  place         text CHECK (length(place) <= 200),
  join_url      text CHECK (join_url ~ '^https://' AND length(join_url) <= 500),
  recording_url text CHECK (recording_url ~ '^https://' AND length(recording_url) <= 500),
  slides_url    text CHECK (slides_url ~ '^https://' AND length(slides_url) <= 500),
  PRIMARY KEY (round_id, week)
);

CREATE TABLE IF NOT EXISTS public.research_groups (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id     uuid NOT NULL REFERENCES public.program_rounds(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  leader_name  text CHECK (length(leader_name) <= 120),
  leader_email text CHECK (leader_email = lower(btrim(leader_email)) AND leader_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(leader_email) <= 200),
  group_url    text CHECK (group_url ~ '^https://t\.me/' AND length(group_url) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS research_groups_round_idx ON public.research_groups (round_id);

CREATE TABLE IF NOT EXISTS public.research_teams (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.research_groups(id) ON DELETE CASCADE,
  no       int  NOT NULL CHECK (no BETWEEN 1 AND 6),
  UNIQUE (group_id, no)
);

ALTER TABLE public.research_students
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.research_groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS team_id  uuid REFERENCES public.research_teams(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS research_students_group_idx ON public.research_students (group_id);
CREATE INDEX IF NOT EXISTS research_students_team_idx ON public.research_students (team_id);

CREATE TABLE IF NOT EXISTS public.research_parts (
  team_id    uuid NOT NULL REFERENCES public.research_teams(id) ON DELETE CASCADE,
  part       text NOT NULL CHECK (part IN ('question','abstract','introduction','methods','results','discussion','conclusion','references')),
  lead_id    uuid REFERENCES public.research_students(application_id) ON DELETE SET NULL,
  body       text NOT NULL DEFAULT '' CHECK (length(body) <= 20000),
  images     text[] NOT NULL DEFAULT '{}' CHECK (cardinality(images) <= 2),
  -- draft → sent (the leader reads it) → done, or changes (the leader asked for something)
  status     text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','changes','done')),
  version    int  NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, part)
);
CREATE INDEX IF NOT EXISTS research_parts_lead_idx ON public.research_parts (lead_id);

CREATE TABLE IF NOT EXISTS public.research_comments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id     uuid NOT NULL,
  part        text NOT NULL,
  author_id   uuid,
  author_name text NOT NULL,
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (team_id, part) REFERENCES public.research_parts(team_id, part) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS research_comments_part_idx ON public.research_comments (team_id, part, created_at);

CREATE TABLE IF NOT EXISTS public.research_attendance (
  application_id uuid NOT NULL REFERENCES public.research_students(application_id) ON DELETE CASCADE,
  week           int  NOT NULL CHECK (week BETWEEN 1 AND 8),
  present        boolean NOT NULL,
  PRIMARY KEY (application_id, week)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['research_sessions','research_groups','research_teams','research_parts','research_comments','research_attendance'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['research_teams','research_parts','research_comments','research_attendance'] LOOP
    EXECUTE format('COMMENT ON TABLE public.%I IS ''No policies on purpose: read and written only through functions (096).''', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['research_sessions','research_groups'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "Research lead runs the School" ON public.%I', t);
    EXECUTE format($p$CREATE POLICY "Research lead runs the School" ON public.%I FOR ALL TO authenticated
      USING ((SELECT public.has_project_role('research', ARRAY['lead'])))
      WITH CHECK ((SELECT public.has_project_role('research', ARRAY['lead']))
        AND EXISTS (SELECT 1 FROM public.program_rounds r WHERE r.id = round_id AND r.project = 'research'))$p$, t);
  END LOOP;
END $$;

-- ── 2. Who is asking (internal, not callable from outside) ───────────
-- My place in the School: the newest round I was accepted in. After the next round starts it can only be read.
CREATE OR REPLACE FUNCTION public.research_me()
RETURNS TABLE (application_id uuid, round_id uuid, group_id uuid, team_id uuid, is_current boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, r.id, s.group_id, s.team_id, r.is_current
  FROM public.program_applications a
  JOIN public.program_rounds r ON r.id = a.round_id
  JOIN public.research_students s ON s.application_id = a.id
  WHERE a.captain_id = auth.uid() AND a.project = 'research' AND a.status = 'accepted'
  ORDER BY r.is_current DESC, r.created_at DESC LIMIT 1;
$$;

-- The Lead and Owners: every group. A group's leader: that group, while its round is the current one.
CREATE OR REPLACE FUNCTION public.research_runs_group(p_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_group IS NOT NULL AND (public.has_project_role('research', ARRAY['lead']) OR EXISTS (
    SELECT 1 FROM public.research_groups g JOIN public.program_rounds r ON r.id = g.round_id AND r.is_current
    WHERE g.id = p_group AND g.leader_email = lower(auth.jwt() ->> 'email')));
$$;

-- The School has started week N when that week's session has started; it ends a day after closing day.
CREATE OR REPLACE FUNCTION public.research_week(p_round uuid)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN max(week) = 8 AND max(starts_at) FILTER (WHERE week = 8) < now() - interval '1 day' THEN 9 ELSE coalesce(max(week), 0) END
  FROM public.research_sessions WHERE round_id = p_round AND starts_at <= now();
$$;

CREATE OR REPLACE FUNCTION public.research_sessions_json(p_round uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(s) - 'round_id' ORDER BY s.week), '[]'::jsonb) FROM public.research_sessions s WHERE s.round_id = p_round;
$$;

CREATE OR REPLACE FUNCTION public.research_team_json(p_team uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', t.id, 'no', t.no,
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', m.full_name, 'is_me', a.captain_id = auth.uid()) ORDER BY m.full_name)
      FROM public.research_students s JOIN public.program_applications a ON a.id = s.application_id AND a.status = 'accepted'
      JOIN public.program_members m ON m.application_id = a.id AND m.is_captain WHERE s.team_id = t.id), '[]'::jsonb),
    'parts', coalesce((SELECT jsonb_agg(jsonb_build_object('part', p.part, 'lead_id', p.lead_id, 'body', p.body, 'images', to_jsonb(p.images),
        'status', p.status, 'version', p.version, 'updated_at', p.updated_at,
        'comments', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'author', c.author_name, 'body', c.body, 'at', c.created_at, 'mine', c.author_id = auth.uid()) ORDER BY c.created_at)
          FROM public.research_comments c WHERE c.team_id = p.team_id AND c.part = p.part), '[]'::jsonb)))
      FROM public.research_parts p WHERE p.team_id = t.id), '[]'::jsonb))
  FROM public.research_teams t WHERE t.id = p_team;
$$;

-- ── 3. The student ───────────────────────────────────────────────────
-- The group's own Telegram link comes before the round's.
CREATE OR REPLACE FUNCTION public.my_research_place()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'committed_at', s.committed_at, 'adult_at', s.adult_at, 'group_opened_at', s.group_opened_at,
    'parent_code', s.parent_code, 'parent_agreed_at', s.parent_agreed_at, 'parent_withdrawn_at', s.parent_withdrawn_at,
    'group_url', coalesce(g.group_url, d.group_url), 'confirm_by', d.confirm_by)
  FROM public.program_applications a
  JOIN public.program_rounds r ON r.id = a.round_id AND r.is_current
  JOIN public.research_students s ON s.application_id = a.id
  LEFT JOIN public.research_groups g ON g.id = s.group_id
  LEFT JOIN public.research_rounds d ON d.round_id = r.id
  WHERE a.captain_id = auth.uid() AND a.project = 'research' AND a.status = 'accepted';
$$;

CREATE OR REPLACE FUNCTION public.my_research_school()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'is_current', x.is_current, 'week', public.research_week(x.round_id),
    'sessions', public.research_sessions_json(x.round_id),
    'files', coalesce((SELECT d.files FROM public.research_rounds d WHERE d.round_id = x.round_id), '[]'::jsonb),
    'group', (SELECT jsonb_build_object('name', g.name, 'leader', g.leader_name) FROM public.research_groups g WHERE g.id = x.group_id),
    'team', public.research_team_json(x.team_id),
    'attendance', coalesce((SELECT jsonb_object_agg(t.week, t.present) FROM public.research_attendance t WHERE t.application_id = x.application_id), '{}'::jsonb))
  FROM public.research_me() x;
$$;

-- Saves a part (as the student types) and, with p_send, hands it to the group leader.
-- p_version is the version the student started from: nobody overwrites a teammate's text.
CREATE OR REPLACE FUNCTION public.research_save_part(p_part text, p_body text, p_images text[], p_version int, p_send boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  x record;
  v public.research_parts;
  v_body text := coalesce(p_body, '');
  v_images text[] := coalesce(p_images, '{}');
BEGIN
  SELECT * INTO x FROM public.research_me();
  IF x.team_id IS NULL OR NOT x.is_current THEN RAISE EXCEPTION 'You don''t have a team in this School.' USING ERRCODE = '42501'; END IF;
  IF public.research_week(x.round_id) = 9 THEN RAISE EXCEPTION 'The School has finished, so the paper can''t change any more.' USING ERRCODE = '42501'; END IF;
  IF p_part IS NULL OR p_part NOT IN ('question','abstract','introduction','methods','results','discussion','conclusion','references') THEN
    RAISE EXCEPTION 'Unknown part' USING ERRCODE = '22023';
  END IF;
  IF length(v_body) > 20000 THEN RAISE EXCEPTION 'This text is too long. Keep it under 20,000 characters.' USING ERRCODE = '22023'; END IF;
  IF cardinality(v_images) > 2 THEN RAISE EXCEPTION 'A part can have two pictures.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_images) i WHERE i IS NULL OR i !~ ('^' || x.team_id || '/[0-9a-f-]{36}\.jpg$')) THEN
    RAISE EXCEPTION 'Unknown picture' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.research_parts (team_id, part) VALUES (x.team_id, p_part) ON CONFLICT DO NOTHING;
  SELECT * INTO v FROM public.research_parts WHERE team_id = x.team_id AND part = p_part FOR UPDATE;
  -- A lead who left the team doesn't block the others.
  IF v.lead_id IS NOT NULL AND v.lead_id <> x.application_id AND EXISTS (
    SELECT 1 FROM public.research_students s JOIN public.program_applications a ON a.id = s.application_id AND a.status = 'accepted'
    WHERE s.application_id = v.lead_id AND s.team_id = x.team_id) THEN
    RAISE EXCEPTION 'A teammate leads this part.' USING ERRCODE = '42501';
  END IF;
  IF v.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'This part changed since you opened it. Copy your text, then load the new one.' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(p_send, false) AND btrim(v_body) = '' THEN RAISE EXCEPTION 'Write something first.' USING ERRCODE = '22023'; END IF;
  UPDATE public.research_parts SET body = v_body, images = v_images, updated_at = now(),
    version = v.version + CASE WHEN v.body IS DISTINCT FROM v_body OR v.images IS DISTINCT FROM v_images THEN 1 ELSE 0 END,
    status = CASE WHEN coalesce(p_send, false) THEN 'sent'
      WHEN v.body IS NOT DISTINCT FROM v_body AND v.images IS NOT DISTINCT FROM v_images THEN v.status
      WHEN v.status = 'changes' THEN 'changes' ELSE 'draft' END
  WHERE team_id = x.team_id AND part = p_part;
  RETURN public.my_research_school();
END;
$$;

-- ── 4. The group leader ──────────────────────────────────────────────
-- The groups I can open. "mine": I lead it myself (the Lead and Owners see all of them).
CREATE OR REPLACE FUNCTION public.my_research_groups()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'mine', coalesce(g.leader_email = lower(auth.jwt() ->> 'email'), false)) ORDER BY g.name), '[]'::jsonb)
  FROM public.research_groups g JOIN public.program_rounds r ON r.id = g.round_id AND r.is_current
  WHERE public.research_runs_group(g.id);
$$;

-- One group. Students' names, school and grade; no contact details.
CREATE OR REPLACE FUNCTION public.research_group_page(p_group uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', g.id, 'name', g.name, 'group_url', coalesce(g.group_url, d.group_url),
    'week', public.research_week(g.round_id), 'sessions', public.research_sessions_json(g.round_id), 'files', coalesce(d.files, '[]'::jsonb),
    'students', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', m.full_name, 'school', m.school, 'grade', m.grade, 'team_id', s.team_id,
        'permission', s.adult_at IS NOT NULL OR s.parent_agreed_at IS NOT NULL,
        'attendance', coalesce((SELECT jsonb_object_agg(t.week, t.present) FROM public.research_attendance t WHERE t.application_id = a.id), '{}'::jsonb)) ORDER BY m.full_name)
      FROM public.research_students s JOIN public.program_applications a ON a.id = s.application_id AND a.status = 'accepted'
      JOIN public.program_members m ON m.application_id = a.id AND m.is_captain WHERE s.group_id = g.id), '[]'::jsonb),
    'teams', coalesce((SELECT jsonb_agg(public.research_team_json(t.id) ORDER BY t.no) FROM public.research_teams t WHERE t.group_id = g.id), '[]'::jsonb))
  FROM public.research_groups g LEFT JOIN public.research_rounds d ON d.round_id = g.round_id
  WHERE g.id = p_group AND public.research_runs_group(g.id);
$$;

-- A comment, and what happens to the part: 'comment' (nothing), 'done', or 'changes'.
CREATE OR REPLACE FUNCTION public.research_comment(p_team uuid, p_part text, p_body text, p_decision text, p_version int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_group uuid;
  v_name text;
  v public.research_parts;
  v_body text := btrim(coalesce(p_body, ''));
BEGIN
  SELECT t.group_id, coalesce(CASE WHEN g.leader_email = lower(auth.jwt() ->> 'email') THEN g.leader_name END, 'Turon Research')
    INTO v_group, v_name FROM public.research_teams t JOIN public.research_groups g ON g.id = t.group_id WHERE t.id = p_team;
  IF NOT public.research_runs_group(v_group) THEN RAISE EXCEPTION 'This isn''t your group.' USING ERRCODE = '42501'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('comment','done','changes') THEN RAISE EXCEPTION 'Unknown decision' USING ERRCODE = '22023'; END IF;
  IF length(v_body) > 2000 THEN RAISE EXCEPTION 'Keep the comment under 2,000 characters.' USING ERRCODE = '22023'; END IF;
  IF v_body = '' AND p_decision <> 'done' THEN RAISE EXCEPTION 'Write a comment first.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v FROM public.research_parts WHERE team_id = p_team AND part = p_part FOR UPDATE;
  IF v.team_id IS NULL OR v.body = '' THEN RAISE EXCEPTION 'Nothing is written here yet.' USING ERRCODE = '22023'; END IF;
  IF v.version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'The team changed this part while you were reading. Read it again first.' USING ERRCODE = 'P0001';
  END IF;
  IF p_decision <> 'comment' AND v.status <> 'sent' THEN RAISE EXCEPTION 'The team hasn''t sent this part, or someone has already answered it.' USING ERRCODE = 'P0001'; END IF;
  IF v_body <> '' THEN
    INSERT INTO public.research_comments (team_id, part, author_id, author_name, body) VALUES (p_team, p_part, auth.uid(), v_name, v_body);
  END IF;
  IF p_decision <> 'comment' THEN UPDATE public.research_parts SET status = p_decision WHERE team_id = p_team AND part = p_part; END IF;
  RETURN public.research_group_page(v_group);
END;
$$;

CREATE OR REPLACE FUNCTION public.research_delete_comment(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.research_comments c USING public.research_teams t
   WHERE c.id = p_id AND t.id = c.team_id AND public.research_runs_group(t.group_id)
     AND (c.author_id = auth.uid() OR public.has_project_role('research', ARRAY['lead']));
  IF NOT FOUND THEN RAISE EXCEPTION 'You can only delete your own comments.' USING ERRCODE = '42501'; END IF;
END;
$$;

-- p_present: true, false, or NULL to clear it.
CREATE OR REPLACE FUNCTION public.research_set_attendance(p_application uuid, p_week int, p_present boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_group uuid; v_round uuid;
BEGIN
  SELECT s.group_id, g.round_id INTO v_group, v_round FROM public.research_students s JOIN public.research_groups g ON g.id = s.group_id WHERE s.application_id = p_application;
  IF NOT public.research_runs_group(v_group) THEN RAISE EXCEPTION 'This student isn''t in your group.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.research_sessions WHERE round_id = v_round AND week = p_week AND starts_at <= now()) THEN
    RAISE EXCEPTION 'That session hasn''t started yet.' USING ERRCODE = '22023';
  END IF;
  IF p_present IS NULL THEN DELETE FROM public.research_attendance WHERE application_id = p_application AND week = p_week;
  ELSE INSERT INTO public.research_attendance VALUES (p_application, p_week, p_present)
    ON CONFLICT (application_id, week) DO UPDATE SET present = excluded.present;
  END IF;
END;
$$;

-- Who leads a part; NULL = the whole team.
CREATE OR REPLACE FUNCTION public.research_set_part_lead(p_team uuid, p_part text, p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.research_runs_group((SELECT group_id FROM public.research_teams WHERE id = p_team)) THEN RAISE EXCEPTION 'This isn''t your group.' USING ERRCODE = '42501'; END IF;
  IF p_part IS NULL OR p_part NOT IN ('introduction','methods','results','discussion') THEN RAISE EXCEPTION 'The whole team writes this part.' USING ERRCODE = '22023'; END IF;
  IF p_application IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.research_students WHERE application_id = p_application AND team_id = p_team) THEN
    RAISE EXCEPTION 'This student isn''t in the team.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.research_parts (team_id, part, lead_id) VALUES (p_team, p_part, p_application)
    ON CONFLICT (team_id, part) DO UPDATE SET lead_id = excluded.lead_id;
END;
$$;

-- Puts a student in a group (the Lead) and a team (the Lead or that group's leader). NULL = none.
CREATE OR REPLACE FUNCTION public.research_place_student(p_application uuid, p_group uuid, p_team_no int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_old public.research_students;
  v_round uuid;
  v_team uuid;
BEGIN
  SELECT s.* INTO v_old FROM public.research_students s WHERE s.application_id = p_application FOR UPDATE;
  SELECT a.round_id INTO v_round FROM public.program_applications a WHERE a.id = p_application AND a.status = 'accepted';
  IF NOT (public.has_project_role('research', ARRAY['lead'])
      OR (v_old.group_id IS NOT NULL AND v_old.group_id IS NOT DISTINCT FROM p_group AND public.research_runs_group(p_group))) THEN
    RAISE EXCEPTION 'Only the Research lead moves students between groups.' USING ERRCODE = '42501';
  END IF;
  IF v_old.application_id IS NULL OR v_round IS NULL THEN RAISE EXCEPTION 'This student doesn''t have a place.' USING ERRCODE = '22023'; END IF;
  IF p_group IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.research_groups WHERE id = p_group AND round_id = v_round) THEN
    RAISE EXCEPTION 'That group belongs to another round.' USING ERRCODE = '22023';
  END IF;
  IF p_team_no IS NOT NULL THEN
    IF p_group IS NULL OR p_team_no NOT BETWEEN 1 AND 6 THEN RAISE EXCEPTION 'Choose a group and a team from 1 to 6.' USING ERRCODE = '22023'; END IF;
    INSERT INTO public.research_teams (group_id, no) VALUES (p_group, p_team_no) ON CONFLICT DO NOTHING;
    SELECT id INTO v_team FROM public.research_teams WHERE group_id = p_group AND no = p_team_no FOR UPDATE;
    IF v_old.team_id IS DISTINCT FROM v_team AND (SELECT count(*) FROM public.research_students s
        JOIN public.program_applications a ON a.id = s.application_id AND a.status = 'accepted' WHERE s.team_id = v_team) >= 5 THEN
      RAISE EXCEPTION 'That team is full. Teams have 3 or 4 students, 5 at most.' USING ERRCODE = '22023';
    END IF;
  END IF;
  UPDATE public.research_students SET group_id = p_group, team_id = v_team WHERE application_id = p_application;
  IF v_old.team_id IS DISTINCT FROM v_team THEN UPDATE public.research_parts SET lead_id = NULL WHERE lead_id = p_application; END IF;
END;
$$;

-- ── 5. The Lead's page: every student with a place, and the groups ───
CREATE OR REPLACE FUNCTION public.research_school_admin(p_round uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('week', public.research_week(p_round),
    'groups', coalesce((SELECT jsonb_agg(to_jsonb(g) - 'round_id' ORDER BY g.name) FROM public.research_groups g WHERE g.round_id = p_round), '[]'::jsonb),
    'students', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', m.full_name, 'school', m.school, 'grade', m.grade, 'region', m.city,
        'group_id', s.group_id, 'team_no', t.no, 'permission', s.adult_at IS NOT NULL OR s.parent_agreed_at IS NOT NULL, 'committed', s.committed_at IS NOT NULL,
        'missed', (SELECT count(*) FROM public.research_attendance x WHERE x.application_id = a.id AND NOT x.present)) ORDER BY m.full_name)
      FROM public.research_students s JOIN public.program_applications a ON a.id = s.application_id AND a.status = 'accepted' AND a.round_id = p_round
      JOIN public.program_members m ON m.application_id = a.id AND m.is_captain LEFT JOIN public.research_teams t ON t.id = s.team_id), '[]'::jsonb))
  WHERE public.has_project_role('research', ARRAY['lead']);
$$;

-- ── 6. Charts and photos: private bucket, folder = team ──────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('research', 'research', false, 5242880, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 'read': my team's paper, or a group I run. 'write': my team, while the School runs.
CREATE OR REPLACE FUNCTION public.research_file_ok(p_name text, p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.research_me() x WHERE x.team_id::text = split_part(p_name, '/', 1)
      AND (NOT p_write OR (x.is_current AND public.research_week(x.round_id) < 9)))
    OR (NOT p_write AND EXISTS (SELECT 1 FROM public.research_teams t WHERE t.id::text = split_part(p_name, '/', 1) AND public.research_runs_group(t.group_id)));
$$;
DROP POLICY IF EXISTS "Research pictures: read" ON storage.objects;
CREATE POLICY "Research pictures: read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'research' AND public.research_file_ok(name, false));
DROP POLICY IF EXISTS "Research pictures: add" ON storage.objects;
CREATE POLICY "Research pictures: add" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'research' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' AND public.research_file_ok(name, true));

-- ── 7. Who may call what ─────────────────────────────────────────────
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['research_me()', 'research_runs_group(uuid)', 'research_week(uuid)', 'research_sessions_json(uuid)', 'research_team_json(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['my_research_place()', 'my_research_school()', 'research_save_part(text, text, text[], int, boolean)', 'my_research_groups()',
    'research_group_page(uuid)', 'research_comment(uuid, text, text, text, int)', 'research_delete_comment(uuid)', 'research_set_attendance(uuid, int, boolean)',
    'research_set_part_lead(uuid, text, uuid)', 'research_place_student(uuid, uuid, int)', 'research_school_admin(uuid)', 'research_file_ok(text, boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
