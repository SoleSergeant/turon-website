-- Turon Debate: the Debate lead opens and closes registration (decided 2026-11-30),
-- like the Vibe status switch. Website text stays owner-only: this function changes
-- only registration_open and registration_deadline inside site_content 'debate'.
-- p_deadline NULL = no deadline. Stored as ISO UTC ("2026-12-01T05:00:00.000Z"), the format
-- the website editor writes. Safe to re-run.
CREATE OR REPLACE FUNCTION public.set_debate_registration(p_open boolean, p_deadline timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_deadline text := coalesce(to_char(p_deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), '');
BEGIN
  IF NOT public.has_project_role('debate', ARRAY['lead']) THEN
    RAISE EXCEPTION 'Only an owner or the Turon Debate lead can open or close registration' USING ERRCODE = '42501';
  END IF;
  IF p_open IS NULL THEN
    RAISE EXCEPTION 'Say whether registration is open' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.site_content (key, value)
  VALUES ('debate', jsonb_build_object('registration_open', p_open, 'registration_deadline', v_deadline))
  ON CONFLICT (key) DO UPDATE
    SET value = coalesce(public.site_content.value, '{}'::jsonb)
             || jsonb_build_object('registration_open', p_open, 'registration_deadline', v_deadline);
  PERFORM public.log_activity('debate_registration', 'site_content', 'debate',
    CASE WHEN p_open THEN 'Opened Turon Debate registration' ELSE 'Closed Turon Debate registration' END
    || CASE WHEN p_deadline IS NOT NULL THEN format(' (deadline %s)', p_deadline) ELSE '' END);
END;
$$;
REVOKE ALL ON FUNCTION public.set_debate_registration(boolean, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_debate_registration(boolean, timestamptz) TO authenticated;
