-- 092: volunteers can apply again next season, and the forms' help texts speak to the applicant.

-- One volunteer application per account AND season. The old index allowed one per account for ever,
-- so somebody who volunteered in Season 7 got a "duplicate key" error in Season 8.
CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteer_apps_user_season
  ON public.volunteer_applications (user_id, coalesce(season, 0)) WHERE user_id IS NOT NULL;
DROP INDEX IF EXISTS public.idx_volunteer_apps_user_unique;

-- Help texts that were notes for staff. Only texts nobody has edited are changed.
WITH texts(old, new) AS (VALUES
  ('Format: MM/DD/YYYY', ''),
  ('Format hint (e.g., @username)', 'Starts with @, for example @username'),
  ('Format: @username', 'Starts with @, for example @username'),
  ('Format: Country, City', 'For example: Uzbekistan, Fergana'),
  ('Accept both school/university or job place', 'Your school, university or workplace'),
  ('Used to gauge experience and balance delegation', 'Beginners are welcome.'),
  ('Names of conferences, awards, roles', 'Conference names, your role and any awards. Leave it empty if this is your first MUN.'),
  ('Taken from your account — cannot be changed', 'This is the email you signed in with.'),
  ('Pick an issue or theme you would dive into for hours.', 'Tell us what it is and why it interests you.')
), labels(old, new) AS (VALUES
  ('Institution of Study or Workplace', 'School, university or workplace')
), placeholders(old, new) AS (VALUES
  ('Names of conferences, awards, roles — helps evaluate track record and dedication', 'For example: TuronMUN Season 7, delegate, Best Speaker'),
  ('Pick an issue or theme you would dive into for hours. Tell us why it grips you.', 'For example: clean water in Central Asia')
)
UPDATE public.form_settings f
SET form_questions = (
  SELECT jsonb_agg(
    q.v
      || CASE WHEN t.old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('helpText', t.new) END
      || CASE WHEN l.old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('label', l.new) END
      || CASE WHEN p.old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('placeholder', p.new) END
    ORDER BY q.n)
  FROM jsonb_array_elements(f.form_questions) WITH ORDINALITY q(v, n)
  LEFT JOIN texts t ON t.old = q.v ->> 'helpText'
  LEFT JOIN labels l ON l.old = q.v ->> 'label'
  LEFT JOIN placeholders p ON p.old = q.v ->> 'placeholder')
WHERE jsonb_typeof(f.form_questions) = 'array' AND jsonb_array_length(f.form_questions) > 0;
