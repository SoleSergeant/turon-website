-- 072_debate_new_edition.sql
-- Turon Debate → "Start a new edition" (Admin → Turon Debate → Home). Owners only,
-- like "Start a new application round" in the Admin levels sheet.
--
-- The debate tables hold one event at a time, so the next edition starts by
-- clearing them. What stays is the participation history saved with
-- Debate day → Results → "Save to history": debaters who took part (team,
-- awards) and judges. Registrants who did not take part are not kept
-- (decided 2026-11-30): pending / waitlisted / rejected registrations are
-- deleted, and accepted debaters who never showed up (not checked in, not
-- scored) are removed from that event's history too.
--
-- Clears: registrations, teams, score sheets, pairings and one-on-one votes,
-- debaters' Telegram queue rows, judges' check-ins, and "Show results publicly".
-- Refuses if there are accepted debaters but no saved history for them.
-- Safe to re-run.

-- Skip the per-row "Deleted debate registration of …" log entries during the
-- reset (one summary entry is written instead, without names).
CREATE OR REPLACE FUNCTION public.trg_log_debate_registrations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('turon.debate_reset', true) = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_activity('registered', 'debate', NEW.id::text, format('Debate registration: %s', NEW.full_name));
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.log_activity('deleted', 'debate', OLD.id::text, format('Deleted debate registration of %s', OLD.full_name));
    RETURN OLD;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.log_activity('status_changed', 'debate', NEW.id::text,
      format('Debate %s: %s → %s', NEW.full_name, OLD.status, NEW.status));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.trg_log_debate_registrations() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.start_new_debate_edition()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    RAISE EXCEPTION 'Save the results to history first (Debate day → Results → Save to history).'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_event IS NOT NULL THEN
    DELETE FROM public.participations
     WHERE event = v_event AND role = 'debater' AND attended IS NOT TRUE;
    GET DIAGNOSTICS v_noshows = ROW_COUNT;
  END IF;

  PERFORM set_config('turon.debate_reset', 'on', true);

  DELETE FROM public.telegram_outbox WHERE recipient_type = 'debater' AND status <> 'sending';
  DELETE FROM public.debate_pair_votes;
  DELETE FROM public.debate_pairings;
  DELETE FROM public.debate_scores;
  SELECT count(*) INTO v_teams FROM public.debate_teams;
  DELETE FROM public.debate_teams;
  SELECT count(*) INTO v_regs FROM public.debate_registrations;
  DELETE FROM public.debate_registrations;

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
$$;
REVOKE ALL ON FUNCTION public.start_new_debate_edition() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_new_debate_edition() TO authenticated;

NOTIFY pgrst, 'reload schema';
