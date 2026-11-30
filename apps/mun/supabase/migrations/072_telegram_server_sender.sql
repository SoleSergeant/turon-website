-- 072_telegram_server_sender.sql
-- Telegram messages are now sent from a Supabase Edge Function
-- (supabase/functions/telegram-send) logged in as the TuronMUN account,
-- instead of the TuronMUN Sender desktop app on the SG's PC (retired).
--
--   pg_cron, every 15 s → telegram_tick(): is a message due? → POST telegram-send
--   telegram-send       → telegram_next() → send → telegram_finish()
--
-- The database decides when a message is due (switch on, queue not empty,
-- 30–60 s since the last one, not in quiet hours, not in a Telegram wait),
-- so overlapping or outside calls to the function can't send faster or twice.
-- The queue tables from 061 stay as they are.
--
-- Needs two Vault secrets (set once, outside this file):
--   telegram_send_url  https://<ref>.supabase.co/functions/v1/telegram-send
--   telegram_send_key  the project's anon (publishable) key
-- Without them telegram_tick() does nothing.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ── Sender settings + status (the one telegram_sender row) ─────────────
ALTER TABLE public.telegram_sender
  ADD COLUMN IF NOT EXISTS enabled       boolean  NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quiet_enabled boolean  NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS quiet_from    smallint NOT NULL DEFAULT 22 CHECK (quiet_from BETWEEN 0 AND 23),
  ADD COLUMN IF NOT EXISTS quiet_to      smallint NOT NULL DEFAULT 8  CHECK (quiet_to BETWEEN 0 AND 23),
  ADD COLUMN IF NOT EXISTS next_send_at  timestamptz,
  ADD COLUMN IF NOT EXISTS wait_until    timestamptz,
  ADD COLUMN IF NOT EXISTS stop_reason   text,
  ADD COLUMN IF NOT EXISTS last_sent_at  timestamptz;

INSERT INTO public.telegram_sender (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

COMMENT ON COLUMN public.telegram_sender.enabled IS 'Owner switch. The function turns it off itself on a spam limit or a broken login (stop_reason says why).';
COMMENT ON COLUMN public.telegram_sender.quiet_from IS 'Quiet hours start, hour in Asia/Tashkent (no messages from quiet_from to quiet_to).';

-- ── Username → Telegram user, so each username is resolved only once ───
-- Server only: RLS on, no policies (the service role bypasses RLS).
CREATE TABLE IF NOT EXISTS public.telegram_peers (
  username     text PRIMARY KEY,            -- lower case, no @
  user_id      text NOT NULL,
  access_hash  text NOT NULL,
  resolved_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.telegram_peers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_peers FROM PUBLIC, anon, authenticated;

-- ── The desktop app's functions go: an old copy can't send any more ────
DROP FUNCTION IF EXISTS public.telegram_claim_next();
DROP FUNCTION IF EXISTS public.telegram_complete(uuid, boolean, text, boolean);
DROP FUNCTION IF EXISTS public.telegram_heartbeat(text, text, text);

-- ── Helpers ─────────────────────────────────────────────────────────────

-- True while it's quiet hours in Tashkent.
CREATE OR REPLACE FUNCTION public.telegram_quiet_now(s public.telegram_sender)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT s.quiet_enabled AND s.quiet_from <> s.quiet_to AND (
    CASE WHEN s.quiet_from > s.quiet_to
      THEN extract(hour FROM now() AT TIME ZONE 'Asia/Tashkent') >= s.quiet_from
        OR extract(hour FROM now() AT TIME ZONE 'Asia/Tashkent') <  s.quiet_to
      ELSE extract(hour FROM now() AT TIME ZONE 'Asia/Tashkent') >= s.quiet_from
       AND extract(hour FROM now() AT TIME ZONE 'Asia/Tashkent') <  s.quiet_to
    END);
$$;

-- Is a message due right now?
CREATE OR REPLACE FUNCTION public.telegram_due()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.telegram_sender s
     WHERE s.id = 1 AND s.enabled
       AND (s.next_send_at IS NULL OR s.next_send_at <= now())
       AND (s.wait_until   IS NULL OR s.wait_until   <= now())
       AND NOT public.telegram_quiet_now(s))
  AND EXISTS (
    SELECT 1 FROM public.telegram_outbox x
      JOIN public.telegram_batches b ON b.id = x.batch_id
     WHERE x.status = 'queued' AND b.status = 'active');
$$;

-- Called by pg_cron every 15 s. Calls the function only when a message is due.
CREATE OR REPLACE FUNCTION public.telegram_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  -- A message left "sending" for 10 minutes: the function died mid-send.
  -- Never resent, because it may already have arrived.
  UPDATE public.telegram_outbox
     SET status = 'failed', finished_at = now(),
         error = 'Interrupted while sending. Check in Telegram whether it arrived.'
   WHERE status = 'sending' AND claimed_at < now() - interval '10 minutes';

  IF NOT public.telegram_due() THEN RETURN; END IF;

  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'telegram_send_url';
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'telegram_send_key';
  IF v_url IS NULL OR v_key IS NULL THEN RETURN; END IF;

  PERFORM net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    timeout_milliseconds := 60000);
END;
$$;

-- The function takes the next message. Sets the next gap (30–60 s) in the
-- same statement, so only one caller wins.
CREATE OR REPLACE FUNCTION public.telegram_next()
RETURNS SETOF public.telegram_outbox LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.telegram_sender s
     SET next_send_at = now() + make_interval(secs => 30 + floor(random() * 31)::int),
         last_seen = now()
   WHERE s.id = 1 AND s.enabled
     AND (s.next_send_at IS NULL OR s.next_send_at <= now())
     AND (s.wait_until   IS NULL OR s.wait_until   <= now())
     AND NOT public.telegram_quiet_now(s);
  IF NOT FOUND THEN RETURN; END IF;

  RETURN QUERY
  UPDATE public.telegram_outbox o
     SET status = 'sending', claimed_at = now(), attempts = o.attempts + 1
   WHERE o.id = (
     SELECT x.id FROM public.telegram_outbox x
       JOIN public.telegram_batches b ON b.id = x.batch_id
      WHERE x.status = 'queued' AND b.status = 'active'
      ORDER BY b.created_at, x.position
      LIMIT 1
      FOR UPDATE OF x SKIP LOCKED)
  RETURNING o.*;
END;
$$;

-- Result of one message:
--   sent    ticks Contacted on the delegate / debater
--   failed  this person can't get it (reason in p_error); the next one goes ahead
--   retry   back in the queue (gives up after 5 tries); p_wait_s pauses all sending
--   stop    back in the queue and the sender switches off (spam limit, broken login)
CREATE OR REPLACE FUNCTION public.telegram_finish(p_id uuid, p_result text, p_error text DEFAULT NULL, p_wait_s integer DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.telegram_outbox;
BEGIN
  IF p_result NOT IN ('sent', 'failed', 'retry', 'stop') THEN
    RAISE EXCEPTION 'Unknown result %', p_result;
  END IF;

  SELECT * INTO r FROM public.telegram_outbox WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF p_result = 'retry' AND r.attempts >= 5 THEN
    p_result := 'failed';
    p_error := 'Gave up after 5 tries: ' || coalesce(p_error, 'unknown error');
  END IF;

  UPDATE public.telegram_outbox
     SET status = CASE p_result WHEN 'sent' THEN 'sent' WHEN 'failed' THEN 'failed'
                    -- cancelled while it was being sent: stay cancelled
                    ELSE CASE WHEN r.status = 'cancelled' THEN 'cancelled' ELSE 'queued' END END,
         error = CASE WHEN p_result = 'sent' THEN NULL ELSE p_error END,
         finished_at = CASE WHEN p_result IN ('sent', 'failed') THEN now() ELSE NULL END,
         claimed_at = CASE WHEN p_result IN ('retry', 'stop') THEN NULL ELSE claimed_at END
   WHERE id = p_id;

  IF p_result = 'sent' THEN
    UPDATE public.telegram_sender SET last_sent_at = now() WHERE id = 1;
    IF r.recipient_id IS NOT NULL THEN
      IF r.recipient_type = 'delegate' THEN
        UPDATE public.applications SET contacted = true, contacted_at = now() WHERE id = r.recipient_id;
      ELSIF r.recipient_type = 'debater' THEN
        UPDATE public.debate_registrations SET contacted_at = now() WHERE id = r.recipient_id;
      END IF;
    END IF;
  END IF;

  IF p_wait_s IS NOT NULL AND p_wait_s > 0 THEN
    UPDATE public.telegram_sender
       SET wait_until = greatest(coalesce(wait_until, now()), now() + make_interval(secs => p_wait_s))
     WHERE id = 1;
  END IF;

  IF p_result = 'stop' THEN
    UPDATE public.telegram_sender SET enabled = false, stop_reason = p_error WHERE id = 1;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.telegram_outbox WHERE batch_id = r.batch_id AND status IN ('queued', 'sending')) THEN
    UPDATE public.telegram_batches SET status = 'done' WHERE id = r.batch_id AND status = 'active';
  END IF;
END;
$$;

-- What the function is doing, for the admin page. p_stop switches the
-- sender off with p_message as the reason (e.g. secrets missing).
CREATE OR REPLACE FUNCTION public.telegram_report(p_state text, p_message text DEFAULT NULL, p_account text DEFAULT NULL, p_stop boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.telegram_sender
     SET last_seen = now(), state = p_state, message = p_message,
         account = coalesce(p_account, account),
         enabled = CASE WHEN p_stop THEN false ELSE enabled END,
         stop_reason = CASE WHEN p_stop THEN p_message ELSE stop_reason END
   WHERE id = 1;
END;
$$;

-- Server only.
REVOKE ALL ON FUNCTION public.telegram_quiet_now(public.telegram_sender) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.telegram_due() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.telegram_tick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.telegram_next() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.telegram_finish(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.telegram_report(text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_next() TO service_role;
GRANT EXECUTE ON FUNCTION public.telegram_finish(uuid, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.telegram_report(text, text, text, boolean) TO service_role;

-- ── Schedule ────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'telegram-send') THEN
    PERFORM cron.unschedule('telegram-send');
  END IF;
  PERFORM cron.schedule('telegram-send', '15 seconds', 'SELECT public.telegram_tick()');
END $$;

NOTIFY pgrst, 'reload schema';
