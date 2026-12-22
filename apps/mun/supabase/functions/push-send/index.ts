// push-send: sends the notifications that are due to Turon Admin's phones and browsers.
//
// Called by pg_cron through public.push_tick() (migration 087). The database decides what
// is due and who may have it (push_claim), so an extra call from anywhere finds nothing to do.
// The signing key is made on the first call and stays in the Vault; nobody needs to see it.
//
// Deploy:  supabase functions deploy push-send
// Then call it once (any POST) so the key exists before the first person subscribes.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { message } from './messages.ts';
import { newVapidKey, sendPush, type Device, type VapidKey } from './webpush.ts';

const CONTACT = 'mailto:contact@turon.one';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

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

    const due = (await call('push_claim') ?? []) as (Device & { topic: string; n: number })[];
    const dead: string[] = [];
    let sent = 0;
    await Promise.all(due.map(async d => {
      const body = message(d.topic, d.n);
      if (!body) return;
      try {
        const status = await sendPush(d, body, key!, CONTACT, d.topic);
        if (status === 404 || status === 410) dead.push(d.endpoint);
        else if (status < 300) sent++;
        else console.error(`push service ${new URL(d.endpoint).host} answered ${status}`);
      } catch (e) {
        console.error(`push service ${new URL(d.endpoint).host}: ${(e as Error).message}`);
      }
    }));
    if (dead.length) await call('push_drop_dead', { p_endpoints: dead });
    return json({ ok: true, sent, failed: due.length - sent });
  } catch (e) {
    console.error(e);
    return json({ error: 'Could not send notifications' }, 500);
  }
});
