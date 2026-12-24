/** Notifications on this device (Web Push), shared by Turon Admin (push.ts) and media tasks (mediaPush.ts). */
import { supabase } from '@/integrations/supabase/client';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

interface Config {
  /** The app's name in messages. */
  name: string;
  worker: string;
  scope: string;
  /** This address may use the worker. */
  here: () => boolean;
  /** RPC giving the server's public key. */
  keyRpc: string;
  /** RPC taking p_endpoint to forget a device. */
  deleteRpc: string;
}

const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

const sameKey = (a: ArrayBuffer | null, b: Uint8Array) => {
  if (!a || a.byteLength !== b.length) return false;
  const x = new Uint8Array(a);
  return b.every((v, i) => v === x[i]);
};

export function webPush(c: Config) {
  const supported = () => c.here() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  const registration = async () => {
    await navigator.serviceWorker.register(c.worker, { scope: c.scope, updateViaCache: 'none' });
    return navigator.serviceWorker.ready;
  };

  async function current(): Promise<PushSubscription | null> {
    if (!supported()) return null;
    const reg = await navigator.serviceWorker.getRegistration(c.scope);
    return (await reg?.pushManager.getSubscription()) ?? null;
  }

  /** Ask (first time) and subscribe this device. Call it from a tap: iPhones insist. */
  async function subscribe(): Promise<{ p_endpoint: string; p_p256dh?: string; p_auth?: string }> {
    if ((await Notification.requestPermission()) !== 'granted') {
      throw new Error(`Notifications are blocked for ${c.name}. Allow them in your phone or browser settings, then try again.`);
    }
    const { data: key, error } = await db.rpc(c.keyRpc);
    if (error) throw error;
    if (!key) throw new Error("Notifications aren't set up on the server yet.");
    const reg = await registration();
    const serverKey = fromBase64Url(key);
    let sub = await reg.pushManager.getSubscription();
    // Made with an older server key: that one can't receive anything any more.
    if (sub && !sameKey(sub.options.applicationServerKey, serverKey)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
    const { keys } = sub.toJSON();
    return { p_endpoint: sub.endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth };
  }

  /** Stop notifications on this device. Never throws: logging out must always work. */
  async function disable(): Promise<void> {
    try {
      const sub = await current();
      if (!sub) return;
      await db.rpc(c.deleteRpc, { p_endpoint: sub.endpoint });
      await sub.unsubscribe();
    } catch { /* the server drops a dead subscription by itself */ }
  }

  return { supported, current, subscribe, disable };
}
