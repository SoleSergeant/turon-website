-- 080_certificate_issue_date.sql
-- verify_certificate() also returns when the record was saved (the end of
-- the event), so the certificate opened from its QR shows the same issue
-- date as the one downloaded from the participant's account. Same rules as
-- 059: one exact code, attended only, no listing.
DROP FUNCTION IF EXISTS public.verify_certificate(text);
CREATE FUNCTION public.verify_certificate(p_code text)
RETURNS TABLE (full_name text, event text, role text, committee text, country text, award text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT full_name, event, role, committee, country, award, created_at
    FROM public.participations
   WHERE certificate_code = upper(trim(p_code)) AND attended;
$$;
REVOKE ALL ON FUNCTION public.verify_certificate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
