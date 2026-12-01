-- 080_team_site.sql
-- team.turon.one: "Join the team" applications use the shared application
-- system (070) as a third project, 'team'. One person per application (no
-- teams), like Turon Research. Only Owners manage it: has_project_role('team', …)
-- is true for owners, and nobody holds a 'team' membership.
--
-- The applicant picks their role with the first question ("role"), which the
-- Owner can edit like any other question on team.turon.one/admin.
-- Safe to re-run.

-- ── Allow the project ────────────────────────────────────────────────
ALTER TABLE public.program_rounds DROP CONSTRAINT IF EXISTS program_rounds_project_check;
ALTER TABLE public.program_rounds ADD CONSTRAINT program_rounds_project_check
  CHECK (project IN ('vibe','research','team'));
ALTER TABLE public.program_rounds DROP CONSTRAINT IF EXISTS program_rounds_check;
ALTER TABLE public.program_rounds ADD CONSTRAINT program_rounds_check
  CHECK (project NOT IN ('research','team') OR team_max = 1);
ALTER TABLE public.program_applications DROP CONSTRAINT IF EXISTS program_applications_project_check;
ALTER TABLE public.program_applications ADD CONSTRAINT program_applications_project_check
  CHECK (project IN ('vibe','research','team'));

-- ── Round RPCs: accept 'team', always one person ─────────────────────
CREATE OR REPLACE FUNCTION public.start_program_round(p_project text, p_name text, p_team_max int)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prev jsonb;
  v_id   uuid;
  v_max  int := CASE WHEN p_project IN ('research','team') THEN 1 ELSE coalesce(p_team_max, 4) END;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can start a new round' USING ERRCODE = '42501';
  END IF;
  IF p_project NOT IN ('vibe','research','team') THEN RAISE EXCEPTION 'Unknown project %', p_project USING ERRCODE = '22023'; END IF;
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
  v_max := CASE WHEN r.project IN ('research','team') THEN 1 ELSE coalesce(p_team_max, r.team_max) END;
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

REVOKE ALL ON FUNCTION public.start_program_round(text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_program_round(text, text, int) TO authenticated;
REVOKE ALL ON FUNCTION public.update_program_round(uuid, timestamptz, timestamptz, jsonb, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_program_round(uuid, timestamptz, timestamptz, jsonb, int) TO authenticated;

-- ── The team list: groups used by team.turon.one ─────────────────────
-- team_members.team is the group: Leadership, TuronMUN, Turon Debate,
-- Vibe Turon, Volunteers (is_past = "Contributed"). Older free-text values
-- still show, under their own name.
COMMENT ON COLUMN public.team_members.team IS
  'Group on team.turon.one: Leadership, TuronMUN, Turon Debate, Vibe Turon or Volunteers. is_past moves a person to Contributed.';
ALTER TABLE public.team_members ALTER COLUMN team SET DEFAULT 'TuronMUN';

-- ── Seed: the first round (closed until an Owner sets dates) ─────────
INSERT INTO public.program_rounds (project, name, team_max, is_current, questions)
SELECT 'team', 'Join the team', 1, true, $j$[
  {"id": "role", "label": "Which role are you applying for?", "type": "choice", "options": ["TuronMUN team", "Turon Debate team", "Vibe Turon team", "Media", "Academics", "Operations", "Volunteer"], "required": true},
  {"id": "why", "label": "Why do you want to join Turon?", "type": "long", "required": true},
  {"id": "experience", "label": "What have you done that fits this role?", "help": "Clubs, events, design, writing, organising: anything counts. \"Nothing yet\" is a fine answer.", "type": "long", "required": false},
  {"id": "time", "label": "How many hours a week can you give?", "type": "short", "required": false}
]$j$::jsonb
WHERE NOT EXISTS (SELECT 1 FROM public.program_rounds WHERE project = 'team');

NOTIFY pgrst, 'reload schema';
