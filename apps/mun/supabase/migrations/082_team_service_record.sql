-- 082_team_service_record.sql
-- The team member dashboard on team.turon.one/dashboard: a service record.
-- A member signs in with the email the Owner gave them in the Team list and
-- sees when they joined, the roles they have held, and a printable letter
-- confirming their time on the team. Anyone can check a letter at
-- team.turon.one/verify/CODE.
--
--   team_members.joined_on / left_on   month precision (1st of the month); public like the rest of the row
--   team_member_private                one row per member: sign-in email + letter code (Owners only)
--   team_service                       earlier roles (Owners only)
-- Members read their own record only through my_service_record(). Safe to re-run.

ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS joined_on date,
  ADD COLUMN IF NOT EXISTS left_on   date;
ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_dates_check;
ALTER TABLE public.team_members ADD CONSTRAINT team_members_dates_check
  CHECK (joined_on IS NULL OR left_on IS NULL OR left_on >= joined_on);

-- ── Private details ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.team_member_private (
  member_id   uuid PRIMARY KEY REFERENCES public.team_members(id) ON DELETE CASCADE,
  email       text CHECK (email IS NULL OR (email = lower(btrim(email)) AND email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')),
  verify_code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
);
CREATE INDEX IF NOT EXISTS team_member_private_email_idx ON public.team_member_private (email);

CREATE TABLE IF NOT EXISTS public.team_service (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id   uuid NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (length(btrim(role)) BETWEEN 1 AND 120),
  team        text NOT NULL CHECK (length(btrim(team)) BETWEEN 1 AND 60),
  started_on  date,
  ended_on    date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (started_on IS NULL OR ended_on IS NULL OR ended_on >= started_on)
);
CREATE INDEX IF NOT EXISTS team_service_member_idx ON public.team_service (member_id, started_on);

ALTER TABLE public.team_member_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_service ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_member_private, public.team_service FROM anon;

DROP POLICY IF EXISTS "Owners manage team private details" ON public.team_member_private;
CREATE POLICY "Owners manage team private details" ON public.team_member_private
  FOR ALL TO authenticated USING ((SELECT public.is_owner())) WITH CHECK ((SELECT public.is_owner()));
DROP POLICY IF EXISTS "Owners manage team service" ON public.team_service;
CREATE POLICY "Owners manage team service" ON public.team_service
  FOR ALL TO authenticated USING ((SELECT public.is_owner())) WITH CHECK ((SELECT public.is_owner()));

-- Every member gets a private row (and so a letter code), now and on insert.
CREATE OR REPLACE FUNCTION public.trg_team_members_private()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.team_member_private (member_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS team_members_private ON public.team_members;
CREATE TRIGGER team_members_private AFTER INSERT ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.trg_team_members_private();
REVOKE EXECUTE ON FUNCTION public.trg_team_members_private() FROM PUBLIC, anon, authenticated;

INSERT INTO public.team_member_private (member_id)
SELECT id FROM public.team_members ON CONFLICT DO NOTHING;

-- ── Shared shape: one member's record (no email) ─────────────────────
CREATE OR REPLACE FUNCTION public.team_record_json(p_member_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', m.id, 'name', m.name, 'role', m.role, 'team', m.team, 'is_past', m.is_past, 'is_visible', m.is_visible,
    'joined_on', m.joined_on, 'left_on', m.left_on,
    'photo_url', m.photo_url, 'photo_x', m.photo_x, 'photo_y', m.photo_y, 'photo_zoom', m.photo_zoom,
    'verify_code', p.verify_code,
    'history', coalesce((
      SELECT jsonb_agg(jsonb_build_object('role', s.role, 'team', s.team, 'started_on', s.started_on, 'ended_on', s.ended_on)
                       ORDER BY s.started_on NULLS FIRST, s.created_at)
      FROM public.team_service s WHERE s.member_id = m.id), '[]'::jsonb),
    'president', (
      SELECT x.name FROM public.team_members x
      WHERE x.team = 'Leadership' AND NOT x.is_past AND x.role ILIKE 'president%'
      ORDER BY x.sort_order LIMIT 1)
  )
  FROM public.team_members m
  JOIN public.team_member_private p ON p.member_id = m.id
  WHERE m.id = p_member_id;
$$;
REVOKE EXECUTE ON FUNCTION public.team_record_json(uuid) FROM PUBLIC, anon, authenticated;

-- The signed-in member's record(s), matched by their login email.
CREATE OR REPLACE FUNCTION public.my_service_record()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(public.team_record_json(p.member_id) ORDER BY m.is_past, m.sort_order), '[]'::jsonb)
  FROM public.team_member_private p
  JOIN public.team_members m ON m.id = p.member_id
  WHERE p.email IS NOT NULL AND p.email = lower(auth.jwt() ->> 'email');
$$;
REVOKE ALL ON FUNCTION public.my_service_record() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_service_record() TO authenticated;

-- Public check of a letter: the record behind a code, without photo or links.
CREATE OR REPLACE FUNCTION public.verify_team_letter(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.team_record_json(p.member_id) - 'photo_url' - 'photo_x' - 'photo_y' - 'photo_zoom' - 'is_visible' - 'id'
  FROM public.team_member_private p
  WHERE p.verify_code = upper(btrim(coalesce(p_code, '')))
    AND length(btrim(coalesce(p_code, ''))) BETWEEN 6 AND 16;
$$;
REVOKE ALL ON FUNCTION public.verify_team_letter(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_team_letter(text) TO anon, authenticated;

COMMENT ON TABLE public.team_member_private IS 'Owners only. Sign-in email for the team dashboard and the code that verifies a service letter (team.turon.one/verify/CODE).';
COMMENT ON TABLE public.team_service IS 'Owners only. Earlier roles of a team member, shown on their service record and letter.';

NOTIFY pgrst, 'reload schema';
