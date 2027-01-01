-- 098_require_two_step_for_chairs_and_membership_list.sql
-- Two admin checks skipped two-step sign-in (086): is_chair_of(), and the Lead's part of
-- list_admin_memberships(). Both now need the code once the person has an authenticator app on.
-- Applied live 2027-01-01 as require_two_step_for_chairs_and_membership_list. Safe to re-run.

create or replace function public.is_chair_of(p_committee_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  SELECT p_committee_id IS NOT NULL AND public.two_step_ok() AND EXISTS (
    SELECT 1 FROM public.admin_users
    WHERE email = auth.jwt() ->> 'email'
      AND is_active = true
      AND role IN ('chair', 'co_chair')
      AND committee_id = p_committee_id
  );
$function$;

create or replace function public.list_admin_memberships()
 returns table(id uuid, email text, full_name text, is_active boolean, project text, role text, created_at timestamp with time zone, created_by text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  SELECT m.id, m.email, u.full_name::text, coalesce(u.is_active, false), m.project, m.role, m.created_at, m.created_by
  FROM public.admin_memberships m
  JOIN public.admin_users u ON u.email = m.email
  WHERE public.is_owner()
     OR (public.two_step_ok() AND EXISTS (
                SELECT 1 FROM public.admin_memberships x
                JOIN public.admin_users xu ON xu.email = x.email AND xu.is_active
                WHERE x.email = lower(auth.jwt() ->> 'email') AND x.role = 'lead' AND x.project = m.project))
  ORDER BY lower(coalesce(u.full_name::text, m.email)), m.project, m.role;
$function$;
