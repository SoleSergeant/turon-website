-- 085: questions asked only for some answers (team.turon.one: a role's own questions).
--
-- A question may carry "show_if": {"question": "<id of an earlier one-choice
-- question>", "values": ["Media", ...]}. Without it, everyone is asked.
--   program_check_questions: up to 60 questions (was 30); show_if must point at
--     an earlier one-choice question and name only its options.
--   program_clean_answers: a question the applicant isn't asked (its trigger
--     question was hidden, or answered with another option) is not required,
--     and any answer to it is dropped.
-- Rounds without show_if behave exactly as before.

CREATE OR REPLACE FUNCTION public.program_check_questions(p_questions jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  q   jsonb;
  ids text[] := '{}';
  choice_ids text[] := '{}';
  v_id text;
  v_if jsonb;
  v_target jsonb;
  v_val text;
BEGIN
  IF jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Questions must be a list' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_questions) > 60 THEN
    RAISE EXCEPTION 'At most 60 questions' USING ERRCODE = '22023';
  END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    v_id := nullif(btrim(q ->> 'id'), '');
    IF jsonb_typeof(q) <> 'object' OR v_id IS NULL OR nullif(btrim(q ->> 'label'), '') IS NULL THEN
      RAISE EXCEPTION 'Every question needs an id and a label' USING ERRCODE = '22023';
    END IF;
    IF v_id = ANY (ids) THEN
      RAISE EXCEPTION 'Two questions share the id %', v_id USING ERRCODE = '22023';
    END IF;
    IF coalesce(q ->> 'type', '') NOT IN ('short','long','choice') THEN
      RAISE EXCEPTION 'Question "%" has an unknown type', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    IF q ->> 'type' = 'choice' AND (jsonb_typeof(q -> 'options') IS DISTINCT FROM 'array' OR jsonb_array_length(q -> 'options') = 0) THEN
      RAISE EXCEPTION 'Question "%" needs at least one option', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    IF q ? 'required' AND jsonb_typeof(q -> 'required') <> 'boolean' THEN
      RAISE EXCEPTION 'Question "%": required must be true or false', q ->> 'label' USING ERRCODE = '22023';
    END IF;
    IF q ? 'show_if' AND jsonb_typeof(q -> 'show_if') <> 'null' THEN
      v_if := q -> 'show_if';
      IF jsonb_typeof(v_if) <> 'object' OR NOT ((v_if ->> 'question') = ANY (choice_ids))
         OR jsonb_typeof(v_if -> 'values') IS DISTINCT FROM 'array' OR jsonb_array_length(v_if -> 'values') = 0 THEN
        RAISE EXCEPTION 'Question "%" can only depend on answers to a one-choice question above it', q ->> 'label' USING ERRCODE = '22023';
      END IF;
      SELECT value INTO v_target FROM jsonb_array_elements(p_questions) WHERE value ->> 'id' = v_if ->> 'question' LIMIT 1;
      FOR v_val IN SELECT jsonb_array_elements_text(v_if -> 'values') LOOP
        IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_target -> 'options') o WHERE o = v_val) THEN
          RAISE EXCEPTION 'Question "%" depends on "%", which is not one of the choices', q ->> 'label', v_val USING ERRCODE = '22023';
        END IF;
      END LOOP;
    END IF;
    ids := ids || v_id;
    IF q ->> 'type' = 'choice' THEN choice_ids := choice_ids || v_id; END IF;
  END LOOP;
  RETURN p_questions;
END;
$$;

CREATE OR REPLACE FUNCTION public.program_clean_answers(p_questions jsonb, p_answers jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  q   jsonb;
  v   text;
  lim int;
  v_out jsonb := '{}'::jsonb;
  v_if jsonb;
BEGIN
  IF p_answers IS NOT NULL AND jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'Answers must be an object' USING ERRCODE = '22023';
  END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    -- Not asked of this applicant: the question it depends on (an earlier one,
    -- already cleaned into v_out) wasn't answered with one of its values.
    v_if := q -> 'show_if';
    IF v_if IS NOT NULL AND jsonb_typeof(v_if) = 'object' AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(v_if -> 'values') x
          WHERE x = v_out ->> (v_if ->> 'question')) THEN
      CONTINUE;
    END IF;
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

REVOKE EXECUTE ON FUNCTION public.program_check_questions(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.program_clean_answers(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
