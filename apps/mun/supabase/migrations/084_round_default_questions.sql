-- 084: every new application round starts with questions.
-- start_program_round() copies the newest round's questions, as before; when
-- there is nothing to copy (no earlier round, e.g. after deleting it, or an
-- empty list) it uses the project's basic questions below, the same ones the
-- first rounds were seeded with (070 for Vibe and Research, 081 for the team).
-- Leads and owners still edit them in the round editor.

CREATE OR REPLACE FUNCTION public.program_default_questions(p_project text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT CASE p_project
    WHEN 'vibe' THEN $j$[
  {"id": "idea", "label": "What do you want to build, and what problem does it solve?", "type": "long", "required": true},
  {"id": "why", "label": "Why does this problem matter to you?", "type": "long", "required": true},
  {"id": "skills", "label": "What skills does your team bring?", "help": "Design, code, research, pitching: anything counts. If you are applying alone, tell us about yourself.", "type": "long", "required": true},
  {"id": "laptop", "label": "Will you have a laptop at the event?", "type": "choice", "options": ["Yes, everyone on the team has one", "Some of us do", "No"], "required": true}
]$j$::jsonb
    WHEN 'research' THEN $j$[
  {"id": "topic", "label": "What question or topic would you like to research?", "type": "long", "required": true},
  {"id": "why", "label": "Why does it interest you?", "type": "long", "required": true},
  {"id": "experience", "label": "Any research or project experience so far?", "help": "School projects, olympiads, competitions or your own reading. \"None yet\" is a fine answer.", "type": "long", "required": false},
  {"id": "heard_from", "label": "How did you hear about Turon Research?", "type": "choice", "options": ["Telegram", "Instagram", "School", "A friend", "Other"], "required": false}
]$j$::jsonb
    WHEN 'team' THEN $j$[
  {"id": "role", "label": "Which role are you applying for?", "type": "choice", "options": ["TuronMUN team", "Turon Debate team", "Vibe Turon team", "Media", "Academics", "Operations", "Volunteer"], "required": true},
  {"id": "why", "label": "Why do you want to join Turon?", "type": "long", "required": true},
  {"id": "experience", "label": "What have you done that fits this role?", "help": "Clubs, events, design, writing, organising: anything counts. \"Nothing yet\" is a fine answer.", "type": "long", "required": false},
  {"id": "time", "label": "How many hours a week can you give?", "type": "short", "required": false}
]$j$::jsonb
    ELSE '[]'::jsonb
  END;
$f$;
REVOKE EXECUTE ON FUNCTION public.program_default_questions(text) FROM PUBLIC, anon, authenticated;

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
  -- Nothing to copy (first round, or the last one had no questions): the basic set.
  IF v_prev IS NULL OR jsonb_array_length(v_prev) = 0 THEN
    v_prev := public.program_default_questions(p_project);
  END IF;
  UPDATE public.program_rounds SET is_current = false WHERE project = p_project AND is_current;
  INSERT INTO public.program_rounds (project, name, team_max, questions, is_current)
  VALUES (p_project, btrim(p_name), v_max, coalesce(v_prev, '[]'::jsonb), true)
  RETURNING id INTO v_id;
  PERFORM public.log_activity('round_started', p_project || '_round', v_id::text, format('Started %s', btrim(p_name)));
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.start_program_round(text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_program_round(text, text, int) TO authenticated;

NOTIFY pgrst, 'reload schema';
