// send-email — sends admin-panel email over SMTP (port 465, TLS).
//
// Deploy:   supabase functions deploy send-email
// Sending account (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   Resend key with "Sending access"; everything goes out as
//                    no-reply@turon.one (domain verified in Resend, records in Vercel DNS).
//                    Decision emails have no Reply-To; answers to the rest go to
//                    contact@turon.one (EMAIL_REPLY_TO overrides it).
//   Without it: SMTP_USER + SMTP_PASSWORD (+ SMTP_HOST, default smtp.gmail.com), sent from
//                    that address. NOREPLY_FROM = another sender for decision emails.
//   optional         EMAIL_FROM_NAME="Turon"
//
// Who may send what (checked with the caller's own my_memberships()):
//   decision emails (decision_*, debate_decision, program_decision)  owner only
//   seat_assigned, payment_reminder                                  MUN lead / academics / logistics
//   message_reply                                                    MUN lead / academics
//   custom                                                           MUN lead / academics / logistics, debate lead / reviewer
//   anything else                                                    owner only
// Owners may write to anyone; staff only to people in their own project
// (allowed_email_recipients()) and at most 300 a day (email_allowance_left()).
// Each recipient gets their own copy (nobody sees the other addresses), and
// every call is written to activity_log.
//
// Request:  POST { messages: [{ to, subject, html, text? }], kind }
// Response: { sent, delivered: string[], skipped: string[] }  or  { error, ... }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import { encodeSubject, mimeParts } from './mime.ts';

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

const isDecision = (kind: string) => kind.startsWith('decision_') || kind === 'debate_decision' || kind === 'program_decision';

function maySend(kind: string, ms: Membership[]): boolean {
  if (isDecision(kind)) return isOwner(ms);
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

/** Where to send from, or null when no secret is set. */
function smtpAccount(decision: boolean) {
  const env = (k: string) => (Deno.env.get(k) || '').trim();
  const name = oneLine(env('EMAIL_FROM_NAME') || 'Turon').replace(/["<>]/g, '');
  const key = env('RESEND_API_KEY');
  if (key) {
    return {
      host: 'smtp.resend.com', user: 'resend', password: key, from: `${name} <no-reply@turon.one>`,
      replyTo: decision ? undefined : env('EMAIL_REPLY_TO') || 'contact@turon.one',
    };
  }
  const user = env('SMTP_USER');
  const password = env('SMTP_PASSWORD');
  if (!user || !password) return null;
  const alias = env('NOREPLY_FROM');
  return {
    host: env('SMTP_HOST') || 'smtp.gmail.com', user, password,
    from: `${name} <${decision && isEmail(alias) ? alias : user}>`,
    replyTo: decision ? undefined : env('EMAIL_REPLY_TO') || undefined,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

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
  const account = smtpAccount(isDecision(kind));
  if (!account) return json({ error: 'Email is not configured (RESEND_API_KEY).' }, 500);

  // The caller's own access, through the same helpers the database uses.
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: memberships, error: rpcError } = await asCaller.rpc('my_memberships');
  if (rpcError) return json({ error: 'Could not check your access' }, 500);
  const ms = (memberships ?? []) as Membership[];
  if (!maySend(kind, ms)) {
    return json({ error: kind.includes('decision') ? 'Only an owner can send decision emails' : 'Your role cannot send this email' }, 403);
  }

  const all = Array.isArray(body.messages) ? body.messages : [];
  const valid = all.filter(m => isEmail(m?.to) && typeof m.subject === 'string' && m.subject && typeof m.html === 'string' && m.html);
  if (valid.length > MAX_PER_CALL) return json({ error: `At most ${MAX_PER_CALL} messages per call` }, 400);
  const [allowed, left] = await Promise.all([
    asCaller.rpc('allowed_email_recipients', { p_kind: kind, p_emails: valid.map(m => m.to) }),
    asCaller.rpc('email_allowance_left'),
  ]);
  if (allowed.error || left.error) return json({ error: 'Could not check who you may write to' }, 500);
  const known = new Set((allowed.data as { email: string }[]).map(r => r.email));
  const messages = valid.filter(m => known.has(m.to.trim().toLowerCase()));
  // Reported back so the panel only marks people who were actually emailed.
  const skipped = all.filter(m => !messages.includes(m)).map(m => m?.to ?? '');
  if (messages.length === 0) {
    return json({ error: valid.length ? 'You can only email people in your own project' : 'No valid email addresses', skipped }, valid.length ? 403 : 400);
  }
  if (typeof left.data === 'number' && messages.length > left.data) {
    return json({ error: `You can send ${left.data} more email${left.data === 1 ? '' : 's'} today. Ask an owner to send the rest.`, skipped }, 429);
  }

  const client = new SMTPClient({
    connection: {
      hostname: account.host,
      port: 465,
      tls: true,
      auth: { username: account.user, password: account.password },
    },
  });

  const delivered: string[] = [];
  let failure: string | null = null;
  try {
    for (const m of messages) {
      try {
        await client.send({
          from: account.from,
          to: m.to.trim(),
          subject: encodeSubject(oneLine(m.subject)),
          mimeContent: mimeParts(m.html, m.text),
          ...(account.replyTo ? { replyTo: account.replyTo } : {}),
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
    if (delivered.length === 0) return json({ error: `Email error: ${failure}`, sent: 0, delivered, skipped }, 502);
    // Partly sent: answer 200 so the panel records who was emailed (it reads
    // `delivered`); the rest come back in `skipped`, with the reason in `error`.
    const unsent = messages.filter(m => !delivered.includes(m.to)).map(m => m.to);
    return json({ sent: delivered.length, delivered, skipped: [...skipped, ...unsent], error: `Email error: ${failure}` });
  }
  return json({ sent: delivered.length, delivered, skipped });
});
