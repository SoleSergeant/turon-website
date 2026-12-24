/** Notifications on this device: Web Push to Turon Admin's worker (public/admin-sw.js). */
import { supabase } from '@/integrations/supabase/client';
import { isAdminHost } from '@/lib/adminPath';
import { ADMIN_WORKER } from '@/lib/adminWorker';
import { webPush } from '@/lib/webPush';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const push = webPush({ name: 'Turon Admin', worker: ADMIN_WORKER, scope: '/', here: isAdminHost, keyRpc: 'push_public_key', deleteRpc: 'delete_push_subscription' });

export const pushSupported = push.supported;
export const disablePush = push.disable;

/** Topics on for this device; null = notifications are off here. */
export async function loadPush(): Promise<string[] | null> {
  const sub = await push.current();
  if (!sub || Notification.permission !== 'granted') return null;
  const { data, error } = await db.from('push_subscriptions').select('topics').eq('endpoint', sub.endpoint).maybeSingle();
  if (error) throw error;
  return data ? (data.topics as string[]) : null;
}

/** Ask (first time), subscribe this device and save its topics. Call it from a tap: iPhones insist. */
export async function savePush(topics: string[]): Promise<void> {
  const { error } = await db.rpc('save_push_subscription', { ...(await push.subscribe()), p_topics: topics });
  if (error) throw error;
}
