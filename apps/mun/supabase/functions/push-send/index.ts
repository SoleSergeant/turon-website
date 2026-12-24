// push-send: sends the notifications that are due: Turon Admin's (phones and browsers) and the media team's.
//
// Called by pg_cron through public.push_tick() (migration 087). The database decides what
// is due and who may have it (push_claim, media_push_claim), so an extra call from anywhere finds nothing to do.
// The signing key is made on the first call and stays in the Vault; nobody needs to see it.
//
// Deploy:  supabase functions deploy push-send
// Then call it once (any POST) so the key exists before the first person subscribes.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { accessToken, sendFcm, type ServiceAccount } from './fcm.ts';
import { message } from './messages.ts';
import { newVapidKey, sendPush, type Device, type VapidKey } from './webpush.ts';

const CONTACT = 'mailto:contact@turon.one';

const hostOf = (endpoint: string) => (endpoint.startsWith('fcm:') ? 'Firebase' : new URL(endpoint).host);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A bad secret must not stop the browsers' notifications. */
function firebaseAccount(): ServiceAccount | null {
  try { return JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? 'null'); } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const call = async (fn: string, args?: Record<string, unknown>) => {
      const { data, error } = await db.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data;
    };

    let key = await call('push_vapid_get') as VapidKey | null;
    if (!key) key = await call('push_vapid_init', { p_key: await newVapidKey() }) as VapidKey;

    const admins = (await call('push_claim') ?? []) as (Device & { topic: string; n: number })[];
    const due: (Device & { topic: string; body: string | null })[] = admins.map(d => ({ ...d, body: message(d.topic, d.n) }));
    // The media team's (091). A problem there must not stop the admins', which are claimed by now.
    try {
      const media = (await call('media_push_claim') ?? []) as (Device & { title: string; body: string; url: string; tag: string })[];
      due.push(...media.map(({ title, body, url, tag, ...device }) => ({ ...device, topic: tag, body: JSON.stringify({ title, body, url, tag }) })));
    } catch (e) { console.error((e as Error).message); }
    const dead: string[] = [];
    let sent = 0;
    // Phones with the Android app (088). One sign-in with Google for the whole batch.
    const firebase = firebaseAccount();
    const access = firebase && due.some(d => d.endpoint.startsWith('fcm:')) ? accessToken(firebase) : null;
    access?.catch(() => {}); // reported once per phone below
    await Promise.all(due.map(async d => {
      const { body } = d;
      if (!body) return;
      try {
        const phone = d.endpoint.startsWith('fcm:');
        if (phone && !firebase) throw new Error('FCM_SERVICE_ACCOUNT is missing or unreadable');
        const status = phone ? await sendFcm(firebase!, await access!, d.endpoint.slice(4), body)
          : await sendPush(d, body, key!, CONTACT, d.topic);
        // Firebase says 404 for a wrong project too: only its own "gone" (410) removes a phone.
        if (status === 410 || (status === 404 && !phone)) dead.push(d.endpoint);
        else if (status < 300) sent++;
        else console.error(`push service ${hostOf(d.endpoint)} answered ${status}`);
      } catch (e) {
        console.error(`push service ${hostOf(d.endpoint)}: ${(e as Error).message}`);
      }
    }));
    if (dead.length) await call('push_drop_dead', { p_endpoints: dead });
    return json({ ok: true, sent, failed: due.length - sent });
  } catch (e) {
    console.error(e);
    return json({ error: 'Could not send notifications' }, 500);
  }
});
