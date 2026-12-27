import React, { useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { CONSENT_PROBLEM } from '@/lib/consent';
import { HUB_URL } from '@/lib/domains';
import { errorMessage } from '@/lib/program';
import { HELPER_ROLES, offerHelp, type HelperRole } from '@/lib/research';
import { Note, Now, Paper, Row } from './Paper';

/** research.turon.one/help: mentors, group leaders and reviewers leave their contact (Admin → Turon Research → Helpers). */
export default function ResearchHelp() {
  const { user } = useAuth();
  const [role, setRole] = useState<HelperRole>('mentor');
  const [f, setF] = useState({ name: '', contact: '', about: '', website: '' });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const pick = (r: HelperRole) => { setRole(r); nameRef.current?.scrollIntoView({ block: 'center' }); nameRef.current?.focus({ preventScroll: true }); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (f.name.trim().length < 2) found.name = 'Write your name.';
    if (f.contact.trim().length < 3) found.contact = 'Write an email or your Telegram username.';
    if (!consent) found.consent = CONSENT_PROBLEM;
    setErrors(found);
    if (Object.keys(found).length) { requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); return; }
    if (f.website) { setSent(true); return; } // only a bot fills the hidden field
    setBusy(true);
    try { await offerHelp({ role, name: f.name.trim(), contact: f.contact.trim(), about: f.about.trim() }); setSent(true); }
    catch (err) { setErrors({ form: errorMessage(err) }); }
    setBusy(false);
  };
  const bad = (k: string) => ({ className: errors[k] ? 'bad' : '', 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `h-${k}-e` : undefined });
  const err = (k: string) => errors[k] && <p className="err" id={`h-${k}-e`}>{errors[k]}</p>;

  return (
    <Paper title="Help out" signedIn={!!user} current="help">
      <Row margin={<>
        <Note q="What do mentors get?">A one-hour introduction, a certificate, and their name in the published collection.</Note>
        <Note q="Teacher or school?">Tell your students, or lend a room with internet for the online sessions.</Note>
        <Note q="Organisation?">Write to <a className="t" href="mailto:outreach@turon.one">outreach@turon.one</a>.</Note>
      </>}>
        <h1 className="sm">Help a student find something out</h1>
        <p className="lead top14">Three ways to help. Pick one and leave your contact.</p>
        <h2 className="vh">Ways to help</h2>
        <ul className="claims roles">
          {HELPER_ROLES.map(r => (
            <li key={r.id}><div><h3>{r.title}</h3><p className="by">{r.time}</p><p>{r.text}</p></div>
              {!sent && <button type="button" className="b o" onClick={() => pick(r.id)}>{r.button}</button>}</li>
          ))}
        </ul>
        <div aria-live="polite">{sent && <Now title="Thank you. We’ll write to you" text="First a short conversation, then the rules for working with students." />}</div>
        {!sent && (
          <form onSubmit={submit} noValidate className="gap">
            <h2>Leave your contact</h2>
            <div className="fld"><label className="f" htmlFor="h-role">I’d like to</label>
              <select id="h-role" value={role} onChange={e => setRole(e.target.value as HelperRole)}>{HELPER_ROLES.map(r => <option key={r.id} value={r.id}>{r.title}</option>)}</select></div>
            <div className="fld"><label className="f" htmlFor="h-name">Your name</label><input id="h-name" ref={nameRef} autoComplete="name" maxLength={120} value={f.name} onChange={set('name')} {...bad('name')} />{err('name')}</div>
            <div className="fld"><label className="f" htmlFor="h-contact">Email or Telegram</label><input id="h-contact" maxLength={200} value={f.contact} onChange={set('contact')} {...bad('contact')} />{err('contact')}</div>
            <div className="fld"><label className="f" htmlFor="h-about">What have you researched or taught? (optional)</label><p className="help" id="h-about-h">One or two sentences are enough.</p><textarea id="h-about" aria-describedby="h-about-h" maxLength={2000} value={f.about} onChange={set('about')} /></div>
            <div className="vh" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label></div>
            <label className="ch"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} aria-invalid={!!errors.consent} aria-describedby={errors.consent ? 'h-consent-e' : undefined} />
              <span>I’m 16 or older, or my parent or guardian agrees that I send this. <a href={`${HUB_URL}/privacy`} target="_blank" rel="noopener noreferrer">How we use your details</a></span></label>
            {err('consent')}
            {errors.form && <p className="err" role="alert">{errors.form}</p>}
            <div className="bs"><button className="b" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button></div>
          </form>
        )}
      </Row>
    </Paper>
  );
}
