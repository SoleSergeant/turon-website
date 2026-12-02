-- 083: Owners can delete an application round (Vibe Turon, Turon Research, team.turon.one).
-- Its applications go with it (program_applications / program_members cascade).
-- If the deleted round was the current one, the newest remaining round of that
-- project becomes current again (its dates are left as they were); with none left,
-- the project has no round until an owner starts one.

CREATE OR REPLACE FUNCTION public.delete_program_round(p_round_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r      public.program_rounds;
  v_apps int;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can delete a round' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM public.program_rounds WHERE id = p_round_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'That round no longer exists' USING ERRCODE = 'P0002'; END IF;

  SELECT count(*) INTO v_apps FROM public.program_applications WHERE round_id = r.id;
  DELETE FROM public.program_rounds WHERE id = r.id;

  IF r.is_current THEN
    UPDATE public.program_rounds SET is_current = true
     WHERE id = (SELECT id FROM public.program_rounds WHERE project = r.project ORDER BY created_at DESC LIMIT 1);
  END IF;

  PERFORM public.log_activity('round_deleted', r.project || '_round', r.id::text,
    format('Deleted %s and its %s application%s', r.name, v_apps, CASE WHEN v_apps = 1 THEN '' ELSE 's' END));
END;
$$;
REVOKE ALL ON FUNCTION public.delete_program_round(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_program_round(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
