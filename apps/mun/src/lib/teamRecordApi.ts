import { supabase } from '@/integrations/supabase/client';
import type { TeamRecord } from './teamRecord';

// The generated Supabase types don't include migration 082 yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const asRecords = (data: unknown): TeamRecord[] =>
  (Array.isArray(data) ? data : data ? [data] : []).map((r: TeamRecord) => ({ ...r, history: Array.isArray(r.history) ? r.history : [] }));

export async function fetchMyRecord(): Promise<TeamRecord[]> {
  const { data, error } = await db.rpc('my_service_record');
  if (error) throw new Error(error.message || 'Could not load your record');
  return asRecords(data);
}

export async function verifyLetter(code: string): Promise<TeamRecord | null> {
  const { data, error } = await db.rpc('verify_team_letter', { p_code: code });
  if (error) throw new Error(error.message || 'Could not check the letter');
  return asRecords(data)[0] ?? null;
}
