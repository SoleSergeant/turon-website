-- "Start a new edition" (Turon Debate) never worked from the admin panel: Supabase refuses a DELETE
-- without WHERE that arrives through the API ("DELETE requires a WHERE clause"), also inside a
-- function. Same function as 076, with "WHERE true" (as start_new_season has), and the page's
-- current name in the message.
CREATE OR REPLACE FUNCTION public.start_new_debate_edition()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_event     text;
  v_approved  integer;
  v_regs      integer;
  v_teams     integer;
  v_noshows   integer := 0;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only Owners can start a new Turon Debate edition' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_approved FROM public.debate_registrations WHERE status = 'approved';

  -- The event the accepted debaters were last saved under.
  SELECT p.event INTO v_event
    FROM public.participations p
    JOIN public.debate_registrations r ON lower(r.email) = p.email AND r.status = 'approved'
   WHERE p.role = 'debater'
   ORDER BY p.created_at DESC
   LIMIT 1;

  IF v_approved > 0 AND v_event IS NULL THEN
    RAISE EXCEPTION 'Save the results to history first (Event day → Results → Save to history).'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_event IS NOT NULL THEN
    DELETE FROM public.participations
     WHERE event = v_event AND role = 'debater' AND attended IS NOT TRUE;
    GET DIAGNOSTICS v_noshows = ROW_COUNT;
  END IF;

  PERFORM set_config('turon.debate_reset', 'on', true);

  DELETE FROM public.telegram_outbox WHERE recipient_type = 'debater' AND status <> 'sending';
  DELETE FROM public.debate_pair_votes WHERE true;
  DELETE FROM public.debate_pairings WHERE true;
  DELETE FROM public.debate_scores WHERE true;
  SELECT count(*) INTO v_teams FROM public.debate_teams;
  DELETE FROM public.debate_teams WHERE true;
  SELECT count(*) INTO v_regs FROM public.debate_registrations;
  DELETE FROM public.debate_registrations WHERE true;

  PERFORM set_config('turon.debate_reset', 'off', true);

  -- Judges' check-ins (chairs' check-ins belong to MUN and stay).
  UPDATE public.admin_users u
     SET checked_in_at = NULL, checked_in_by = NULL
   WHERE u.checked_in_at IS NOT NULL
     AND (u.role = 'judge' OR EXISTS (
           SELECT 1 FROM public.admin_memberships m
            WHERE m.email = u.email AND m.project = 'debate' AND m.role = 'judge'));

  UPDATE public.site_content
     SET value = value || '{"show_results": false}'::jsonb
   WHERE key = 'debate' AND (value ->> 'show_results')::boolean IS TRUE;

  PERFORM public.log_activity('debate_new_edition', 'debate', coalesce(v_event, ''),
    format('Started a new Turon Debate edition: cleared %s registrations and %s teams%s',
           v_regs, v_teams,
           CASE WHEN v_event IS NOT NULL THEN format('; history kept under "%s" (%s no-shows removed)', v_event, v_noshows) ELSE '' END));

  RETURN jsonb_build_object('event', v_event, 'registrations', v_regs, 'teams', v_teams, 'noshows_removed', v_noshows);
END;
$function$

;
