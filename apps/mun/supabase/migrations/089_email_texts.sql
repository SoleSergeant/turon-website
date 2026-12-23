-- 089_email_texts.sql
-- The wording of the emails the admin panel sends (Admin → Website text → Emails).
--
-- One row per email an Owner has changed; anything missing uses the built-in text
-- (src/lib/emailTexts.ts). Not in site_content on purpose: visitors can read that table,
-- and an email may hold payment details.

CREATE TABLE IF NOT EXISTS public.email_texts (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z_]{1,40}$'),
  subject     text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 200 AND subject !~ '[\r\n]'),
  body        text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 5000),
  button      text NOT NULL DEFAULT '' CHECK (length(button) <= 60),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text
);

ALTER TABLE public.email_texts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_texts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_texts TO authenticated;

-- Every level that sends an email needs its wording; only Owners change it.
DROP POLICY IF EXISTS "Admins read email texts" ON public.email_texts;
CREATE POLICY "Admins read email texts" ON public.email_texts
  FOR SELECT TO authenticated USING ((SELECT public.is_any_admin()));
DROP POLICY IF EXISTS "Owner adds email texts" ON public.email_texts;
CREATE POLICY "Owner adds email texts" ON public.email_texts
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_owner()));
DROP POLICY IF EXISTS "Owner edits email texts" ON public.email_texts;
CREATE POLICY "Owner edits email texts" ON public.email_texts
  FOR UPDATE TO authenticated USING ((SELECT public.is_owner())) WITH CHECK ((SELECT public.is_owner()));
DROP POLICY IF EXISTS "Owner resets email texts" ON public.email_texts;
CREATE POLICY "Owner resets email texts" ON public.email_texts
  FOR DELETE TO authenticated USING ((SELECT public.is_owner()));

CREATE OR REPLACE FUNCTION public.trg_email_texts_stamp()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.log_activity('content_updated', 'email_texts', OLD.id, format('Reset the email text: %s', OLD.id));
    RETURN OLD;
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := auth.jwt() ->> 'email';
  PERFORM public.log_activity('content_updated', 'email_texts', NEW.id, format('Edited the email text: %s', NEW.id));
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_email_texts_stamp() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS stamp_email_texts ON public.email_texts;
CREATE TRIGGER stamp_email_texts BEFORE INSERT OR UPDATE OR DELETE ON public.email_texts
  FOR EACH ROW EXECUTE FUNCTION public.trg_email_texts_stamp();

NOTIFY pgrst, 'reload schema';
