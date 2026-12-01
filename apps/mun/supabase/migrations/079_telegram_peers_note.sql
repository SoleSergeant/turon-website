-- 079: document why public.telegram_peers has RLS on and no policies.
-- Only the telegram-send Edge Function (service role) reads and writes it; anon and
-- authenticated have no grants on it. The Supabase linter's "RLS enabled, no policy"
-- note for this table is expected.
comment on table public.telegram_peers is
  'Telegram peer cache for the server sender. Service role only: RLS on with no policies and no grants to anon/authenticated, on purpose.';
