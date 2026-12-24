/** Notifications for media tasks on this device (public/tasks-sw.js). */
import { supabase } from '@/integrations/supabase/client';
import { TASKS_WORKER } from '@/lib/adminWorker';
import { webPush } from '@/lib/webPush';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const push = webPush({
  name: 'Turon Tasks', worker: TASKS_WORKER, scope: '/tasks', here: () => window.location.hostname.startsWith('team.'),
  keyRpc: 'media_public_key', deleteRpc: 'media_delete_device',
});

export const mediaPushSupported = push.supported;
export const disableMediaPush = push.disable;

export async function mediaPushOn(): Promise<boolean> {
  const sub = await push.current();
  if (!sub || Notification.permission !== 'granted') return false;
  const { data, error } = await db.from('media_devices').select('id').eq('endpoint', sub.endpoint).maybeSingle();
  if (error) throw error;
  return !!data;
}
export async function enableMediaPush(): Promise<void> {
  const { error } = await db.rpc('media_save_device', await push.subscribe());
  if (error) throw error;
}
