import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mail, RotateCcw, Save } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { buildEmail, hasButton, loadEmailTexts, sendEmails, type EmailTexts } from '@/lib/email';
import { EMAILS, emailDef, emailTextProblem, fillWords, LIMITS, type EmailId, type EmailText } from '@/lib/emailTexts';
import { plainError } from '@/lib/plainError';

const GROUPS = [...new Set(EMAILS.map(e => e.group))].map(group => ({ group, emails: EMAILS.filter(e => e.group === group) }));
const words = (id: EmailId, texts: EmailTexts): EmailText => {
  const { subject, body, button } = texts[id] ?? emailDef(id);
  return { subject, body, button };
};
const same = (a: EmailText, b: EmailText) => a.subject === b.subject && a.body === b.body && a.button === b.button;
const errorText = (e: unknown) => (e as { message?: string })?.message ?? String(e);
const table = () => (supabase as any).from('email_texts');
const input = 'mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-panel-500 focus:ring-2 focus:ring-panel-500';

/** Admin → Website text → Emails (Owners): the subject, message and button of every email the panel sends. */
export default function AdminEmails() {
  const { toast } = useToast();
  const [texts, setTexts] = useState<EmailTexts | null>(null);
  const [failed, setFailed] = useState('');
  const [id, setId] = useState<EmailId>(EMAILS[0].id);
  const [draft, setDraft] = useState<EmailText>(words(EMAILS[0].id, {}));
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const field = useRef<{ key: 'subject' | 'body'; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);

  const def = emailDef(id);
  const dirty = !!texts && !same(draft, words(id, texts));
  const problem = emailTextProblem(def, draft);
  useUnsavedChanges(dirty);

  const load = async () => {
    setFailed('');
    try { const t = await loadEmailTexts(); setTexts(t); setDraft(words(id, t)); } catch (e) { setFailed(plainError(errorText(e).replace(' Nothing was sent.', ''))); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (next: EmailId) => {
    if (next === id) return;
    if (dirty && !(await confirmAction('You have unsaved changes in this email. Discard them?', { title: 'Unsaved changes', confirmLabel: 'Discard changes', danger: true }))) return;
    field.current = null;
    setId(next); setDraft(words(next, texts ?? {}));
  };

  const samples = useMemo(() => Object.fromEntries(def.words.map(w => [w.word, w.sample])) as { name: string }, [def]);
  const preview = useMemo(() => buildEmail(id, '', samples, { [id]: draft }), [id, samples, draft]);

  /** Puts {word} where the cursor was, or at the end of the message. */
  const insert = (word: string) => {
    const key = field.current?.key ?? 'body', el = field.current?.el;
    const at = el?.selectionStart ?? draft[key].length, to = el?.selectionEnd ?? at;
    const next = `${draft[key].slice(0, at)}{${word}}${draft[key].slice(to)}`;
    setDraft({ ...draft, [key]: next });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + word.length + 2, at + word.length + 2); });
  };

  const save = async () => {
    if (problem) return;
    setBusy('save');
    const { data, error } = await table().upsert({ id, ...draft }).select('subject, body, button').single();
    setBusy(null);
    if (error) { toast({ title: 'Could not save', description: error.message, variant: 'destructive' }); return; }
    setTexts(t => ({ ...t, [id]: data as EmailText }));
    setDraft(data as EmailText);
    toast({ title: 'Saved', description: 'The next email of this kind uses this text.' });
  };

  const reset = async () => {
    if (!(await confirmAction('Go back to the original text of this email? Your version will be lost.', { title: 'Use the original text', confirmLabel: 'Use the original', danger: true }))) return;
    const { data, error } = await table().delete().eq('id', id).select('id');
    if (error || !data?.length) { toast({ title: 'Could not reset', description: error?.message ?? 'Nothing was changed.', variant: 'destructive' }); return; }
    const next = { ...texts }; delete next[id];
    setTexts(next); setDraft(words(id, next));
    toast({ title: 'Back to the original text' });
  };

  const sendTest = async () => {
    setBusy('test');
    try {
      const me = (await supabase.auth.getUser()).data.user?.email;
      if (!me) throw new Error('Sign in again first.');
      const m = buildEmail(id, me, samples, { [id]: draft });
      await sendEmails([{ ...m, subject: `[Test] ${m.subject}` }], 'custom');
      toast({ title: 'Test sent', description: `To ${me}, with example details.` });
    } catch (e) { toast({ title: 'Test not sent', description: errorText(e), variant: 'destructive' }); } finally { setBusy(null); }
  };

  const edited = (e: EmailId) => !!texts?.[e];
  const track = (key: 'subject' | 'body') => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { field.current = { key, el: e.currentTarget }; };

  return (
    <AdminLayout title="Emails">
      {failed ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {failed} <button type="button" onClick={load} className="ml-2 font-semibold underline">Try again</button>
        </div>
      ) : !texts ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div> : (
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="lg:hidden">
            <label htmlFor="email-pick" className="block text-sm font-semibold text-gray-900">Email</label>
            <select id="email-pick" value={id} onChange={e => choose(e.target.value as EmailId)} className={`${input} min-h-[44px] bg-white`}>
              {GROUPS.map(g => <optgroup key={g.group} label={g.group}>{g.emails.map(e => <option key={e.id} value={e.id}>{e.label}{edited(e.id) ? ' (edited)' : ''}</option>)}</optgroup>)}
            </select>
          </div>
          <nav aria-label="Emails" className="hidden w-56 shrink-0 space-y-4 self-start rounded-lg border bg-white p-3 shadow-sm lg:block">
            {GROUPS.map(g => (
              <div key={g.group}>
                <p className="px-2 pb-1 text-sm font-semibold text-gray-900">{g.group}</p>
                <ul className="space-y-0.5">
                  {g.emails.map(e => (
                    <li key={e.id}>
                      <button type="button" onClick={() => choose(e.id)} aria-current={e.id === id ? 'true' : undefined}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm ${e.id === id ? 'bg-panel-50 font-medium text-panel-800' : 'text-gray-700 hover:bg-gray-50'}`}>
                        {e.label}{edited(e.id) && <span className="text-xs text-green-700">Edited</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="grid min-w-0 flex-1 items-start gap-6 xl:grid-cols-2">
            <section aria-label="Text" className="min-w-0 space-y-4 rounded-lg border bg-white p-5 shadow-sm">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{def.group}: {def.label}</h2>
                <p className="mt-1 text-sm text-gray-600">Sent from {def.sentFrom}.</p>
              </div>
              <div>
                <label htmlFor="email-subject" className="block text-sm font-semibold text-gray-900">Subject</label>
                <input id="email-subject" value={draft.subject} maxLength={LIMITS.subject} onFocus={track('subject')} onChange={e => setDraft({ ...draft, subject: e.target.value })} className={input} />
              </div>
              <div>
                <label htmlFor="email-body" className="block text-sm font-semibold text-gray-900">Message and sign-off</label>
                <textarea id="email-body" rows={14} value={draft.body} onFocus={track('body')} onChange={e => setDraft({ ...draft, body: e.target.value })} className={`${input} leading-relaxed`} />
                <p className="mt-1 text-xs text-gray-600">An empty line starts a new paragraph.</p>
              </div>
              {hasButton(id) && (
                <div>
                  <label htmlFor="email-button" className="block text-sm font-semibold text-gray-900">Button</label>
                  <input id="email-button" value={draft.button} maxLength={LIMITS.button} onChange={e => setDraft({ ...draft, button: e.target.value })} className={input} />
                  <p className="mt-1 text-xs text-gray-600">Leave empty for no button. It always opens the person's own page.</p>
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-gray-900">Words filled in for each person</p>
                <ul className="mt-2 space-y-1.5">
                  {def.words.map(w => (
                    <li key={w.word} className="flex items-center gap-2 text-sm text-gray-600">
                      <button type="button" onClick={() => insert(w.word)} aria-label={`Insert {${w.word}}`} className="shrink-0 rounded-md border border-gray-300 px-2 py-1 font-mono text-xs text-panel-700 hover:bg-gray-50">{`{${w.word}}`}</button>
                      {w.means}
                    </li>
                  ))}
                </ul>
              </div>
              {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <button type="button" onClick={save} disabled={!dirty || !!problem || !!busy} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-panel-600 px-4 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-40">
                  {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
                </button>
                <button type="button" onClick={sendTest} disabled={!!problem || !!busy} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40">
                  {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Send me a test
                </button>
                {edited(id) && (
                  <button type="button" onClick={reset} disabled={!!busy} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-gray-300 px-4 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40">
                    <RotateCcw className="h-4 w-4" /> Use the original text
                  </button>
                )}
                {dirty && <span className="text-sm text-gray-600">Not saved yet</span>}
              </div>
            </section>

            <section aria-label="Preview" className="min-w-0 rounded-lg border bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">Preview</h2>
              <p className="mt-1 text-sm text-gray-600">With example details.</p>
              <p className="mt-3 break-words text-sm text-gray-900"><span className="text-gray-600">Subject:</span> {fillWords(draft.subject, samples)}</p>
              <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="mt-3 h-[560px] w-full rounded-lg border border-gray-200" />
            </section>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
