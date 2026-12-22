-- 088_admin_android_app.sql
-- The Android app of Turon Admin (apps/admin-app): its phones in the notification list, and the
-- private place its installer is downloaded from.

-- ── Phones ───────────────────────────────────────────────────────────────
-- Same table as the browsers (087), so topics, levels, grouping and clean-up stay in one place.
-- A phone is 'fcm:<Firebase token>' and has no keys: Firebase does the encryption.
ALTER TABLE public.push_subscriptions ALTER COLUMN p256dh DROP NOT NULL, ALTER COLUMN auth DROP NOT NULL;
ALTER TABLE public.push_subscriptions
  DROP CONSTRAINT IF EXISTS push_subscriptions_endpoint_check,
  DROP CONSTRAINT IF EXISTS push_subscriptions_p256dh_check,
  DROP CONSTRAINT IF EXISTS push_subscriptions_auth_check,
  DROP CONSTRAINT IF EXISTS push_subscriptions_device_check;
ALTER TABLE public.push_subscriptions ADD CONSTRAINT push_subscriptions_device_check CHECK (
  length(endpoint) <= 1000 AND (
    -- Only the browsers' own push services: the server posts to this address.
    (endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
      AND p256dh IS NOT NULL AND p256dh ~ '^[A-Za-z0-9_-]{87}=?$'
      AND auth IS NOT NULL AND auth ~ '^[A-Za-z0-9_-]{22}(==)?$')
    OR (endpoint ~ '^fcm:[A-Za-z0-9_:-]+$' AND length(endpoint) BETWEEN 24 AND 904 AND p256dh IS NULL AND auth IS NULL)
  ));

CREATE OR REPLACE FUNCTION public.save_push_device(p_token text, p_topics text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_any_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  -- The same phone used by someone else before: it belongs to whoever is signed in now.
  INSERT INTO public.push_subscriptions (user_id, endpoint, topics)
  VALUES (auth.uid(), 'fcm:' || p_token,
          ARRAY(SELECT t.id FROM public.push_topics() t WHERE t.id = ANY (p_topics)))
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, topics = EXCLUDED.topics, updated_at = now();
  DELETE FROM public.push_subscriptions WHERE id IN (
    SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() ORDER BY updated_at DESC OFFSET 10);
END $$;
REVOKE ALL ON FUNCTION public.save_push_device(text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_push_device(text, text[]) TO authenticated;

-- ── Installer ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.app_releases (
  version_code integer PRIMARY KEY CHECK (version_code > 0),
  version_name text NOT NULL CHECK (version_name ~ '^\d+\.\d+\.\d+$'),
  notes        text CHECK (length(notes) <= 500),
  path         text NOT NULL UNIQUE CHECK (path ~ '^TuronAdmin-[A-Za-z0-9._-]+\.apk$'),
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_releases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_releases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.app_releases TO authenticated;
DROP POLICY IF EXISTS "Admins see releases" ON public.app_releases;
CREATE POLICY "Admins see releases" ON public.app_releases FOR SELECT TO authenticated USING ((SELECT public.is_any_admin()));
DROP POLICY IF EXISTS "Owners add releases" ON public.app_releases;
CREATE POLICY "Owners add releases" ON public.app_releases FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_owner()));
DROP POLICY IF EXISTS "Owners remove releases" ON public.app_releases;
CREATE POLICY "Owners remove releases" ON public.app_releases FOR DELETE TO authenticated USING ((SELECT public.is_owner()));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('admin-app', 'admin-app', false, 52428800, ARRAY['application/vnd.android.package-archive'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "admin-app read" ON storage.objects;
CREATE POLICY "admin-app read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'admin-app' AND public.is_any_admin());
DROP POLICY IF EXISTS "admin-app insert" ON storage.objects;
CREATE POLICY "admin-app insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'admin-app' AND public.is_owner());
DROP POLICY IF EXISTS "admin-app delete" ON storage.objects;
CREATE POLICY "admin-app delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'admin-app' AND public.is_owner());
