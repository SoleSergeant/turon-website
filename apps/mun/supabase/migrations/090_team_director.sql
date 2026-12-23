-- 090_team_director.sql
-- A "Director" level for the Turon team: reads the applications to join the team and accepts,
-- waitlists or rejects them. Nothing else: the form and dates, the team list, decision emails,
-- CSV export, deleting and every project stay as they were. Only Owners add or remove Directors.
--
-- The level exists only in 'team', so adding it to the shared application checks below
-- opens nothing in Vibe Turon or Turon Research.

ALTER TABLE public.admin_memberships DROP CONSTRAINT IF EXISTS admin_memberships_pair;
ALTER TABLE public.admin_memberships ADD CONSTRAINT admin_memberships_pair CHECK (
     (project = 'all'      AND role = 'owner')
  OR (project = 'mun'      AND role IN ('lead','academics','logistics','desk'))
  OR (project = 'debate'   AND role IN ('lead','reviewer','judge','desk'))
  OR (project = 'vibe'     AND role IN ('lead','reviewer','desk'))
  OR (project = 'research' AND role IN ('lead','reviewer'))
  OR (project = 'team'     AND role = 'director')
);

-- Change one line in each function and keep the rest as it is live (as in 086).
-- Stops if a function isn't the expected version.
DO $$
DECLARE
  c   record;
  src text;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('public.program_app_visible(uuid)'::regprocedure,
     $q$ARRAY['lead','reviewer']$q$, $q$ARRAY['lead','reviewer','director']$q$),
    ('public.decide_program_application(uuid, text, text)'::regprocedure,
     $q$ARRAY['lead','reviewer']$q$, $q$ARRAY['lead','reviewer','director']$q$),
    ('public.add_admin_membership(text, text, text, text)'::regprocedure,
     $q$OR (p_project = 'research' AND p_role IN ('lead','reviewer'))$q$,
     $q$OR (p_project = 'research' AND p_role IN ('lead','reviewer'))
    OR (p_project = 'team'     AND p_role = 'director')$q$)
  ) AS v(f, was, becomes) LOOP
    src := pg_get_functiondef(c.f);
    IF position('director' IN src) > 0 THEN CONTINUE; END IF;
    IF position(c.was IN src) = 0 THEN RAISE EXCEPTION '% is not the expected version', c.f; END IF;
    EXECUTE replace(src, c.was, c.becomes);
  END LOOP;
END $$;
