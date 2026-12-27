import { supabase } from '@/integrations/supabase/client';
import { DEBATE_URL, HUB_URL, SITE_URL } from '@/lib/domains';
import { emailDef, fillWords, type EmailId, type EmailText } from '@/lib/emailTexts';
import { plainError } from '@/lib/plainError';
import { PROGRAMS, type ProgramProject } from '@/lib/program';

/**
 * Admin-panel email. Sends through the send-email Edge Function
 * (supabase/functions/send-email), which checks the caller's role,
 * delivers via Gmail and writes activity_log.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export type EmailKind =
  | 'decision_accepted'
  | 'decision_rejected'
  | 'seat_assigned'
  | 'payment_reminder'
  | 'message_reply'
  | 'debate_decision'
  | 'program_decision'
  | 'custom';

const BATCH = 100;

export interface SendResult {
  sent: number;
  /** Lower-cased addresses that were actually emailed. */
  delivered: Set<string>;
  /** Addresses the server refused as invalid. */
  skipped: string[];
}

export class EmailError extends Error {
  constructor(message: string, public result: SendResult) {
    super(message);
  }
}

/** True when this address was emailed in `result`. */
export const wasDelivered = (result: SendResult, email: string | null | undefined) =>
  !!email && result.delivered.has(email.trim().toLowerCase());

/**
 * Sends in batches of 100. Throws EmailError when a batch fails; its
 * `result` still lists who was emailed before the failure, so callers can
 * record those people and not email them twice.
 */
export async function sendEmails(messages: OutgoingEmail[], kind: EmailKind): Promise<SendResult> {
  const result: SendResult = { sent: 0, delivered: new Set(), skipped: [] };
  for (let i = 0; i < messages.length; i += BATCH) {
    const chunk = messages.slice(i, i + BATCH);
    const { data, error } = await supabase.functions.invoke('send-email', { body: { messages: chunk, kind } });
    if (error) {
      // FunctionsHttpError carries the JSON body with our message.
      let detail = error.message;
      try {
        const ctx = (error as any).context;
        if (ctx?.json) detail = (await ctx.json())?.error || detail;
      } catch { /* keep generic message */ }
      throw new EmailError(result.sent > 0 ? `${detail} (${result.sent} sent before the error)` : detail, result);
    }
    const delivered: string[] = (data as any)?.delivered ?? chunk.map(m => m.to);
    delivered.forEach(e => result.delivered.add(e.trim().toLowerCase()));
    const skipped: string[] = (data as any)?.skipped ?? [];
    result.skipped.push(...skipped);
    result.sent += delivered.length;
    // Sending failed part-way: the server answers 200 with who was emailed in
    // `delivered`, the rest in `skipped` and the reason in `error`. Stop here
    // so callers record the delivered ones and tell the user about the rest.
    const partial = (data as any)?.error;
    if (partial) {
      const notSent = skipped.length + messages.slice(i + BATCH).length;
      throw new EmailError(`${partial} (${result.sent} sent, ${notSent} not sent)`, result);
    }
  }
  return result;
}

/** The result carried by a failed send, or an empty one. */
export const partialResult = (err: unknown): SendResult =>
  err instanceof EmailError ? err.result : { sent: 0, delivered: new Set(), skipped: [] };

// ── Templates ──────────────────────────────────────────────────────────


const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Plain text → HTML paragraphs (escaped). */
export const textToHtml = (text: string) =>
  text
    .split(/\n{2,}/)
    .map(p => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');

// Decision emails go out from a no-reply address (send-email), so they say where to ask instead.
const layout = (bodyHtml: string, cta?: { label: string; href: string }, brand?: { name: string; url: string }, noReply = false) => `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f4f6fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
        <tr><td style="background:#013399;padding:20px 28px;color:#f7a31c;font-size:20px;font-weight:700;letter-spacing:.5px">${escapeHtml(brand?.name ?? 'TuronMUN')}</td></tr>
        <tr><td style="padding:28px;font-size:15px;line-height:1.6">
          ${bodyHtml}
          ${cta ? `<p style="margin:24px 0 0"><a href="${cta.href}" style="display:inline-block;background:#f7a31c;color:#013399;text-decoration:none;font-weight:600;padding:10px 20px;border-radius:8px">${escapeHtml(cta.label)}</a></p>` : ''}
        </td></tr>
        <tr><td style="padding:16px 28px;background:#f9fafb;color:#6b7280;font-size:12px">${escapeHtml(brand?.name ?? 'TuronMUN')} · Fergana, Uzbekistan · <a href="${brand?.url ?? SITE_URL}" style="color:#6b7280">${(brand?.url ?? SITE_URL).replace(/^https?:\/\//, '')}</a>${noReply ? `<br>This address doesn't receive replies. For questions, contact us through ${escapeHtml((brand?.url ?? SITE_URL).replace(/^https?:\/\//, ''))}.` : ''}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

const firstName = (full: string) => (full || '').trim().split(/\s+/)[0] || 'there';

// ── The emails themselves: wording in emailTexts.ts, changed by Owners in Admin → Website text → Emails ──

export type EmailTexts = Partial<Record<EmailId, EmailText>>;

/** What Owners changed. Throws when it can't be read, so nobody gets the old wording by accident. */
export async function loadEmailTexts(): Promise<EmailTexts> {
  const { data, error } = await (supabase as any).from('email_texts').select('id, subject, body, button');
  if (error) throw new Error(`Could not load the email texts. ${plainError(error.message)} Nothing was sent.`);
  return Object.fromEntries(((data ?? []) as (EmailText & { id: string })[]).map(({ id, ...t }) => [id, t]));
}

/** What surrounds the wording: header name, where the button leads, whether answers are read. */
function frameOf(id: EmailId): { link?: string; brand?: { name: string; url: string }; noReply: boolean } {
  switch (id) {
    case 'mun_accepted': return { link: `${SITE_URL}/dashboard`, noReply: true };
    case 'mun_rejected': return { noReply: true };
    case 'mun_seat': return { link: `${SITE_URL}/dashboard/committee`, noReply: false };
    case 'mun_payment': return { link: `${SITE_URL}/dashboard`, noReply: false };
    case 'mun_reply': return { brand: { name: 'Turon', url: HUB_URL }, noReply: false }; // from Turon itself, not TuronMUN
    case 'debate_approved': case 'debate_waitlisted': case 'debate_rejected':
      return { link: `${DEBATE_URL}/register`, brand: { name: 'Turon Debate', url: DEBATE_URL }, noReply: true };
    default: {
      const p = PROGRAMS[id.split('_')[0] as ProgramProject];
      return { link: p.apply, brand: { name: p.name, url: p.site }, noReply: true };
    }
  }
}

/** True when this email can have a button (its link is fixed). */
export const hasButton = (id: EmailId) => !!frameOf(id).link;

/** One email, ready for sendEmails(). `values.name` is the full name; the email uses the first. */
export function buildEmail(id: EmailId, to: string, values: { name: string } & Record<string, string>, texts: EmailTexts): OutgoingEmail {
  const t = texts[id] ?? emailDef(id);
  const { link, brand, noReply } = frameOf(id);
  const v = { ...values, name: firstName(values.name) };
  return {
    to,
    subject: fillWords(t.subject, v),
    html: layout(textToHtml(fillWords(t.body, v).trim()), link && t.button.trim() ? { label: t.button.trim(), href: link } : undefined, brand, noReply),
  };
}

export const paymentAmount = (amount?: number | null) => (amount ? `(${amount.toLocaleString('en-US')} UZS)` : '');

/** An email written on the spot. */
export const customEmail = (p: { to: string; subject: string; body: string }): OutgoingEmail => ({
  to: p.to, subject: p.subject, html: layout(textToHtml(p.body)), text: p.body,
});
