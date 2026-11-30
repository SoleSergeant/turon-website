-- admin_users.password_hash is a leftover from the old admin login. Sign-in uses
-- Supabase Auth; the app only ever writes the placeholders 'existing_user' /
-- 'managed_by_auth' and never reads the column. Every active admin can read
-- admin_users, so a real hash here would be visible to all admins: clear it.
-- Safe to re-run.
UPDATE public.admin_users
   SET password_hash = 'existing_user'
 WHERE password_hash IS DISTINCT FROM 'existing_user'
   AND password_hash IS DISTINCT FROM 'managed_by_auth';
