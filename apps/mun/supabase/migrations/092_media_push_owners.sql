-- 092_media_push_owners.sql
-- Turon Admin tells Owners when the media team submits work (topic 'media', 087). The Head and
-- Director of Media already hear about it from team.turon.one/tasks (091). Safe to re-run.
-- push-send must know the topic's text first: deploy it before this.

-- As in 087, plus 'media'.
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
    ('media',          'all',      ARRAY['owner']),
    ('telegram',       'all',      ARRAY['owner']);
$$;

-- As in 087, plus media_versions (a row there is work sent for review).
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
      WHEN 'media_versions'         THEN 'media'
    END);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'push_note failed: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS push_note ON public.media_versions;
CREATE TRIGGER push_note AFTER INSERT ON public.media_versions FOR EACH ROW EXECUTE FUNCTION public.trg_push_note();

-- Owners who left every topic on get the new one too, once: only devices saved before today's topic existed.
UPDATE public.push_subscriptions s SET topics = s.topics || 'media'::text
WHERE s.topics @> ARRAY(SELECT t.id FROM public.push_topics() t WHERE t.id <> 'media') AND NOT 'media' = ANY (s.topics)
  AND EXISTS (SELECT 1 FROM auth.users u JOIN public.admin_memberships m ON m.email = lower(u.email) AND m.project = 'all' AND m.role = 'owner' WHERE u.id = s.user_id);
