import { supabase } from '@/integrations/supabase/client';
import { DEBATE_URL, SITE_URL } from '@/lib/domains';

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
<html><body style="margin:0;background:#f4f6fb;font-family:Inter,Segoe UI,Arial,sans-serif;color:#1f2937">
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

export const templates = {
  decisionAccepted: (p: { to: string; name: string }): OutgoingEmail => ({
    to: p.to,
    subject: 'Your TuronMUN application has been accepted',
    html: layout(
      textToHtml(
        `Dear ${firstName(p.name)},\n\nCongratulations! Your application to TuronMUN has been accepted.\n\n` +
        `Next step: complete your participation fee. Once your payment is confirmed you will be allocated a committee and country.\n\n` +
        `You can follow your status any time in your delegate dashboard.\n\nBest regards,\nTuronMUN Secretariat`,
      ),
      { label: 'Open my dashboard', href: `${SITE_URL}/dashboard` },
      undefined,
      true,
    ),
  }),

  decisionRejected: (p: { to: string; name: string }): OutgoingEmail => ({
    to: p.to,
    subject: 'Your TuronMUN application',
    html: layout(
      textToHtml(
        `Dear ${firstName(p.name)},\n\nThank you for applying to TuronMUN. We received many strong applications this season, ` +
        `and unfortunately we are unable to offer you a place this time.\n\n` +
        `We hope to see you apply again in a future season.\n\nBest regards,\nTuronMUN Secretariat`,
      ),
      undefined,
      undefined,
      true,
    ),
  }),

  seatAssigned: (p: { to: string; name: string; committee: string; country: string }): OutgoingEmail => ({
    to: p.to,
    subject: `Your TuronMUN allocation: ${p.country} in ${p.committee}`,
    html: layout(
      textToHtml(
        `Dear ${firstName(p.name)},\n\nYou have been allocated to represent ${p.country} in ${p.committee}.\n\n` +
        `Your committee page has the study guide, announcements from your chairs and the position paper upload.\n\n` +
        `Best regards,\nTuronMUN Secretariat`,
      ),
      { label: 'Open my committee', href: `${SITE_URL}/dashboard/committee` },
    ),
  }),

  paymentReminder: (p: { to: string; name: string; amount?: number | null }): OutgoingEmail => ({
    to: p.to,
    subject: 'Reminder: complete your TuronMUN participation fee',
    html: layout(
      textToHtml(
        `Dear ${firstName(p.name)},\n\nYour application has been accepted, but we have not received your participation fee yet` +
        `${p.amount ? ` (${p.amount.toLocaleString()} UZS)` : ''}.\n\n` +
        `Committee and country allocation is only done for delegates whose payment is confirmed, so please complete it soon.\n\n` +
        `If you have already paid, reply to this email with your receipt and we will update your status.\n\nBest regards,\nTuronMUN Secretariat`,
      ),
      { label: 'Open my dashboard', href: `${SITE_URL}/dashboard` },
    ),
  }),

  /** `text`: subject and message from Site content → Turon Debate ({name}, {event} filled in here). */
  debateDecision: (p: { to: string; name: string; status: 'approved' | 'waitlisted' | 'rejected'; event: string; text?: { subject?: string; body?: string } }): OutgoingEmail => {
    const fill = (s: string) => s.replace(/\{name\}/g, firstName(p.name)).replace(/\{event\}/g, p.event);
    const cta = { label: 'View my registration', href: `${DEBATE_URL}/register` };
    const brand = { name: 'Turon Debate', url: DEBATE_URL };
    if (p.text?.subject?.trim() && p.text?.body?.trim()) {
      return {
        to: p.to,
        subject: fill(p.text.subject.trim()),
        html: layout(textToHtml(fill(p.text.body.trim())), cta, brand, true),
        text: fill(p.text.body.trim()),
      };
    }
    const lines = {
      approved: `Congratulations! Your registration for ${p.event} has been accepted. We will send the schedule and round details closer to the date.`,
      waitlisted: `Thank you for registering for ${p.event}. All places are currently taken, so you are on the waiting list. We will email you as soon as a place opens.`,
      rejected: `Thank you for registering for ${p.event}. Unfortunately we can't offer you a place this time. We hope to see you at a future round.`,
    };
    const subjects = {
      approved: `You're in: ${p.event}`,
      waitlisted: `${p.event}: you're on the waiting list`,
      rejected: `Your ${p.event} registration`,
    };
    return {
      to: p.to,
      subject: subjects[p.status],
      html: layout(
        textToHtml(`Dear ${firstName(p.name)},\n\n${lines[p.status]}\n\nBest regards,\nThe ${p.event} team`),
        cta,
        brand,
        true,
      ),
    };
  },

  /** Vibe Turon / Turon Research decision. `url`: the apply page, where the status shows. */
  programDecision: (p: { to: string; name: string; status: 'accepted' | 'waitlisted' | 'rejected'; program: string; siteUrl: string; applyUrl: string; team?: string | null }): OutgoingEmail => {
    const who = p.team ? `your team, ${p.team},` : 'you';
    const lines = {
      accepted: `Good news: ${who} got a place at ${p.program}. We will email the schedule and details closer to the date.`,
      waitlisted: `Thank you for applying to ${p.program}. All places are taken for now, so ${p.team ? 'your team is' : 'you are'} on the waiting list. We will email you if a place opens.`,
      rejected: `Thank you for applying to ${p.program}. We can't offer ${p.team ? 'your team' : 'you'} a place this time. We hope you apply again.`,
    };
    const subjects = {
      accepted: `${p.program}: you have a place`,
      waitlisted: `${p.program}: you are on the waiting list`,
      rejected: `Your ${p.program} application`,
    };
    const body = `Dear ${firstName(p.name)},\n\n${lines[p.status]}\n\nBest regards,\nThe ${p.program} team`;
    return {
      to: p.to,
      subject: subjects[p.status],
      html: layout(textToHtml(body), { label: 'See my application', href: p.applyUrl }, { name: p.program, url: p.siteUrl }, true),
      text: body,
    };
  },

  messageReply: (p: { to: string; name: string; originalSubject: string; reply: string }): OutgoingEmail => ({
    to: p.to,
    subject: `Re: ${p.originalSubject || 'Your message to TuronMUN'}`,
    html: layout(`<p style="margin:0 0 14px">Dear ${escapeHtml(firstName(p.name))},</p>${textToHtml(p.reply)}<p style="margin:0">TuronMUN Secretariat</p>`),
    text: p.reply,
  }),

  custom: (p: { to: string; subject: string; body: string }): OutgoingEmail => ({
    to: p.to,
    subject: p.subject,
    html: layout(textToHtml(p.body)),
    text: p.body,
  }),
};
