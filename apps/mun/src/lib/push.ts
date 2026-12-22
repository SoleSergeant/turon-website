/** Notifications on this device: Web Push to Turon Admin's worker (public/admin-sw.js). */
import { supabase } from '@/integrations/supabase/client';
import { isAdminHost } from '@/lib/adminPath';
import { ADMIN_WORKER } from '@/lib/adminWorker';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export const pushSupported = () =>
  isAdminHost() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const registration = async () => {
  await navigator.serviceWorker.register(ADMIN_WORKER, { scope: '/', updateViaCache: 'none' });
  return navigator.serviceWorker.ready;
};

const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

const sameKey = (a: ArrayBuffer | null, b: Uint8Array) => {
  if (!a || a.byteLength !== b.length) return false;
  const x = new Uint8Array(a);
  return b.every((v, i) => v === x[i]);
};

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Topics on for this device; null = notifications are off here. */
export async function loadPush(): Promise<string[] | null> {
  const sub = await currentSubscription();
  if (!sub || Notification.permission !== 'granted') return null;
  const { data, error } = await db.from('push_subscriptions').select('topics').eq('endpoint', sub.endpoint).maybeSingle();
  if (error) throw error;
  return data ? (data.topics as string[]) : null;
}

/** Ask (first time), subscribe this device and save its topics. Call it from a tap: iPhones insist. */
export async function savePush(topics: string[]): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked for Turon Admin. Allow them in your phone or browser settings, then try again.');
  }
  const { data: key, error: keyError } = await db.rpc('push_public_key');
  if (keyError) throw keyError;
  if (!key) throw new Error("Notifications aren't set up on the server yet.");
  const reg = await registration();
  const serverKey = fromBase64Url(key);
  let sub = await reg.pushManager.getSubscription();
  // Made with an older server key: that one can't receive anything any more.
  if (sub && !sameKey(sub.options.applicationServerKey, serverKey)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
  const { keys } = sub.toJSON();
  const { error } = await db.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_topics: topics,
  });
  if (error) throw error;
}

/** Stop notifications on this device. Never throws: logging out must always work. */
export async function disablePush(): Promise<void> {
  try {
    const sub = await currentSubscription();
    if (!sub) return;
    await db.rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  } catch { /* the server drops a dead subscription by itself */ }
}
