-- 073_telegram_web_login.sql
-- The Telegram login happens in Admin → Telegram (Edge Function
-- telegram-login, owner only) instead of a script on someone's computer.
-- api_id, api_hash, the session and the half-finished login live in ONE
-- Vault secret ("telegram_auth", JSON, encrypted at rest). Only the server
-- (service_role) can read or write it, through the two functions below.
--
-- JSON keys: api_id, api_hash, session (logged-in StringSession),
--            pending_session, phone, phone_code_hash (during login).

CREATE OR REPLACE FUNCTION public.telegram_auth_get()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT decrypted_secret::jsonb FROM vault.decrypted_secrets WHERE name = 'telegram_auth'), '{}'::jsonb);
$$;

-- Merges p_patch into the stored JSON; keys set to null are removed.
CREATE OR REPLACE FUNCTION public.telegram_auth_set(p_patch jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_new jsonb;
BEGIN
  v_new := jsonb_strip_nulls(public.telegram_auth_get() || p_patch);
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'telegram_auth';
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(v_new::text, 'telegram_auth', 'Telegram login for the telegram-send function (Admin → Telegram)');
  ELSE
    PERFORM vault.update_secret(v_id, v_new::text);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.telegram_auth_get() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.telegram_auth_set(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_auth_get() TO service_role;
GRANT EXECUTE ON FUNCTION public.telegram_auth_set(jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
