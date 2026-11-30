// telegram-login — logs the TuronMUN Telegram account in for telegram-send,
// from Admin → Telegram. Owner only (checked with the caller's is_owner()).
//
// Steps (POST { action, ... }):
//   status                              → { logged_in, account, step, phone, has_api }
//   start    { api_id, api_hash, phone } Telegram sends a code to the account's app
//   code     { code }                    → logged in, or { step: 'password' }
//   password { password }                2-step verification password
//   cancel                               forget a half-finished login
//   logout                               end the session in Telegram and forget it
// Everything is stored in the Vault secret "telegram_auth" (migration 073),
// never sent back to the browser.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { TelegramClient, Api } from 'npm:telegram@2.26.22';
import { StringSession } from 'npm:telegram@2.26.22/sessions/index.js';
import { computeCheck } from 'npm:telegram@2.26.22/Password.js';

// Same device name as telegram-send, so Telegram → Devices shows one entry.
const DEVICE = { deviceModel: 'Turon admin sender', systemVersion: 'Supabase', appVersion: '1.0' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-application-name',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const ERRORS: Record<string, string> = {
  API_ID_INVALID: 'api_id and api_hash don\'t match. Copy both again from my.telegram.org.',
  API_ID_PUBLISHED_FLOOD: 'This api_id is blocked by Telegram. Create a new app on my.telegram.org.',
  PHONE_NUMBER_INVALID: 'Telegram doesn\'t know this phone number. Write it with the country code, e.g. +998901234567.',
  PHONE_NUMBER_BANNED: 'Telegram has banned this phone number.',
  PHONE_NUMBER_FLOOD: 'Too many login attempts. Try again tomorrow.',
  PHONE_CODE_INVALID: 'That code is wrong. Check it and try again.',
  PHONE_CODE_EXPIRED: 'That code has expired. Start again to get a new one.',
  PHONE_CODE_EMPTY: 'Type the code from Telegram.',
  PASSWORD_HASH_INVALID: 'Wrong 2-step verification password.',
  SESSION_PASSWORD_NEEDED: 'This account needs its 2-step verification password.',
};
const explain = (e: any) => {
  const code: string = e?.errorMessage || '';
  if (code === 'FLOOD' || code.startsWith('FLOOD_WAIT')) return `Telegram asks to wait ${Math.ceil((Number(e?.seconds) || 60) / 60)} min before trying again.`;
  return ERRORS[code] || (code ? `Telegram error: ${code}` : `Could not reach Telegram: ${e?.message ?? e}`);
};

const mask = (phone?: string) => (phone ? phone.replace(/^(\+?\d{3})\d+(\d{2})$/, '$1•••••$2') : null);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: owner, error: ownerError } = await asCaller.rpc('is_owner');
  if (ownerError || owner !== true) return json({ error: 'Only an owner can manage the Telegram login' }, 403);

  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const getAuth = async () => ((await db.rpc('telegram_auth_get')).data ?? {}) as Record<string, any>;
  const setAuth = async (patch: Record<string, unknown>) => {
    const { error } = await db.rpc('telegram_auth_set', { p_patch: patch });
    if (error) throw new Error(`Could not save: ${error.message}`);
  };
  const setSender = (patch: Record<string, unknown>) => db.from('telegram_sender').update(patch).eq('id', 1);

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { /* empty body = status */ }
  const action = String(body.action || 'status');
  const auth = await getAuth();

  const status = async () => {
    const a = await getAuth();
    const { data: s } = await db.from('telegram_sender').select('account').eq('id', 1).maybeSingle();
    return {
      logged_in: !!a.session,
      account: a.session ? s?.account ?? null : null,
      step: a.pending_session ? (a.phone_code_hash ? 'code' : 'password') : null,
      phone: mask(a.pending_session ? a.phone : undefined),
      has_api: !!(a.api_id && a.api_hash),
    };
  };

  if (action === 'status') return json(await status());
  if (action === 'cancel') {
    await setAuth({ pending_session: null, phone_code_hash: null, phone: null });
    return json(await status());
  }

  const client = (session: string, apiId: number, apiHash: string) => {
    const c = new TelegramClient(new StringSession(session), apiId, apiHash, { connectionRetries: 2, timeout: 20, receiveUpdates: false, ...DEVICE } as any);
    c.setLogLevel('none' as any);
    return c;
  };

  // Logged in: save the session, show the account. The sender stays off until switched on.
  const finish = async (c: TelegramClient) => {
    const me: any = await c.getMe();
    const account = me?.username ? `@${me.username}` : [me?.firstName, me?.lastName].filter(Boolean).join(' ') || 'the account';
    await setAuth({ session: (c.session as StringSession).save(), pending_session: null, phone_code_hash: null, phone: null });
    await setSender({ account, stop_reason: null, state: 'ok', message: `Logged in as ${account}.`, last_seen: new Date().toISOString() });
    return json({ ...(await status()), done: true });
  };

  let c: TelegramClient | null = null;
  try {
    if (action === 'start') {
      const apiId = Number(body.api_id || auth.api_id);
      const apiHash = String(body.api_hash || auth.api_hash || '').trim();
      const phone = String(body.phone || '').replace(/[\s()-]/g, '');
      if (!apiId || !/^[0-9a-f]{32}$/i.test(apiHash)) return json({ error: 'api_id is a number and api_hash is 32 letters and digits, both from my.telegram.org.' }, 400);
      if (!/^\+?\d{7,15}$/.test(phone)) return json({ error: 'Write the phone number with the country code, e.g. +998901234567.' }, 400);
      c = client('', apiId, apiHash);
      await c.connect();
      const sent = await c.sendCode({ apiId, apiHash }, phone);
      await setAuth({ api_id: apiId, api_hash: apiHash, phone, phone_code_hash: sent.phoneCodeHash, pending_session: (c.session as StringSession).save() });
      return json({ ...(await status()), via_app: sent.isCodeViaApp });
    }

    if (action === 'code' || action === 'password') {
      if (!auth.pending_session) return json({ error: 'Start the login first.' }, 400);
      c = client(auth.pending_session, Number(auth.api_id), auth.api_hash);
      await c.connect();
      if (action === 'code') {
        const code = String(body.code || '').replace(/\D/g, '');
        if (!code) return json({ error: ERRORS.PHONE_CODE_EMPTY }, 400);
        try {
          const res: any = await c.invoke(new Api.auth.SignIn({ phoneNumber: auth.phone, phoneCodeHash: auth.phone_code_hash, phoneCode: code }));
          if (res?.className === 'auth.AuthorizationSignUpRequired') return json({ error: 'This phone number has no Telegram account.' }, 400);
        } catch (e: any) {
          if (e?.errorMessage === 'SESSION_PASSWORD_NEEDED') {
            await setAuth({ phone_code_hash: null }); // the code step is done
            return json(await status());
          }
          throw e;
        }
      } else {
        const password = String(body.password || '');
        if (!password) return json({ error: 'Type the 2-step verification password.' }, 400);
        const srp = await c.invoke(new Api.account.GetPassword());
        await c.invoke(new Api.auth.CheckPassword({ password: await computeCheck(srp, password) }));
      }
      return await finish(c);
    }

    if (action === 'logout') {
      if (auth.session && auth.api_id) {
        c = client(auth.session, Number(auth.api_id), auth.api_hash);
        try { await c.connect(); await c.invoke(new Api.auth.LogOut()); } catch { /* already ended in Telegram */ }
      }
      await setAuth({ session: null, pending_session: null, phone_code_hash: null, phone: null });
      await setSender({ enabled: false, account: null, state: 'not_configured', message: 'Logged out.', stop_reason: null });
      return json(await status());
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (e: any) {
    if (e?.errorMessage === 'PHONE_CODE_EXPIRED') await setAuth({ pending_session: null, phone_code_hash: null, phone: null });
    return json({ error: explain(e) }, 400);
  } finally {
    if (c) { try { await c.destroy(); } catch { /* closed */ } }
  }
});
