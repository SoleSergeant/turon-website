-- 095: Turon Research, stage 1 (the School's application and what follows an acceptance).
--
--   program_default_questions('research')  the School's own form; the first round gets it too
--                                          while nobody has applied and nobody edited it
--   research_rounds     what accepted students need: Telegram group link, date to confirm by
--   research_students   one row per accepted application: "I commit", parent's permission, group
--   research_helpers    people who offered to mentor, lead a group or review (research.turon.one/help)
--
-- Students and parents never touch the tables; they use the functions below. A parent has no
-- account: the code in the link (20 random characters) is the key, and it only works while the
-- student has a place.

-- ── 1. The form ──────────────────────────────────────────────────────
DO $$
DECLARE
  src text := pg_get_functiondef('public.program_default_questions(text)'::regprocedure);
  a int := position('WHEN ''research'' THEN' IN src);
  b int := position('WHEN ''team'' THEN' IN src);
  v_old jsonb := public.program_default_questions('research');
BEGIN
  IF a = 0 OR b <= a THEN RAISE EXCEPTION 'program_default_questions() is not the expected version'; END IF;
  EXECUTE substr(src, 1, a - 1) || $new$WHEN 'research' THEN $j$[
  {"id": "wonder", "label": "Describe something in your community you have wondered about", "help": "There’s no right answer, and it can be small. Aim for 100–150 words.", "type": "long", "required": true},
  {"id": "why", "label": "Why do you want to learn research?", "help": "Write it as you would tell a friend. Aim for 100 words.", "type": "long", "required": true},
  {"id": "time", "label": "Can you join one weekend session a week for 8 weeks, and do 2–3 hours of homework?", "type": "choice", "options": ["Yes", "Not every week"], "required": true},
  {"id": "net", "label": "Do you have regular internet?", "help": "If not, we’ll look for a partner school you can join from.", "type": "choice", "options": ["Yes", "No, or it’s weak"], "required": true}
]$j$::jsonb
    $new$ || substr(src, b);
  UPDATE public.program_rounds r SET questions = public.program_default_questions('research')
   WHERE r.project = 'research' AND r.questions = v_old
     AND NOT EXISTS (SELECT 1 FROM public.program_applications x WHERE x.round_id = r.id);
END $$;

-- ── 2. Tables ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.research_rounds (
  round_id   uuid PRIMARY KEY REFERENCES public.program_rounds(id) ON DELETE CASCADE,
  group_url  text CHECK (group_url IS NULL OR (group_url ~ '^https://t\.me/' AND length(group_url) <= 200)),
  confirm_by timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.research_students (
  application_id      uuid PRIMARY KEY REFERENCES public.program_applications(id) ON DELETE CASCADE,
  parent_code         text NOT NULL UNIQUE DEFAULT substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 21, 20),
  committed_at        timestamptz,
  adult_at            timestamptz,
  group_opened_at     timestamptz,
  parent_name         text,
  parent_agreed_at    timestamptz,
  parent_withdrawn_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.research_helpers (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role         text NOT NULL CHECK (role IN ('mentor','group','review')),
  full_name    text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  contact      text NOT NULL CHECK (length(contact) BETWEEN 3 AND 200),
  about        text CHECK (length(about) <= 2000),
  contacted_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS research_helpers_created_idx ON public.research_helpers (created_at DESC);

ALTER TABLE public.research_rounds   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_helpers  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.research_rounds, public.research_students, public.research_helpers FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.research_rounds TO authenticated;
-- Not the parent's code: staff see whether a parent agreed, but can't open the parent's page.
GRANT SELECT (application_id, committed_at, adult_at, group_opened_at, parent_name, parent_agreed_at, parent_withdrawn_at, created_at)
  ON public.research_students TO authenticated;
GRANT SELECT, DELETE ON public.research_helpers TO authenticated;
GRANT UPDATE (contacted_at) ON public.research_helpers TO authenticated;

DROP POLICY IF EXISTS "Research lead sets the round details" ON public.research_rounds;
CREATE POLICY "Research lead sets the round details" ON public.research_rounds
  FOR ALL TO authenticated
  USING ((SELECT public.has_project_role('research', ARRAY['lead'])))
  WITH CHECK ((SELECT public.has_project_role('research', ARRAY['lead']))
    AND EXISTS (SELECT 1 FROM public.program_rounds r WHERE r.id = round_id AND r.project = 'research'));

DROP POLICY IF EXISTS "Research staff read the checklist" ON public.research_students;
CREATE POLICY "Research staff read the checklist" ON public.research_students
  FOR SELECT TO authenticated USING ((SELECT public.has_project_role('research', ARRAY['lead','reviewer'])));

DROP POLICY IF EXISTS "Research lead reads helpers" ON public.research_helpers;
CREATE POLICY "Research lead reads helpers" ON public.research_helpers
  FOR SELECT TO authenticated USING ((SELECT public.has_project_role('research', ARRAY['lead'])));
DROP POLICY IF EXISTS "Research lead marks helpers contacted" ON public.research_helpers;
CREATE POLICY "Research lead marks helpers contacted" ON public.research_helpers
  FOR UPDATE TO authenticated USING ((SELECT public.has_project_role('research', ARRAY['lead'])))
  WITH CHECK ((SELECT public.has_project_role('research', ARRAY['lead'])));
DROP POLICY IF EXISTS "Research lead deletes helpers" ON public.research_helpers;
CREATE POLICY "Research lead deletes helpers" ON public.research_helpers
  FOR DELETE TO authenticated USING ((SELECT public.has_project_role('research', ARRAY['lead'])));

-- ── 3. An accepted student gets a checklist ──────────────────────────
CREATE OR REPLACE FUNCTION public.trg_research_student()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.research_students (application_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_research_student() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS research_student ON public.program_applications;
CREATE TRIGGER research_student AFTER INSERT OR UPDATE OF status ON public.program_applications
  FOR EACH ROW WHEN (NEW.project = 'research' AND NEW.status = 'accepted')
  EXECUTE FUNCTION public.trg_research_student();
INSERT INTO public.research_students (application_id)
  SELECT id FROM public.program_applications WHERE project = 'research' AND status = 'accepted'
  ON CONFLICT DO NOTHING;

-- ── 4. The student ───────────────────────────────────────────────────
-- My place in the current round, or NULL when I don't have one.
CREATE OR REPLACE FUNCTION public.my_research_place()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'committed_at', s.committed_at, 'adult_at', s.adult_at, 'group_opened_at', s.group_opened_at,
    'parent_code', s.parent_code, 'parent_agreed_at', s.parent_agreed_at, 'parent_withdrawn_at', s.parent_withdrawn_at,
    'group_url', d.group_url, 'confirm_by', d.confirm_by)
  FROM public.program_applications a
  JOIN public.program_rounds r ON r.id = a.round_id AND r.is_current
  JOIN public.research_students s ON s.application_id = a.id
  LEFT JOIN public.research_rounds d ON d.round_id = r.id
  WHERE a.captain_id = auth.uid() AND a.project = 'research' AND a.status = 'accepted';
$$;

-- p_step: 'commit' (I'm in), 'adult' (I'm 18 or older), 'minor' (undo that), 'group' (opened the group link).
CREATE OR REPLACE FUNCTION public.research_step(p_step text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_step IS NULL OR p_step NOT IN ('commit','adult','minor','group') THEN
    RAISE EXCEPTION 'Unknown step' USING ERRCODE = '22023';
  END IF;
  UPDATE public.research_students s SET
    committed_at    = CASE WHEN p_step = 'commit' THEN coalesce(s.committed_at, now()) ELSE s.committed_at END,
    adult_at        = CASE p_step WHEN 'adult' THEN coalesce(s.adult_at, now()) WHEN 'minor' THEN NULL ELSE s.adult_at END,
    group_opened_at = CASE WHEN p_step = 'group' THEN coalesce(s.group_opened_at, now()) ELSE s.group_opened_at END
  FROM public.program_applications a JOIN public.program_rounds r ON r.id = a.round_id
  WHERE s.application_id = a.id AND r.is_current AND a.project = 'research' AND a.status = 'accepted' AND a.captain_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'You don''t have a place in this round.' USING ERRCODE = '42501'; END IF;
  RETURN public.my_research_place();
END;
$$;

-- ── 5. The parent (no account) ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.research_parent_page(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('student', m.full_name, 'agreed_at', s.parent_agreed_at, 'withdrawn_at', s.parent_withdrawn_at)
  FROM public.research_students s
  JOIN public.program_applications a ON a.id = s.application_id AND a.status = 'accepted'
  JOIN public.program_members m ON m.application_id = a.id AND m.is_captain
  WHERE s.parent_code = lower(btrim(p_code));
$$;

CREATE OR REPLACE FUNCTION public.research_parent_answer(p_code text, p_agree boolean, p_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
BEGIN
  IF p_agree IS NULL THEN RAISE EXCEPTION 'Please choose an answer' USING ERRCODE = '22023'; END IF;
  IF p_agree AND (v_name IS NULL OR length(v_name) NOT BETWEEN 3 AND 120) THEN
    RAISE EXCEPTION 'Please write your full name' USING ERRCODE = '22023';
  END IF;
  UPDATE public.research_students s SET
    parent_name         = CASE WHEN p_agree THEN v_name ELSE s.parent_name END,
    parent_agreed_at    = CASE WHEN p_agree THEN now() END,
    parent_withdrawn_at = CASE WHEN p_agree THEN NULL ELSE now() END
  FROM public.program_applications a
  WHERE a.id = s.application_id AND a.status = 'accepted' AND s.parent_code = lower(btrim(p_code))
    -- Only a permission that was given can be withdrawn.
    AND (p_agree OR s.parent_agreed_at IS NOT NULL);
  IF NOT FOUND THEN RAISE EXCEPTION 'This link doesn''t work any more. Ask your child for a new one.' USING ERRCODE = 'P0002'; END IF;
  RETURN public.research_parent_page(p_code);
END;
$$;

-- ── 6. People who want to help ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.research_offer_help(p_role text, p_name text, p_contact text, p_about text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h json := nullif(current_setting('request.headers', true), '')::json;
  ip text := coalesce(h ->> 'cf-connecting-ip', nullif(btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''));
  v text;
  v_name text := btrim(coalesce(p_name, ''));
  v_contact text := btrim(coalesce(p_contact, ''));
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('mentor','group','review') THEN RAISE EXCEPTION 'Choose how you want to help' USING ERRCODE = '22023'; END IF;
  IF length(v_name) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Please write your name' USING ERRCODE = '22023'; END IF;
  IF length(v_contact) NOT BETWEEN 3 AND 200 THEN RAISE EXCEPTION 'Please write an email or Telegram username' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(p_about, '')) > 2000 THEN RAISE EXCEPTION 'That is too long' USING ERRCODE = '22023'; END IF;
  -- The contact form's limiter (086): a one-way code of the address, kept an hour.
  IF ip IS NOT NULL THEN
    v := encode(sha256(convert_to('help' || ip || current_date::text, 'UTF8')), 'hex');
    DELETE FROM public.contact_rate WHERE created_at < now() - interval '1 hour';
    IF (SELECT count(*) FROM public.contact_rate WHERE visitor = v) >= 10 THEN
      RAISE EXCEPTION 'Too many messages. Please try again later.' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public.contact_rate (visitor) VALUES (v);
  END IF;
  IF (SELECT count(*) FROM public.research_helpers WHERE created_at > now() - interval '1 hour') >= 200 THEN
    RAISE EXCEPTION 'The form is busy. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.research_helpers (role, full_name, contact, about)
  VALUES (p_role, v_name, v_contact, nullif(btrim(coalesce(p_about, '')), ''));
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.my_research_place()', 'public.research_step(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.research_parent_page(text)', 'public.research_parent_answer(text, boolean, text)',
    'public.research_offer_help(text, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
