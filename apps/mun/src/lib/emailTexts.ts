/**
 * The wording of every email the admin panel sends. `subject`, `body` and `button` are what goes
 * out until an Owner changes them in Admin → Website text → Emails (table email_texts, 089).
 * Words in {braces} are filled in for each person. No imports: the Android app and the tests use this too.
 */
export interface EmailText { subject: string; body: string; button: string }
export interface EmailWord { word: string; means: string; sample: string }
export interface EmailDef extends EmailText {
  id: EmailId;
  group: string;
  label: string;
  /** Which button in the admin sends it. */
  sentFrom: string;
  words: EmailWord[];
  /** Words the message can't do without. */
  needs?: string[];
}

type Decision = 'accepted' | 'waitlisted' | 'rejected';
export type EmailId =
  | 'mun_accepted' | 'mun_rejected' | 'mun_seat' | 'mun_payment' | 'mun_reply'
  | 'debate_approved' | 'debate_waitlisted' | 'debate_rejected'
  | `${'vibe' | 'research' | 'team'}_${Decision}`;

export const LIMITS = { subject: 200, body: 5000, button: 60 } as const;

const NAME: EmailWord = { word: 'name', means: "the person's first name", sample: 'Malika' };
const MUN = 'Best regards,\nTuronMUN Secretariat';
const STATUS: Record<Decision, string> = { accepted: 'Accepted', waitlisted: 'Waiting list', rejected: 'Rejected' };

const debate = (status: 'approved' | 'waitlisted' | 'rejected', subject: string, text: string): EmailDef => ({
  id: `debate_${status}`, group: 'Turon Debate', label: STATUS[status === 'approved' ? 'accepted' : status], sentFrom: 'Turon Debate → Registrations → Send decision emails',
  subject, body: `Dear {name},\n\n${text}\n\nBest regards,\nThe {event} team`, button: 'View my registration',
  words: [NAME, { word: 'event', means: 'the debate\'s name (Website text → Turon Debate → Name)', sample: 'Turon Debate' }],
});

/** What an accepted person does next. Research students lose the place if they don't confirm it. */
const ACCEPTED_NEXT: Record<'vibe' | 'research' | 'team', string> = {
  vibe: 'We will email the schedule and details closer to the date.',
  research: 'Your place is not final yet: please open your page and confirm that you will take part, by the date shown there. If you are under 18, we also need permission from your parent or guardian. The link to send them is on the same page.',
  team: 'We will email the schedule and details closer to the date.',
};

const program = (project: 'vibe' | 'research' | 'team', name: string): EmailDef[] => {
  const teams = project === 'vibe';
  const YOU: EmailWord = { word: 'you', means: '"your team, Bus Busters," for a team with a name, otherwise "you"', sample: 'your team, Bus Busters,' };
  const you = teams ? '{you}' : 'you';
  const at = project === 'team' ? 'in the Turon team' : `at ${name}`;
  const lines: Record<Decision, [string, string]> = {
    accepted: [`${name}: you have a place`, `Good news: ${you} got a place ${at}. ${ACCEPTED_NEXT[project]}`],
    waitlisted: [`${name}: you are on the waiting list`, `Thank you for applying to ${name}. All places are taken for now, so ${teams ? 'your application is' : 'you are'} on the waiting list. We will email you if a place opens.`],
    rejected: [`Your ${name} application`, `Thank you for applying to ${name}. We can't offer ${you} a place this time. We hope you apply again.`],
  };
  return (Object.keys(lines) as Decision[]).map(s => ({
    id: `${project}_${s}` as EmailId, group: name, label: STATUS[s], sentFrom: `${name} → Applications → Send decision emails`,
    subject: lines[s][0], body: `Dear {name},\n\n${lines[s][1]}\n\nBest regards,\nThe ${name}${project === 'team' ? '' : ' team'}`, button: project === 'research' && s === 'accepted' ? 'Confirm my place' : 'See my application',
    words: teams ? [NAME, YOU] : [NAME],
  }));
};

export const EMAILS: EmailDef[] = [
  {
    id: 'mun_reply', group: 'Turon', label: 'Reply to a contact message', sentFrom: 'TuronMUN → Messages, and the app',
    subject: 'Re: {subject}', button: '', needs: ['message'],
    words: [NAME, { word: 'message', means: 'the reply you write', sample: 'The fee will be published when applications open.' }, { word: 'subject', means: 'the subject of their message', sample: 'Question about the fee' }],
    body: 'Dear {name},\n\n{message}\n\nBest regards,\nTuron',
  },
  {
    id: 'mun_accepted', group: 'TuronMUN', label: 'Accepted', sentFrom: 'TuronMUN → Applications → Acceptance emails',
    subject: 'Your TuronMUN application has been accepted', button: 'Open my dashboard', words: [NAME],
    body: 'Dear {name},\n\nCongratulations! Your application to TuronMUN has been accepted.\n\n' +
      'Next step: complete your participation fee. Once your payment is confirmed you will be allocated a committee and country.\n\n' +
      `You can follow your status any time in your delegate dashboard.\n\n${MUN}`,
  },
  {
    id: 'mun_rejected', group: 'TuronMUN', label: 'Rejected', sentFrom: 'TuronMUN → Applications → Rejection emails',
    subject: 'Your TuronMUN application', button: '', words: [NAME],
    body: 'Dear {name},\n\nThank you for applying to TuronMUN. We received many strong applications this season, ' +
      `and unfortunately we are unable to offer you a place this time.\n\nWe hope to see you apply again in a future season.\n\n${MUN}`,
  },
  {
    id: 'mun_seat', group: 'TuronMUN', label: 'Committee and country', sentFrom: 'TuronMUN → Committees and seats → Allocation emails',
    subject: 'Your TuronMUN allocation: {country} in {committee}', button: 'Open my committee',
    words: [NAME, { word: 'country', means: 'the country they represent', sample: 'Japan' }, { word: 'committee', means: 'their committee', sample: 'ECOSOC' }],
    body: 'Dear {name},\n\nYou have been allocated to represent {country} in {committee}.\n\n' +
      `Your committee page has the study guide, announcements from your chairs and the position paper upload.\n\n${MUN}`,
  },
  {
    id: 'mun_payment', group: 'TuronMUN', label: 'Payment reminder', sentFrom: 'TuronMUN → Applications → Payment reminders',
    subject: 'Reminder: complete your TuronMUN participation fee', button: 'Open my dashboard',
    words: [NAME, { word: 'amount', means: 'the fee in brackets, or nothing when no amount is set', sample: '(150,000 UZS)' }],
    body: 'Dear {name},\n\nYour application has been accepted, but we have not received your participation fee yet {amount}.\n\n' +
      'Committee and country allocation is only done for delegates whose payment is confirmed, so please complete it soon.\n\n' +
      `If you have already paid, reply to this email with your receipt and we will update your status.\n\n${MUN}`,
  },
  debate('approved', "You're in: {event}", 'Congratulations! Your registration for {event} has been accepted. We will send the schedule and round details closer to the date.'),
  debate('waitlisted', "{event}: you're on the waiting list", 'Thank you for registering for {event}. All places are currently taken, so you are on the waiting list. We will email you as soon as a place opens.'),
  debate('rejected', 'Your {event} registration', "Thank you for registering for {event}. Unfortunately we can't offer you a place this time. We hope to see you at a future round."),
  ...program('vibe', 'Vibe Turon'),
  ...program('research', 'Turon Research'),
  ...program('team', 'Turon team'),
];

export const emailDef = (id: EmailId): EmailDef => EMAILS.find(e => e.id === id)!;

/** Puts the values in, once: a {word} inside someone's name or reply stays as they wrote it. An empty value takes the space before it along. */
export const fillWords = (text: string, values: Record<string, string>): string =>
  text.replace(/( ?)\{(\w+)\}/g, (all, space: string, word: string) => (word in values ? (values[word] ? space + values[word] : '') : all));

/** Why this wording can't be saved, or null. */
export function emailTextProblem(def: EmailDef, t: EmailText): string | null {
  if (!t.subject.trim()) return 'Write a subject.';
  if (!t.body.trim()) return 'Write a message.';
  for (const k of ['subject', 'body', 'button'] as const) {
    if (t[k].length > LIMITS[k]) return `The ${k === 'body' ? 'message' : k} is too long: ${t[k].length} characters, at most ${LIMITS[k]}.`;
  }
  for (const [, word] of `${t.subject} ${t.body}`.matchAll(/\{([^{}\n]*)\}/g)) {
    if (!def.words.some(w => w.word === word)) return `{${word}} doesn't work in this email. Use ${def.words.map(w => `{${w.word}}`).join(', ')}.`;
  }
  if (/[{}]/.test(t.button)) return "The button can't have words in {braces}.";
  for (const w of def.needs ?? []) if (!t.body.includes(`{${w}}`)) return `Keep {${w}} in the message: it is ${def.words.find(x => x.word === w)!.means}.`;
  return null;
}
