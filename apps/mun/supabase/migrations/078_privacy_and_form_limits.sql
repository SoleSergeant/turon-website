-- 078_privacy_and_form_limits.sql
-- 1. site_content.updated_by holds the editing admin's email. The table is readable by
--    anyone (the site loads its text from it), so that email was public through the API.
--    Visitors and signed-in users now read only key/value/updated_at; admins get the
--    editor's email through site_content_editors().
-- 2. contact_messages and newsletter_subscribers accept inserts from anyone. Add size
--    limits and a rate limit so a bot can't fill the database.
-- Safe to re-run.

-- 1. site_content: hide updated_by -----------------------------------------------------
REVOKE SELECT ON public.site_content FROM anon, authenticated;
GRANT SELECT (key, value, updated_at) ON public.site_content TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.site_content_editors()
RETURNS TABLE (key text, updated_by text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.key, s.updated_by FROM public.site_content s WHERE public.is_active_admin();
$$;
REVOKE ALL ON FUNCTION public.site_content_editors() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.site_content_editors() TO authenticated;

-- 2. contact form and newsletter: size limits ---------------------------------------------
ALTER TABLE public.contact_messages DROP CONSTRAINT IF EXISTS contact_messages_sizes;
ALTER TABLE public.contact_messages ADD CONSTRAINT contact_messages_sizes CHECK (
  char_length(coalesce(full_name, '')) <= 200
  AND char_length(coalesce(email, '')) <= 254
  AND char_length(coalesce(phone, '')) <= 40
  AND char_length(coalesce(subject, '')) <= 300
  AND char_length(coalesce(message, '')) <= 5000
  AND (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
) NOT VALID;

ALTER TABLE public.newsletter_subscribers DROP CONSTRAINT IF EXISTS newsletter_subscribers_sizes;
ALTER TABLE public.newsletter_subscribers ADD CONSTRAINT newsletter_subscribers_sizes CHECK (
  char_length(email) <= 254
  AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  AND char_length(coalesce(source, '')) <= 200
) NOT VALID;

-- 3. rate limits (checked as the table owner, so visitors' row visibility doesn't matter) --
-- Contact: 3 messages per email per hour, 60 per hour in total.
-- Newsletter: 100 new sign-ups per hour in total (one row per email already).
CREATE OR REPLACE FUNCTION public.trg_contact_rate_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_active_admin() THEN RETURN NEW; END IF;
  IF (SELECT count(*) FROM public.contact_messages
      WHERE lower(email) = lower(NEW.email) AND created_at > now() - interval '1 hour') >= 3 THEN
    RAISE EXCEPTION 'Too many messages from this address. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.contact_messages WHERE created_at > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'The contact form is busy. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_contact_rate_limit() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS contact_rate_limit ON public.contact_messages;
CREATE TRIGGER contact_rate_limit BEFORE INSERT ON public.contact_messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_contact_rate_limit();

CREATE OR REPLACE FUNCTION public.trg_newsletter_rate_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.newsletter_subscribers
      WHERE subscribed_at > now() - interval '1 hour') >= 100 THEN
    RAISE EXCEPTION 'Sign-ups are busy. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_newsletter_rate_limit() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS newsletter_rate_limit ON public.newsletter_subscribers;
CREATE TRIGGER newsletter_rate_limit BEFORE INSERT ON public.newsletter_subscribers
  FOR EACH ROW EXECUTE FUNCTION public.trg_newsletter_rate_limit();

NOTIFY pgrst, 'reload schema';
