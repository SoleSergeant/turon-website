-- 091_media_tasks.sql
-- Media tasks (team.turon.one/tasks): the Head or Director of Media gives a task, the person with
-- the task submits the work, the files are in Google Drive (Edge Function media-drive).
-- Spec: docs/superpowers/specs/2026-12-24-media-tasks-design.md
--
-- Its own list of people: it gives no access to admin.turon.one, and no admin level except Owner
-- gives access here. Every write goes through a function below; the tables are read-only.

-- ── Tables ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.media_people (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      text NOT NULL UNIQUE CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254),
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  level      text NOT NULL CHECK (level IN ('member', 'head', 'director')),
  removed_at timestamptz, -- kept, so their work keeps its name
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_tasks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title        text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  brief        text NOT NULL DEFAULT '' CHECK (length(brief) <= 4000),
  project      text NOT NULL CHECK (project IN ('turon', 'mun', 'debate', 'vibe', 'research')),
  assignee     uuid NOT NULL REFERENCES public.media_people (id),
  deadline     date NOT NULL,
  status       text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'submitted', 'changes', 'approved', 'cancelled')),
  caption      text NOT NULL DEFAULT '' CHECK (length(caption) <= 4000),
  given_by     text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  approved_at  timestamptz,
  -- The deadline a reminder was sent for, so each deadline gets one of each.
  due_told     date,
  overdue_told date
);
CREATE INDEX IF NOT EXISTS media_tasks_assignee ON public.media_tasks (assignee);
CREATE INDEX IF NOT EXISTS media_tasks_status ON public.media_tasks (status, deadline);

CREATE TABLE IF NOT EXISTS public.media_versions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id      uuid NOT NULL REFERENCES public.media_tasks (id) ON DELETE CASCADE,
  n            integer NOT NULL,
  note         text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  made_by      text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  review       text CHECK (review IN ('approved', 'changes')),
  comment      text NOT NULL DEFAULT '' CHECK (length(comment) <= 2000),
  reviewed_by  text,
  reviewed_at  timestamptz,
  UNIQUE (task_id, n)
);

CREATE TABLE IF NOT EXISTS public.media_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     uuid NOT NULL REFERENCES public.media_tasks (id) ON DELETE CASCADE,
  version_id  uuid REFERENCES public.media_versions (id) ON DELETE CASCADE, -- null until it is submitted
  uploaded_by uuid NOT NULL REFERENCES public.media_people (id),
  n           integer NOT NULL, -- the version it is for
  part        integer NOT NULL, -- 1, 2, 3 … when a version has several photos
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 255), -- as it was called on the phone
  mime        text NOT NULL CHECK (mime ~ '^(video|image)/[a-z0-9.+-]+$'),
  size        bigint NOT NULL CHECK (size > 0),
  drive_id    text,
  upload_url  text, -- Google's one-time address while uploading; never readable
  created_at  timestamptz NOT NULL DEFAULT now(),
  done_at     timestamptz
);
CREATE INDEX IF NOT EXISTS media_files_task ON public.media_files (task_id);
CREATE INDEX IF NOT EXISTS media_files_version ON public.media_files (version_id);

-- The Alerts page and the queue for the phones in one.
CREATE TABLE IF NOT EXISTS public.media_notices (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email      text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('new', 'changes', 'approved', 'due', 'submitted', 'overdue', 'drive')),
  task_id    uuid REFERENCES public.media_tasks (id) ON DELETE CASCADE,
  title      text NOT NULL,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz,
  read_at    timestamptz
);
CREATE INDEX IF NOT EXISTS media_notices_email ON public.media_notices (email, id DESC);
CREATE INDEX IF NOT EXISTS media_notices_unsent ON public.media_notices (id) WHERE sent_at IS NULL;

CREATE TABLE IF NOT EXISTS public.media_devices (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  email      text NOT NULL,
  -- Only the browsers' own push services: the server posts to this address (as in 088).
  endpoint   text NOT NULL UNIQUE CHECK (length(endpoint) <= 1000 AND
    endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'),
  p256dh     text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),
  auth       text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{22}(==)?$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS media_devices_email ON public.media_devices (email);

-- One row at most: how the Google Drive connection is doing. The key itself is in the Vault.
CREATE TABLE IF NOT EXISTS public.media_drive (
  id         integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  state      text NOT NULL CHECK (state IN ('off', 'ok', 'full', 'broken')),
  account    text,
  told       boolean NOT NULL DEFAULT false, -- Owners know about this problem
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Who is asking ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.media_me()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.media_people
  WHERE email = lower(auth.jwt() ->> 'email') AND removed_at IS NULL AND public.two_step_ok();
$$;

CREATE OR REPLACE FUNCTION public.media_level()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.is_owner() THEN 'owner'
    ELSE (SELECT level FROM public.media_people WHERE id = public.media_me()) END;
$$;

CREATE OR REPLACE FUNCTION public.media_manages()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.media_level() IN ('owner', 'head', 'director'), false);
$$;

CREATE OR REPLACE FUNCTION public.media_my_name()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT name FROM public.media_people WHERE id = public.media_me()),
    (SELECT nullif(btrim(full_name), '') FROM public.admin_users WHERE email = lower(auth.jwt() ->> 'email')),
    'An owner');
$$;

-- ── Reading ──────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['media_people', 'media_tasks', 'media_versions', 'media_files', 'media_notices', 'media_devices', 'media_drive'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "Media read" ON public.%I', t);
  END LOOP;
END $$;
GRANT SELECT (id, name, level, removed_at) ON public.media_people TO authenticated; -- emails: media_people_list()
GRANT SELECT (id, title, brief, project, assignee, deadline, status, caption, given_by, created_at, approved_at) ON public.media_tasks TO authenticated;
GRANT SELECT ON public.media_versions TO authenticated;
GRANT SELECT (id, task_id, version_id, uploaded_by, n, part, name, mime, size, drive_id, created_at, done_at) ON public.media_files TO authenticated;
GRANT SELECT (id, email, kind, task_id, title, body, created_at, read_at) ON public.media_notices TO authenticated;
GRANT SELECT (id, user_id, endpoint) ON public.media_devices TO authenticated;
GRANT SELECT (id, state, updated_at) ON public.media_drive TO authenticated;

CREATE POLICY "Media read" ON public.media_people FOR SELECT TO authenticated
  USING ((SELECT public.media_level()) IS NOT NULL);
-- Managers: everything. Members: their own, and the archive.
CREATE POLICY "Media read" ON public.media_tasks FOR SELECT TO authenticated
  USING ((SELECT public.media_manages()) OR assignee = (SELECT public.media_me())
    OR (status = 'approved' AND (SELECT public.media_me()) IS NOT NULL));
-- In the archive only the approved version, not the discussion before it.
CREATE POLICY "Media read" ON public.media_versions FOR SELECT TO authenticated
  USING ((SELECT public.media_manages()) OR EXISTS (
    SELECT 1 FROM public.media_tasks t WHERE t.id = task_id
      AND (t.assignee = (SELECT public.media_me()) OR (t.status = 'approved' AND review = 'approved'))));
CREATE POLICY "Media read" ON public.media_files FOR SELECT TO authenticated
  USING ((SELECT public.media_manages()) OR uploaded_by = (SELECT public.media_me())
    OR EXISTS (SELECT 1 FROM public.media_versions v WHERE v.id = version_id));
CREATE POLICY "Media read" ON public.media_notices FOR SELECT TO authenticated
  USING (email = (SELECT lower(auth.jwt() ->> 'email')) AND (SELECT public.media_level()) IS NOT NULL);
CREATE POLICY "Media read" ON public.media_devices FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Media read" ON public.media_drive FOR SELECT TO authenticated
  USING ((SELECT public.media_level()) IS NOT NULL);

CREATE OR REPLACE FUNCTION public.media_people_list()
RETURNS TABLE (id uuid, email text, name text, level text, open_tasks bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT p.id, p.email, p.name, p.level,
      (SELECT count(*) FROM public.media_tasks t WHERE t.assignee = p.id AND t.status IN ('todo', 'changes', 'submitted'))
    FROM public.media_people p WHERE p.removed_at IS NULL ORDER BY p.level = 'member', p.name;
END $$;

-- ── Notices ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.media_tell(p_email text, p_kind text, p_task uuid, p_title text, p_body text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.media_notices (email, kind, task_id, title, body)
  SELECT p_email, p_kind, p_task, p_title, left(p_body, 300)
  -- Nobody needs to hear about what they just did themselves.
  WHERE p_email IS DISTINCT FROM lower(auth.jwt() ->> 'email') OR p_kind IN ('due', 'overdue', 'drive');
$$;

CREATE OR REPLACE FUNCTION public.media_tell_heads(p_kind text, p_task uuid, p_title text, p_body text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.media_tell(email, p_kind, p_task, p_title, p_body)
  FROM (SELECT email FROM public.media_people WHERE level IN ('head', 'director') AND removed_at IS NULL ORDER BY created_at, email) h;
$$;

CREATE OR REPLACE FUNCTION public.media_day(p_day date)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT to_char(p_day, 'Dy FMDD FMMonth') $$;

CREATE OR REPLACE FUNCTION public.media_today()
RETURNS date LANGUAGE sql STABLE SET search_path = public AS $$ SELECT (now() AT TIME ZONE 'Asia/Tashkent')::date $$;

CREATE OR REPLACE FUNCTION public.media_read_notices()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.media_notices SET read_at = now() WHERE email = lower(auth.jwt() ->> 'email') AND read_at IS NULL;
$$;

-- ── People ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.media_save_person(p_id uuid, p_email text, p_name text, p_level text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_level text := public.media_level();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name  text := btrim(coalesce(p_name, ''));
  v_old   public.media_people;
  v_id    uuid;
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Write their name.'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(v_email) > 254 THEN RAISE EXCEPTION 'Check the email address.'; END IF;
  IF p_level IS NULL OR p_level NOT IN ('member', 'head', 'director') THEN RAISE EXCEPTION 'Choose a level.'; END IF;
  IF p_id IS NULL THEN
    SELECT * INTO v_old FROM public.media_people WHERE email = v_email FOR UPDATE;
    IF FOUND AND v_old.removed_at IS NULL THEN RAISE EXCEPTION 'This email is already on the list.'; END IF;
  ELSE
    SELECT * INTO v_old FROM public.media_people WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'This person is not on the list any more.'; END IF;
    IF EXISTS (SELECT 1 FROM public.media_people WHERE email = v_email AND id <> p_id) THEN RAISE EXCEPTION 'This email is already on the list.'; END IF;
  END IF;
  IF v_level <> 'owner' AND (p_level <> 'member' OR (p_id IS NOT NULL AND v_old.level <> 'member')) THEN
    RAISE EXCEPTION 'Only an owner can add or change a Head or Director.' USING ERRCODE = '42501';
  END IF;
  IF v_old.id IS NULL THEN
    INSERT INTO public.media_people (email, name, level) VALUES (v_email, v_name, p_level) RETURNING id INTO v_id;
  ELSE
    UPDATE public.media_people SET email = v_email, name = v_name, level = p_level, removed_at = NULL WHERE id = v_old.id RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.media_remove_person(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old public.media_people;
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_old FROM public.media_people WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_old.level <> 'member' AND public.media_level() <> 'owner' THEN
    RAISE EXCEPTION 'Only an owner can remove a Head or Director.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.media_people SET removed_at = now() WHERE id = p_id AND removed_at IS NULL;
  DELETE FROM public.media_devices WHERE email = v_old.email
    AND NOT EXISTS (SELECT 1 FROM public.admin_memberships m WHERE m.email = v_old.email AND m.project = 'all' AND m.role = 'owner');
END $$;

-- ── Tasks ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.media_save_task(p_id uuid, p_title text, p_brief text, p_project text, p_assignee uuid, p_deadline date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_brief text := btrim(coalesce(p_brief, ''));
  v_old   public.media_tasks;
  v_who   public.media_people;
  v_id    uuid;
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF v_title = '' THEN RAISE EXCEPTION 'Write what it is.'; END IF;
  IF length(v_title) > 120 THEN RAISE EXCEPTION 'Make the name shorter (120 characters at most).'; END IF;
  IF length(v_brief) > 4000 THEN RAISE EXCEPTION 'Make the description shorter (4,000 characters at most).'; END IF;
  IF p_project IS NULL OR p_project NOT IN ('turon', 'mun', 'debate', 'vibe', 'research') THEN RAISE EXCEPTION 'Choose a project.'; END IF;
  IF p_deadline IS NULL THEN RAISE EXCEPTION 'Choose a deadline.'; END IF;
  IF p_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.media_tasks WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'This task was deleted.'; END IF;
    IF v_old.status = 'approved' THEN RAISE EXCEPTION 'This task is approved, so it can''t be edited.'; END IF;
    IF v_old.status = 'cancelled' THEN RAISE EXCEPTION 'This task was cancelled.'; END IF;
    IF v_old.status = 'submitted' AND v_old.assignee <> p_assignee THEN RAISE EXCEPTION 'Review the submitted work first, then give the task to someone else.'; END IF;
  END IF;
  IF p_deadline < public.media_today() AND p_deadline IS DISTINCT FROM v_old.deadline THEN RAISE EXCEPTION 'The deadline is in the past.'; END IF;
  SELECT * INTO v_who FROM public.media_people WHERE id = p_assignee AND removed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose someone on the media team list.'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.media_tasks (title, brief, project, assignee, deadline, given_by)
    VALUES (v_title, v_brief, p_project, p_assignee, p_deadline, public.media_my_name()) RETURNING id INTO v_id;
  ELSE
    v_id := p_id;
    UPDATE public.media_tasks SET title = v_title, brief = v_brief, project = p_project, assignee = p_assignee, deadline = p_deadline WHERE id = p_id;
  END IF;
  IF v_old.assignee IS DISTINCT FROM p_assignee THEN
    PERFORM public.media_tell(v_who.email, 'new', v_id, 'New task', format('“%s”, due %s.', v_title, public.media_day(p_deadline)));
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.media_cancel_task(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text;
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT status INTO v_status FROM public.media_tasks WHERE id = p_id FOR UPDATE;
  IF v_status = 'approved' THEN RAISE EXCEPTION 'This task is approved, so it can''t be cancelled.'; END IF;
  UPDATE public.media_tasks SET status = 'cancelled' WHERE id = p_id;
END $$;

-- The files in Google Drive stay.
CREATE OR REPLACE FUNCTION public.media_delete_task(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_owner() THEN RAISE EXCEPTION 'Only an owner can delete a task.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.media_tasks WHERE id = p_id;
END $$;

-- ── Submitting ───────────────────────────────────────────────────────────
-- The task, if the signed-in person may submit to it now. Locks it.
CREATE OR REPLACE FUNCTION public.media_open_task(p_task uuid)
RETURNS public.media_tasks LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.media_tasks;
BEGIN
  SELECT * INTO t FROM public.media_tasks WHERE id = p_task AND assignee = public.media_me() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This task isn''t yours any more.' USING ERRCODE = '42501'; END IF;
  IF t.status = 'submitted' THEN RAISE EXCEPTION 'This work was already sent for review.'; END IF;
  IF t.status = 'cancelled' THEN RAISE EXCEPTION 'This task was cancelled.'; END IF;
  IF t.status = 'approved' THEN RAISE EXCEPTION 'This task is already approved.'; END IF;
  RETURN t;
END $$;

-- Before an upload: makes the file's row, or gives back the one an earlier try left unfinished.
CREATE OR REPLACE FUNCTION public.media_begin_file(p_task uuid, p_name text, p_mime text, p_size bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t      public.media_tasks := public.media_open_task(p_task);
  f      public.media_files;
  v_me   uuid := public.media_me();
  v_n    integer;
  v_mime text := lower(btrim(coalesce(p_mime, '')));
  v_name text := left(btrim(coalesce(p_name, '')), 255);
BEGIN
  IF v_mime !~ '^(video|image)/[a-z0-9.+-]+$' THEN RAISE EXCEPTION 'Choose a video or photo.'; END IF;
  IF coalesce(p_size, 0) <= 0 THEN RAISE EXCEPTION 'This file is empty.'; END IF;
  IF p_size > 10::bigint * 1024 * 1024 * 1024 THEN RAISE EXCEPTION 'This file is over 10 GB.'; END IF;
  SELECT coalesce(max(n), 0) + 1 INTO v_n FROM public.media_versions WHERE task_id = p_task;
  -- Google's address lasts a week.
  SELECT * INTO f FROM public.media_files WHERE task_id = p_task AND uploaded_by = v_me AND version_id IS NULL AND n = v_n
    AND done_at IS NULL AND name = v_name AND size = p_size AND mime = v_mime AND created_at > now() - interval '6 days'
    ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    IF (SELECT count(*) FROM public.media_files WHERE task_id = p_task AND uploaded_by = v_me AND version_id IS NULL AND done_at IS NOT NULL) >= 20 THEN
      RAISE EXCEPTION 'You can send up to 20 files at once.';
    END IF;
    INSERT INTO public.media_files (task_id, uploaded_by, n, part, name, mime, size)
    VALUES (p_task, v_me, v_n, (SELECT coalesce(max(part), 0) + 1 FROM public.media_files WHERE task_id = p_task AND n = v_n AND uploaded_by = v_me AND done_at IS NOT NULL),
            coalesce(nullif(v_name, ''), 'file'), v_mime, p_size)
    RETURNING * INTO f;
  END IF;
  RETURN jsonb_build_object('id', f.id, 'url', f.upload_url, 'drive_id', f.drive_id, 'version', f.n, 'part', f.part, 'mime', f.mime, 'name', f.name, 'size', f.size,
    'task', p_task, 'title', t.title, 'project', t.project, 'given', (t.created_at AT TIME ZONE 'Asia/Tashkent')::date);
END $$;

CREATE OR REPLACE FUNCTION public.media_submit(p_task uuid, p_files uuid[], p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t         public.media_tasks := public.media_open_task(p_task);
  v_files   uuid[] := ARRAY(SELECT DISTINCT unnest(p_files));
  v_n       integer;
  v_version uuid;
BEGIN
  IF cardinality(v_files) = 0 THEN RAISE EXCEPTION 'Choose the video or photos first.'; END IF;
  IF length(coalesce(p_note, '')) > 2000 THEN RAISE EXCEPTION 'Make the note shorter (2,000 characters at most).'; END IF;
  IF (SELECT count(*) FROM public.media_files WHERE id = ANY (v_files) AND task_id = p_task AND uploaded_by = public.media_me() AND version_id IS NULL) <> cardinality(v_files) THEN
    RAISE EXCEPTION 'Choose the files again.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.media_files WHERE id = ANY (v_files) AND done_at IS NULL) THEN RAISE EXCEPTION 'Wait until the upload finishes.'; END IF;
  SELECT coalesce(max(n), 0) + 1 INTO v_n FROM public.media_versions WHERE task_id = p_task;
  INSERT INTO public.media_versions (task_id, n, note, made_by) VALUES (p_task, v_n, btrim(coalesce(p_note, '')), public.media_my_name()) RETURNING id INTO v_version;
  UPDATE public.media_files SET version_id = v_version WHERE id = ANY (v_files);
  UPDATE public.media_tasks SET status = 'submitted' WHERE id = p_task;
  PERFORM public.media_tell_heads('submitted', p_task, 'Ready to review', format('%s submitted “%s”.', public.media_my_name(), t.title));
END $$;

-- ── Reviewing ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.media_review(p_task uuid, p_version integer, p_ok boolean, p_comment text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t         public.media_tasks;
  v_n       integer;
  v_comment text := btrim(coalesce(p_comment, ''));
  v_email   text;
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.media_tasks WHERE id = p_task FOR UPDATE;
  IF NOT FOUND OR t.status <> 'submitted' THEN RAISE EXCEPTION 'There is nothing to review here now. Reload to see what changed.'; END IF;
  SELECT max(n) INTO v_n FROM public.media_versions WHERE task_id = p_task;
  IF v_n IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'There is a newer version. Reload to see it.'; END IF;
  IF p_ok IS NOT TRUE AND v_comment = '' THEN RAISE EXCEPTION 'Write what should change.'; END IF;
  IF length(v_comment) > 2000 THEN RAISE EXCEPTION 'Make the comment shorter (2,000 characters at most).'; END IF;
  UPDATE public.media_versions SET review = CASE WHEN p_ok THEN 'approved' ELSE 'changes' END, comment = v_comment,
    reviewed_by = public.media_my_name(), reviewed_at = now() WHERE task_id = p_task AND n = v_n;
  UPDATE public.media_tasks SET status = CASE WHEN p_ok THEN 'approved' ELSE 'changes' END, approved_at = CASE WHEN p_ok THEN now() END WHERE id = p_task;
  SELECT email INTO v_email FROM public.media_people WHERE id = t.assignee;
  IF p_ok THEN PERFORM public.media_tell(v_email, 'approved', p_task, 'Approved', format('“%s” is in the archive.', t.title));
  ELSE PERFORM public.media_tell(v_email, 'changes', p_task, 'Changes needed', format('“%s”: %s', t.title, v_comment));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.media_set_caption(p_task uuid, p_caption text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.media_manages() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF length(coalesce(p_caption, '')) > 4000 THEN RAISE EXCEPTION 'Make the caption shorter (4,000 characters at most).'; END IF;
  UPDATE public.media_tasks SET caption = btrim(coalesce(p_caption, ''), E' \t\r\n') WHERE id = p_task AND status IN ('submitted', 'approved');
  IF NOT FOUND THEN RAISE EXCEPTION 'A caption can be added once the work is submitted.'; END IF;
END $$;

-- ── Reminders: every day at 10:00 in Tashkent ────────────────────────────
CREATE OR REPLACE FUNCTION public.media_daily()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  FOR r IN UPDATE public.media_tasks t SET due_told = t.deadline FROM public.media_people p
    WHERE p.id = t.assignee AND p.removed_at IS NULL AND t.status IN ('todo', 'changes')
      AND t.deadline = public.media_today() + 1 AND t.due_told IS DISTINCT FROM t.deadline
    RETURNING t.id, t.title, p.email
  LOOP PERFORM public.media_tell(r.email, 'due', r.id, 'Due tomorrow', format('“%s” is due tomorrow.', r.title)); END LOOP;
  FOR r IN UPDATE public.media_tasks t SET overdue_told = t.deadline FROM public.media_people p
    WHERE p.id = t.assignee AND t.status IN ('todo', 'changes') AND t.deadline < public.media_today() AND t.overdue_told IS DISTINCT FROM t.deadline
    RETURNING t.id, t.title, t.deadline, p.name
  LOOP PERFORM public.media_tell_heads('overdue', r.id, 'Overdue', format('“%s” from %s was due %s.', r.title, r.name, public.media_day(r.deadline))); END LOOP;
  DELETE FROM public.media_notices WHERE created_at < now() - interval '90 days';
END $$;

-- ── Phones ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.media_public_key()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.push_vapid_get() ->> 'publicKey' WHERE public.media_level() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.media_save_device(p_endpoint text, p_p256dh text, p_auth text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.media_level() IS NULL THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  -- The same phone used by someone else before: it belongs to whoever is signed in now.
  INSERT INTO public.media_devices (user_id, email, endpoint, p256dh, auth)
  VALUES (auth.uid(), lower(auth.jwt() ->> 'email'), p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, email = EXCLUDED.email, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = now();
  DELETE FROM public.media_devices WHERE id IN (
    SELECT id FROM public.media_devices WHERE user_id = auth.uid() ORDER BY updated_at DESC OFFSET 10);
END $$;

CREATE OR REPLACE FUNCTION public.media_delete_device(p_endpoint text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.media_devices WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;

-- For push-send: what to send now, each notice once. Access is checked again here.
CREATE OR REPLACE FUNCTION public.media_push_claim()
RETURNS TABLE (endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    UPDATE public.media_notices SET sent_at = now()
    WHERE id IN (SELECT id FROM public.media_notices WHERE sent_at IS NULL ORDER BY id LIMIT 200 FOR UPDATE SKIP LOCKED)
    RETURNING *)
  SELECT d.endpoint, d.p256dh, d.auth, n.title, n.body,
    CASE WHEN n.task_id IS NOT NULL THEN '/tasks/' || n.task_id WHEN n.kind = 'drive' THEN '/tasks/drive' ELSE '/tasks' END,
    'media-' || n.id
  FROM due n JOIN public.media_devices d ON d.email = n.email
  WHERE n.created_at > now() - interval '1 day' AND CASE WHEN n.kind = 'drive'
    THEN EXISTS (SELECT 1 FROM public.admin_memberships m JOIN public.admin_users u ON u.email = m.email AND u.is_active WHERE m.email = n.email AND m.project = 'all' AND m.role = 'owner')
    ELSE EXISTS (SELECT 1 FROM public.media_people p WHERE p.email = n.email AND p.removed_at IS NULL) END
  ORDER BY n.id;
$$;

-- As in 087, plus the media team's phones.
CREATE OR REPLACE FUNCTION public.push_drop_dead(p_endpoints text[])
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.push_subscriptions WHERE endpoint = ANY (p_endpoints);
  DELETE FROM public.media_devices WHERE endpoint = ANY (p_endpoints);
$$;

CREATE OR REPLACE FUNCTION public.push_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.push_queue q WHERE public.push_is_due(q))
    AND NOT EXISTS (SELECT 1 FROM public.media_notices WHERE sent_at IS NULL AND created_at > now() - interval '1 day') THEN RETURN; END IF;
  SELECT regexp_replace(decrypted_secret, '/telegram-send/?$', '/push-send') INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'telegram_send_url';
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'telegram_send_key';
  IF v_url IS NULL OR v_url !~ '/push-send$' OR v_key IS NULL THEN RETURN; END IF;
  PERFORM net.http_post(
    url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
    timeout_milliseconds := 30000);
END $$;

-- ── Google Drive (called by the Edge Function media-drive) ───────────────
CREATE OR REPLACE FUNCTION public.media_drive_auth_get()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT decrypted_secret::jsonb FROM vault.decrypted_secrets WHERE name = 'media_drive_auth';
$$;

-- { refresh_token, root }; null forgets the connection.
CREATE OR REPLACE FUNCTION public.media_drive_auth_set(p_auth jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'media_drive_auth';
  IF p_auth IS NULL OR p_auth = 'null'::jsonb THEN DELETE FROM vault.secrets WHERE id = v_id;
  ELSIF v_id IS NULL THEN PERFORM vault.create_secret(p_auth::text, 'media_drive_auth', 'Google Drive connection for media tasks (media-drive)');
  ELSE PERFORM vault.update_secret(v_id, p_auth::text);
  END IF;
END $$;

-- How the connection is doing. Owners hear about each problem once.
CREATE OR REPLACE FUNCTION public.media_drive_state(p_state text, p_account text DEFAULT NULL, p_tell boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d public.media_drive;
BEGIN
  INSERT INTO public.media_drive (id, state) VALUES (1, 'off') ON CONFLICT (id) DO NOTHING;
  SELECT * INTO d FROM public.media_drive WHERE id = 1 FOR UPDATE;
  UPDATE public.media_drive SET state = p_state, account = CASE WHEN p_state = 'off' THEN NULL ELSE coalesce(p_account, account) END,
    told = (told AND state = p_state) OR (p_tell AND p_state <> 'ok'), updated_at = now() WHERE id = 1;
  IF p_tell AND p_state <> 'ok' AND NOT (d.told AND d.state = p_state) THEN
    PERFORM public.media_tell(m.email, 'drive', NULL, 'Media tasks: Google Drive',
      CASE p_state WHEN 'full' THEN 'The Drive is full, so nobody can submit work. Free some space.' ELSE 'Google Drive isn''t connected, so nobody can submit work.' END)
    FROM public.admin_memberships m JOIN public.admin_users u ON u.email = m.email AND u.is_active WHERE m.project = 'all' AND m.role = 'owner';
  END IF;
END $$;

-- ── Previews ─────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media-previews', 'media-previews', false, 307200, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
-- '<file id>.jpg'. The table's own rules decide which files a person sees.
DROP POLICY IF EXISTS "media-previews read" ON storage.objects;
CREATE POLICY "media-previews read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'media-previews' AND EXISTS (SELECT 1 FROM public.media_files f WHERE f.id::text || '.jpg' = objects.name));
DROP POLICY IF EXISTS "media-previews insert" ON storage.objects;
CREATE POLICY "media-previews insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media-previews' AND EXISTS (
    SELECT 1 FROM public.media_files f WHERE f.id::text || '.jpg' = objects.name AND f.uploaded_by = public.media_me() AND f.version_id IS NULL));
DROP POLICY IF EXISTS "media-previews delete" ON storage.objects;
CREATE POLICY "media-previews delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media-previews' AND public.is_owner());

-- ── Who may call what ────────────────────────────────────────────────────
DO $$
DECLARE f text;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'media\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['media_me()', 'media_level()', 'media_manages()', 'media_people_list()', 'media_read_notices()',
    'media_save_person(uuid, text, text, text)', 'media_remove_person(uuid)', 'media_save_task(uuid, text, text, text, uuid, date)',
    'media_cancel_task(uuid)', 'media_delete_task(uuid)', 'media_begin_file(uuid, text, text, bigint)', 'media_submit(uuid, uuid[], text)',
    'media_review(uuid, integer, boolean, text)', 'media_set_caption(uuid, text)', 'media_public_key()',
    'media_save_device(text, text, text)', 'media_delete_device(text)'] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['media_push_claim()', 'media_drive_auth_get()', 'media_drive_auth_set(jsonb)', 'media_drive_state(text, text, boolean)'] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;
GRANT SELECT, UPDATE, DELETE ON public.media_files TO service_role;
GRANT DELETE ON public.media_versions TO service_role; -- older versions go once the work is approved (media-drive, "clean")
GRANT SELECT ON public.media_people, public.media_tasks, public.media_versions, public.media_drive TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('media-daily', '0 5 * * *', 'SELECT public.media_daily()');
  END IF;
END $$;
