// send-email — sends admin-panel email through Gmail SMTP (smtp.gmail.com:465, TLS).
//
// Deploy:   supabase functions deploy send-email
// Secrets:  supabase secrets set GMAIL_USER=team@gmail.com GMAIL_APP_PASSWORD="xxxx xxxx xxxx xxxx"
//           (optional) EMAIL_FROM_NAME="Turon"   (optional) EMAIL_REPLY_TO=info@turon.one
// GMAIL_APP_PASSWORD is a Google "app password" (needs 2-step verification on
// the account), not the normal password. Gmail allows about 500 emails a day.
//
// Who may send what (checked with the caller's own my_memberships()):
//   decision emails (decision_*, debate_decision, program_decision)  owner only
//   seat_assigned, payment_reminder                                  MUN lead / academics / logistics
//   message_reply                                                    MUN lead / academics
//   custom                                                           MUN lead / academics / logistics, debate lead / reviewer
//   anything else                                                    owner only
// Each recipient gets their own copy (nobody sees the other addresses), and
// every call is written to activity_log.
//
// Request:  POST { messages: [{ to, subject, html, text? }], kind }
// Response: { sent, delivered: string[], skipped: string[] }  or  { error, ... }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-application-name',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_PER_CALL = 100;

interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

interface Membership {
  project: string;
  role: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const isEmail = (s: unknown): s is string => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// Header injection guard: no line breaks in header values.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

const isOwner = (ms: Membership[]) => ms.some(m => m.project === 'all' && m.role === 'owner');
const has = (ms: Membership[], project: string, roles: string[]) =>
  isOwner(ms) || ms.some(m => m.project === project && roles.includes(m.role));

function maySend(kind: string, ms: Membership[]): boolean {
  if (kind.startsWith('decision_') || kind === 'debate_decision' || kind === 'program_decision') return isOwner(ms);
  switch (kind) {
    case 'seat_assigned':
    case 'payment_reminder':
      return has(ms, 'mun', ['lead', 'academics', 'logistics']);
    case 'message_reply':
      return has(ms, 'mun', ['lead', 'academics']);
    case 'custom':
      return has(ms, 'mun', ['lead', 'academics', 'logistics']) || has(ms, 'debate', ['lead', 'reviewer']);
    default:
      return isOwner(ms);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const gmailUser = Deno.env.get('GMAIL_USER');
  const gmailPassword = Deno.env.get('GMAIL_APP_PASSWORD');
  if (!gmailUser || !gmailPassword) return json({ error: 'Email is not configured (GMAIL_USER / GMAIL_APP_PASSWORD).' }, 500);
  const fromName = oneLine(Deno.env.get('EMAIL_FROM_NAME') || 'Turon').replace(/["<>]/g, '');
  const from = `${fromName} <${gmailUser}>`;

  const url = Deno.env.get('SUPABASE_URL')!;
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Who is calling?
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await service.auth.getUser(jwt);
  if (!user?.email) return json({ error: 'Not signed in' }, 401);

  let body: { messages?: OutgoingEmail[]; kind?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  const kind = typeof body.kind === 'string' && body.kind ? body.kind : 'custom';

  // The caller's own access, through the same helpers the database uses.
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: memberships, error: rpcError } = await asCaller.rpc('my_memberships');
  if (rpcError) return json({ error: 'Could not check your access' }, 500);
  if (!maySend(kind, (memberships ?? []) as Membership[])) {
    return json({ error: kind.includes('decision') ? 'Only an owner can send decision emails' : 'Your role cannot send this email' }, 403);
  }

  const all = Array.isArray(body.messages) ? body.messages : [];
  const messages = all.filter(m => isEmail(m?.to) && typeof m.subject === 'string' && m.subject && typeof m.html === 'string' && m.html);
  // Reported back so the panel only marks people who were actually emailed.
  const skipped = all.filter(m => !messages.includes(m)).map(m => m?.to ?? '');
  if (messages.length === 0) return json({ error: 'No valid email addresses', skipped }, 400);
  if (messages.length > MAX_PER_CALL) return json({ error: `At most ${MAX_PER_CALL} messages per call` }, 400);

  const replyTo = Deno.env.get('EMAIL_REPLY_TO');
  const client = new SMTPClient({
    connection: {
      hostname: 'smtp.gmail.com',
      port: 465,
      tls: true,
      auth: { username: gmailUser, password: gmailPassword },
    },
  });

  const delivered: string[] = [];
  let failure: string | null = null;
  try {
    for (const m of messages) {
      try {
        await client.send({
          from,
          to: m.to.trim(),
          subject: oneLine(m.subject),
          html: m.html,
          content: m.text || 'auto',
          ...(replyTo ? { replyTo } : {}),
        });
        delivered.push(m.to);
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
        break; // Usually auth or the daily limit: stop instead of failing 100 times.
      }
    }
  } finally {
    try { await client.close(); } catch { /* already closed */ }
  }

  const { data: admin } = await service.from('admin_users').select('full_name').eq('email', user.email.toLowerCase()).maybeSingle();
  if (delivered.length > 0) {
    await service.from('activity_log').insert({
      actor_email: user.email,
      actor_name: admin?.full_name ?? null,
      action: 'email_sent',
      entity: 'email',
      summary: `Sent ${delivered.length} ${kind.replace(/_/g, ' ')} email${delivered.length === 1 ? '' : 's'}`,
      details: { kind, recipients: delivered, subject: messages[0].subject },
    });
  }

  if (failure) {
    if (delivered.length === 0) return json({ error: `Gmail error: ${failure}`, sent: 0, delivered, skipped }, 502);
    // Partly sent: answer 200 so the panel records who was emailed (it reads
    // `delivered`); the rest come back in `skipped`, with the reason in `error`.
    const unsent = messages.filter(m => !delivered.includes(m.to)).map(m => m.to);
    return json({ sent: delivered.length, delivered, skipped: [...skipped, ...unsent], error: `Gmail error: ${failure}` });
  }
  return json({ sent: delivered.length, delivered, skipped });
});
