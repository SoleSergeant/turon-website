-- 087_admin_push.sql
-- Notifications for Turon Admin (admin.turon.one → App and notifications).
--
--   new application / message → push_note(topic): counts it in push_queue
--   pg_cron, every 30 s       → push_tick(): is something due? → POST push-send
--   push-send (Edge Function) → push_claim() → Web Push → push_drop_dead()
--
-- A notification says the project and how many, never who. The first one goes out at once,
-- later ones of the same kind are grouped: at most one every 10 minutes.
-- Who gets what is worked out when sending (push_claim), so someone who lost a level or
-- was switched off gets nothing more, whatever their phone is subscribed to.
--
-- Uses the Vault secrets of the Telegram sender (072): push-send's address is
-- telegram_send_url with the other function's name. push-send makes its own signing key on
-- its first call and keeps it in the Vault ("push_vapid"). Safe to re-run.

-- ── Topics: who may get each one. Same pairs as TOPICS in src/lib/adminApp.ts ──
CREATE OR REPLACE FUNCTION public.push_topics()
RETURNS TABLE(id text, project text, roles text[]) LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  VALUES
    ('mun_delegates',  'mun',      ARRAY['lead','academics']),
    ('mun_chairs',     'mun',      ARRAY['lead','academics']),
    ('mun_volunteers', 'mun',      ARRAY['lead','logistics']),
    ('mun_messages',   'mun',      ARRAY['lead','academics']),
    ('debate',         'debate',   ARRAY['lead','reviewer']),
    ('vibe',           'vibe',     ARRAY['lead','reviewer']),
    ('research',       'research', ARRAY['lead','reviewer']),
    ('team',           'all',      ARRAY['owner']),
    ('telegram',       'all',      ARRAY['owner']);
$$;

-- ── Devices ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Only the browsers' own push services: the server posts to this address.
  endpoint   text NOT NULL UNIQUE CHECK (length(endpoint) <= 1000 AND endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'),
  p256dh     text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),
  auth       text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{22}(==)?$'),
  topics     text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions (user_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT (endpoint, topics) ON public.push_subscriptions TO authenticated;
DROP POLICY IF EXISTS "Own devices" ON public.push_subscriptions;
CREATE POLICY "Own devices" ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_topics text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_any_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  -- The same phone used by someone else before: it belongs to whoever is signed in now.
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, topics)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth,
          ARRAY(SELECT t.id FROM public.push_topics() t WHERE t.id = ANY (p_topics)))
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        topics = EXCLUDED.topics, updated_at = now();
  -- Ten devices each is plenty; the oldest go.
  DELETE FROM public.push_subscriptions WHERE id IN (
    SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() ORDER BY updated_at DESC OFFSET 10);
END $$;

CREATE OR REPLACE FUNCTION public.delete_push_subscription(p_endpoint text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;

-- ── Queue: one row per topic ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.push_queue (
  topic        text PRIMARY KEY,
  waiting      integer NOT NULL DEFAULT 0,
  last_sent_at timestamptz
);
ALTER TABLE public.push_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_queue FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.push_queue IS 'Notifications waiting to go out. Only the push functions use it, so it has no policies on purpose.';

CREATE OR REPLACE FUNCTION public.push_note(p_topic text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Nobody listening: don't save up a pile for whoever subscribes first.
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE p_topic = ANY (topics)) THEN RETURN; END IF;
  INSERT INTO public.push_queue (topic, waiting) VALUES (p_topic, 1)
  ON CONFLICT (topic) DO UPDATE SET waiting = push_queue.waiting + 1;
END $$;

-- One trigger function for every table. Whatever goes wrong in here, the application is saved.
CREATE OR REPLACE FUNCTION public.trg_push_note()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    PERFORM public.push_note(CASE TG_TABLE_NAME
      WHEN 'applications'           THEN CASE WHEN to_jsonb(NEW) ->> 'application_type' = 'chair' THEN 'mun_chairs' ELSE 'mun_delegates' END
      WHEN 'volunteer_applications' THEN 'mun_volunteers'
      WHEN 'contact_messages'       THEN 'mun_messages'
      WHEN 'debate_registrations'   THEN 'debate'
      WHEN 'program_applications'   THEN to_jsonb(NEW) ->> 'project'
      WHEN 'telegram_sender'        THEN 'telegram'
    END);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'push_note failed: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['applications','volunteer_applications','contact_messages','debate_registrations','program_applications'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS push_note ON public.%I', t);
    EXECUTE format('CREATE TRIGGER push_note AFTER INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_push_note()', t);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS push_note ON public.telegram_sender;
CREATE TRIGGER push_note AFTER UPDATE OF enabled ON public.telegram_sender FOR EACH ROW
  WHEN (OLD.enabled AND NOT NEW.enabled AND NEW.stop_reason IS NOT NULL)
  EXECUTE FUNCTION public.trg_push_note();

-- ── Sending (service role only) ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.push_is_due(q public.push_queue)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT q.waiting > 0 AND (q.topic = 'telegram' OR q.last_sent_at IS NULL OR q.last_sent_at <= now() - interval '10 minutes');
$$;

-- What is due, and the devices that may have it. Taking it empties the queue, so two calls
-- at once can't send twice.
CREATE OR REPLACE FUNCTION public.push_claim()
RETURNS TABLE(topic text, n integer, endpoint text, p256dh text, auth text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    SELECT q.topic, q.waiting FROM public.push_queue q WHERE public.push_is_due(q) FOR UPDATE SKIP LOCKED
  ), taken AS (
    UPDATE public.push_queue q SET waiting = 0, last_sent_at = now() FROM due WHERE q.topic = due.topic
  )
  SELECT d.topic, d.waiting, s.endpoint, s.p256dh, s.auth
  FROM due d
  JOIN public.push_topics() t ON t.id = d.topic
  JOIN public.push_subscriptions s ON d.topic = ANY (s.topics)
  JOIN auth.users u ON u.id = s.user_id
  WHERE EXISTS (
    SELECT 1 FROM public.admin_memberships m
    JOIN public.admin_users a ON a.email = m.email AND a.is_active
    WHERE m.email = lower(u.email)
      AND ((m.project = 'all' AND m.role = 'owner') OR (m.project = t.project AND m.role = ANY (t.roles)))
  );
$$;

CREATE OR REPLACE FUNCTION public.push_drop_dead(p_endpoints text[])
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.push_subscriptions WHERE endpoint = ANY (p_endpoints);
$$;

-- The signing key: { "publicKey": "…", "privateKey": { JWK } }.
CREATE OR REPLACE FUNCTION public.push_vapid_get()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT decrypted_secret::jsonb FROM vault.decrypted_secrets WHERE name = 'push_vapid';
$$;

-- Kept once: a second key would cut off every phone subscribed with the first. Returns the kept one.
CREATE OR REPLACE FUNCTION public.push_vapid_init(p_key jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('push_vapid'));
  IF public.push_vapid_get() IS NULL THEN
    PERFORM vault.create_secret(p_key::text, 'push_vapid', 'Signing key for Turon Admin notifications (push-send)');
  END IF;
  RETURN public.push_vapid_get();
END $$;

-- The public half, which the browser needs to subscribe.
CREATE OR REPLACE FUNCTION public.push_public_key()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.push_vapid_get() ->> 'publicKey' WHERE public.is_any_admin();
$$;

CREATE OR REPLACE FUNCTION public.push_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.push_queue q WHERE public.push_is_due(q)) THEN RETURN; END IF;
  SELECT regexp_replace(decrypted_secret, '/telegram-send/?$', '/push-send') INTO v_url
    FROM vault.decrypted_secrets WHERE name = 'telegram_send_url';
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'telegram_send_key';
  IF v_url IS NULL OR v_url !~ '/push-send$' OR v_key IS NULL THEN RETURN; END IF;
  PERFORM net.http_post(
    url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
    timeout_milliseconds := 30000);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['push_topics()', 'push_note(text)', 'trg_push_note()', 'push_is_due(public.push_queue)', 'push_claim()',
    'push_drop_dead(text[])', 'push_vapid_get()', 'push_vapid_init(jsonb)', 'push_tick()', 'push_public_key()',
    'save_push_subscription(text, text, text, text[])', 'delete_push_subscription(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['push_public_key()', 'save_push_subscription(text, text, text, text[])', 'delete_push_subscription(text)'] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['push_claim()', 'push_drop_dead(text[])', 'push_vapid_get()', 'push_vapid_init(jsonb)'] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('push-send', '30 seconds', 'SELECT public.push_tick()');
  END IF;
END $$;
