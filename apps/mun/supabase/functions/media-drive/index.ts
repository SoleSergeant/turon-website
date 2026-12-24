// media-drive: puts the media team's work into Turon's Google Drive (team.turon.one/tasks).
// The logic is in core.ts. Setup and deploy: apps/mun/docs/MEDIA_DRIVE_SETUP.md
//   secrets: GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { serve } from './core.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const auth = { persistSession: false, autoRefreshToken: false };

Deno.serve(req => serve(req, {
  http: fetch,
  clientId: Deno.env.get('GOOGLE_DRIVE_CLIENT_ID'),
  clientSecret: Deno.env.get('GOOGLE_DRIVE_CLIENT_SECRET'),
  db: createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth }),
  callerFor: jwt => createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth, global: { headers: { Authorization: `Bearer ${jwt}` } } }),
}));
