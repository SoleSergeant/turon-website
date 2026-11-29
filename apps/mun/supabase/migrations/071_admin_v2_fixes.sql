-- 071: review fixes for admin v2 (069/070). Safe to re-run.
--
-- Applicants no longer select program_applications / program_members
-- directly. They read their application through my_program_applications()
-- (SECURITY DEFINER), which leaves out admin_notes and shows contact details
-- only on the caller's own member row. Before this, the captain could read
-- admin_notes (the admin page calls it an internal note) and every teammate's
-- phone/email straight from the tables.
--   program_applications: owner / project lead / reviewer only.
--   program_members:      your own row, or owner / project lead / reviewer.

CREATE OR REPLACE FUNCTION public.program_app_visible(p_application_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.program_applications a
    WHERE a.id = p_application_id
      AND public.has_project_role(a.project, ARRAY['lead','reviewer'])
  );
$$;
REVOKE ALL ON FUNCTION public.program_app_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.program_app_visible(uuid) TO authenticated;

DROP POLICY IF EXISTS "Applicants and project staff read applications" ON public.program_applications;
DROP POLICY IF EXISTS "Project staff read applications" ON public.program_applications;
CREATE POLICY "Project staff read applications" ON public.program_applications
  FOR SELECT TO authenticated
  USING ((SELECT public.program_app_visible(id)));

DROP POLICY IF EXISTS "Members, captain and project staff read members" ON public.program_members;
DROP POLICY IF EXISTS "Own row or project staff read members" ON public.program_members;
CREATE POLICY "Own row or project staff read members" ON public.program_members
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.program_app_visible(application_id)));
