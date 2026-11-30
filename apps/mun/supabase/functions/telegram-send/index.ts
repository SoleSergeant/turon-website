// telegram-send — sends ONE queued Telegram message from the TuronMUN account.
//
// Called by pg_cron through public.telegram_tick() (migration 072) only when a
// message is due. The database hands out messages (telegram_next) and keeps
// the 30–60 s gap, quiet hours and Telegram's waits, so an extra call from
// anywhere just finds nothing to do.
//
// Deploy:   supabase functions deploy telegram-send
// Login:    Admin → Telegram → Log in (telegram-login function). api_id,
//           api_hash and the session are in the Vault secret "telegram_auth"
//           (migration 073), read through telegram_auth_get().
// Ending the "Turon admin sender" session in Telegram → Settings → Devices
// switches this sender off.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { TelegramClient, Api } from 'npm:telegram@2.26.22';
import { StringSession } from 'npm:telegram@2.26.22/sessions/index.js';
import bigInt from 'npm:big-integer@1.6.52';

// Same device name as telegram-login, so Telegram → Devices shows one entry.
const DEVICE = { deviceModel: 'Turon admin sender', systemVersion: 'Supabase', appVersion: '1.0' };
const SEND_TIMEOUT_MS = 45_000;

type Result = 'sent' | 'failed' | 'retry' | 'stop';
interface Outcome { result: Result; error?: string; waitS?: number }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const STOP_LOGIN = ['AUTH_KEY_UNREGISTERED', 'AUTH_KEY_INVALID', 'AUTH_KEY_DUPLICATED', 'SESSION_REVOKED', 'SESSION_EXPIRED', 'USER_DEACTIVATED', 'USER_DEACTIVATED_BAN', 'API_ID_INVALID'];
const FAILED: Record<string, string> = {
  USERNAME_NOT_OCCUPIED: 'No Telegram account has this username.',
  USERNAME_INVALID: 'No Telegram account has this username.',
  USER_PRIVACY_RESTRICTED: "Their privacy settings don't allow messages from this account.",
  PRIVACY_PREMIUM_REQUIRED: 'They only accept messages from Telegram Premium users.',
  USER_IS_BLOCKED: 'This person has blocked the account.',
  YOU_BLOCKED_USER: 'The account has blocked this person. Unblock them in Telegram first.',
  INPUT_USER_DEACTIVATED: 'Their Telegram account is deleted.',
  USER_IS_BOT: 'This username is a bot.',
  MESSAGE_TOO_LONG: 'The message is longer than Telegram allows (4096 characters).',
  MESSAGE_EMPTY: 'The message is empty.',
  ENTITY_BOUNDS_INVALID: 'The formatting (** or __) in the message is broken.',
};

/** Turns a GramJS error into what the queue should do with the message. */
function classify(e: any, sendStarted: boolean): Outcome {
  const code: string = e?.errorMessage || '';
  const seconds = Number(e?.seconds);
  if (code === 'FLOOD' || code.startsWith('FLOOD_WAIT') || (Number.isFinite(seconds) && seconds > 0 && /flood/i.test(String(e?.message)))) {
    const wait = (Number.isFinite(seconds) ? seconds : 60) + 30;
    return { result: 'retry', waitS: wait, error: `Telegram asked to wait ${Math.ceil(wait / 60)} min before sending more.` };
  }
  if (code === 'PEER_FLOOD') {
    return { result: 'stop', error: "Telegram limited the account for messaging too many people who haven't saved it. Wait at least a day, then switch the sender on again." };
  }
  if (STOP_LOGIN.includes(code)) {
    return { result: 'stop', error: `The Telegram login stopped working (${code}). Log in again under Admin → Telegram.` };
  }
  if (FAILED[code]) return { result: 'failed', error: FAILED[code] };
  if (code) {
    // Any other Telegram error is a definite "not sent".
    return sendStarted ? { result: 'failed', error: `Telegram error: ${code}` } : { result: 'retry', error: `Telegram error: ${code}` };
  }
  // No Telegram answer (network, timeout): during the send we can't know.
  return sendStarted
    ? { result: 'failed', error: 'The connection dropped while sending. Check in Telegram whether it arrived.' }
    : { result: 'retry', error: `Could not reach Telegram: ${e?.message ?? e}` };
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Timed out')), ms))]);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const report = (state: string, message: string | null, account?: string | null, stop = false) =>
    db.rpc('telegram_report', { p_state: state, p_message: message, p_account: account ?? null, p_stop: stop });

  const { data: auth } = await db.rpc('telegram_auth_get');
  const apiId = Number(auth?.api_id);
  const apiHash = String(auth?.api_hash || '');
  const session = String(auth?.session || '');
  if (!apiId || !apiHash || !session) {
    // Switch off, so pg_cron stops calling every 15 s until someone logs in.
    await report('not_configured', 'Not logged in to Telegram. Log in under Admin → Telegram, then switch the sender on.', null, true);
    return json({ error: 'not configured' });
  }

  // Take the next message (also sets the next gap). Nothing due → done.
  const { data: rows, error: nextError } = await db.rpc('telegram_next');
  if (nextError) return json({ error: nextError.message }, 500);
  const msg = (rows as any[] | null)?.[0];
  if (!msg) return json({ idle: true });

  const finish = async (o: Outcome) => {
    const { error } = await db.rpc('telegram_finish', { p_id: msg.id, p_result: o.result, p_error: o.error ?? null, p_wait_s: o.waitS ?? null });
    if (error) console.error('telegram_finish', error.message);
  };

  const username = String(msg.username || '').replace(/^@/, '').trim().toLowerCase();
  const client = new TelegramClient(new StringSession(session), apiId, apiHash, {
    connectionRetries: 2, timeout: 20, receiveUpdates: false, ...DEVICE,
  } as any);
  client.setLogLevel('none' as any);

  let sendStarted = false;
  let outcome: Outcome;
  try {
    await withTimeout(client.connect(), 25_000);

    // Show which account is sending, once.
    const { data: sender } = await db.from('telegram_sender').select('account').eq('id', 1).maybeSingle();
    let account: string | null = null;
    if (!sender?.account) {
      const me: any = await client.getMe();
      account = me?.username ? `@${me.username}` : [me?.firstName, me?.lastName].filter(Boolean).join(' ') || null;
    }

    // Username → user, cached so each username is looked up once.
    let peer: any;
    const { data: cached } = await db.from('telegram_peers').select('user_id, access_hash').eq('username', username).maybeSingle();
    if (cached) {
      peer = new Api.InputPeerUser({ userId: bigInt(cached.user_id), accessHash: bigInt(cached.access_hash) });
    } else {
      const res: any = await client.invoke(new Api.contacts.ResolveUsername({ username }));
      const user = (res.users ?? []).find((u: any) => res.peer?.className === 'PeerUser' && String(u.id) === String(res.peer.userId));
      if (!user) {
        outcome = { result: 'failed', error: 'This username belongs to a group or channel, not a person.' };
        await finish(outcome);
        await report('ok', `Skipped @${username}: not a person.`, account);
        return json(outcome);
      }
      if (user.bot) {
        outcome = { result: 'failed', error: FAILED.USER_IS_BOT };
        await finish(outcome);
        await report('ok', `Skipped @${username}: a bot.`, account);
        return json(outcome);
      }
      peer = new Api.InputPeerUser({ userId: user.id, accessHash: user.accessHash });
      await db.from('telegram_peers').upsert({ username, user_id: String(user.id), access_hash: String(user.accessHash), resolved_at: new Date().toISOString() });
    }

    sendStarted = true;
    try {
      await withTimeout(client.sendMessage(peer, { message: msg.text, parseMode: 'md' }), SEND_TIMEOUT_MS);
    } catch (e: any) {
      // A cached user that Telegram no longer accepts: forget it and look it up again next time.
      if (cached && ['PEER_ID_INVALID', 'USER_ID_INVALID', 'CHANNEL_INVALID'].includes(e?.errorMessage)) {
        await db.from('telegram_peers').delete().eq('username', username);
        sendStarted = false;
      }
      throw e;
    }
    outcome = { result: 'sent' };
    await finish(outcome);
    await report('ok', `Sent to @${username}.`, account);
  } catch (e: any) {
    outcome = classify(e, sendStarted);
    await finish(outcome);
    await report(outcome.result === 'stop' ? 'stopped' : 'error', `@${username}: ${outcome.error}`, null);
  } finally {
    try { await client.destroy(); } catch { /* already closed */ }
  }
  return json(outcome!);
});
