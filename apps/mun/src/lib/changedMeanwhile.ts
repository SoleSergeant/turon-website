import { supabase } from '@/integrations/supabase/client';

type Table = 'applications' | 'volunteer_applications' | 'debate_registrations' | 'program_applications';
interface Seen { id: string; status?: string | null }

/**
 * Several admins review the same people at once. Before saving a decision, this asks whether the
 * status is still the one this admin was looking at. Returns the ones somebody else has changed,
 * with their status now; empty means go ahead.
 */
export async function changedMeanwhile(table: Table, seen: Seen[]): Promise<{ id: string; status: string }[]> {
  if (!seen.length) return [];
  const { data, error } = await supabase.from(table).select('id, status').in('id', seen.map(s => s.id));
  if (error) throw error;
  const now = new Map((data as Seen[]).map(r => [r.id, r.status || 'pending']));
  return seen
    .map(s => ({ id: s.id, status: now.get(s.id) ?? 'deleted', was: s.status || 'pending' }))
    .filter(r => r.status !== r.was)
    .map(({ id, status }) => ({ id, status }));
}

const WORDS: Record<string, string> = { approved: 'accepted', deleted: 'deleted (refresh the page)' };
/** The message an admin sees; nothing was saved. */
export const changedMessage = (changed: { status: string }[]) => ({
  title: 'Someone else has just changed this',
  description: changed.length === 1
    ? `It is now ${WORDS[changed[0].status] ?? changed[0].status}. Your decision was not saved. Decide again if you still want to change it.`
    : `${changed.length} people have a new status now. Nothing was saved. Check the list and try again.`,
});
