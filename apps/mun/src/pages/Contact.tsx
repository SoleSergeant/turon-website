import { useEffect, useId, useRef } from 'react';
import { Send, Mail, Instagram } from 'lucide-react';
import PageLayout from '@/components/layout/PageLayout';
import { CustomButton } from '@/components/ui/custom-button';
import { useContactForm, type ContactField } from '@/hooks/useContactForm';
import { useContent } from '@/content/store';

const handle = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');

/** Telegram first, then email and Instagram, then the form and three answers. */
export default function Contact() {
  const text = useContent('contact');
  const general = useContent('general');
  const { formData, problems, isSubmitting, sent, handleChange, handleSubmit, writeAnother } = useContactForm();
  const base = useId();
  // On a phone the form is long: without this the screen stays at the footer after sending.
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sent) return;
    done.current?.focus({ preventScroll: true });
    done.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [sent]);

  const field = (name: ContactField, label: string, opts: { type?: string; auto?: string; rows?: number } = {}) => {
    const id = `${base}-${name}`;
    const problem = problems[name];
    const shared = {
      id, name, value: formData[name], onChange: handleChange, required: true, 'aria-invalid': !!problem,
      'aria-describedby': problem ? `${id}-problem` : undefined,
      className: `w-full rounded-lg border bg-white px-4 py-3 text-base focus:border-transparent focus:outline-none focus:ring-2 focus:ring-diplomatic-500 ${problem ? 'border-red-600' : 'border-neutral-300'}`,
    };
    return (
      <div>
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-neutral-800">{label}</label>
        {opts.rows ? <textarea {...shared} rows={opts.rows} maxLength={5000} /> : <input {...shared} type={opts.type ?? 'text'} autoComplete={opts.auto} />}
        {problem && <p id={`${id}-problem`} className="mt-1 text-sm font-medium text-red-700">{problem}</p>}
      </div>
    );
  };

  return (
    <PageLayout>
      <div className="bg-white">
        <div className="container mx-auto grid max-w-5xl gap-12 px-4 pb-20 pt-32 md:pt-36 lg:grid-cols-2 lg:gap-16">
          <div>
            <h1 className="font-display text-4xl font-bold text-diplomatic-900 md:text-5xl">{text.title}</h1>
            <p className="mt-4 text-lg text-neutral-700">{text.intro}</p>
            <CustomButton to={general.telegram_url} external size="lg" className="mt-6 w-full sm:w-auto"><Send aria-hidden /> Write on Telegram</CustomButton>
            <ul className="mt-6 divide-y divide-neutral-200 border-y border-neutral-200">
              <li>
                <a href={`mailto:${general.contact_email}`} className="flex min-h-[56px] items-center gap-3 font-medium text-diplomatic-700 hover:underline">
                  <Mail className="h-5 w-5 shrink-0" aria-hidden /> {general.contact_email}
                </a>
              </li>
              <li>
                <a href={general.instagram_url} target="_blank" rel="noopener noreferrer" className="flex min-h-[56px] items-center gap-3 font-medium text-diplomatic-700 hover:underline">
                  <Instagram className="h-5 w-5 shrink-0" aria-hidden /> {handle(general.instagram_url)}
                </a>
              </li>
            </ul>

            <h2 className="mt-12 font-display text-2xl font-semibold text-diplomatic-900">{text.faq_title}</h2>
            <dl className="mt-4 space-y-5">
              {text.faq.map(q => (
                <div key={q.question}>
                  <dt className="font-semibold text-neutral-900">{q.question}</dt>
                  <dd className="mt-1 text-neutral-700">{q.answer}</dd>
                </div>
              ))}
            </dl>
          </div>

          <section aria-labelledby={`${base}-form`} className="self-start rounded-xl border border-neutral-200 bg-diplomatic-50 p-5 sm:p-8">
            {sent ? (
              <div role="status" ref={done} tabIndex={-1} className="focus:outline-none">
                <h2 id={`${base}-form`} className="font-display text-2xl font-semibold text-diplomatic-900">We have your message</h2>
                <p className="mt-2 text-neutral-700">We will answer at the email address you gave.</p>
                <CustomButton type="button" variant="outline" className="mt-5" onClick={writeAnother}>Write another message</CustomButton>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <div>
                  <h2 id={`${base}-form`} className="font-display text-2xl font-semibold text-diplomatic-900">{text.form_title}</h2>
                  <p className="mt-1 text-neutral-700">{text.form_intro}</p>
                </div>
                {field('fullName', 'Your name', { auto: 'name' })}
                {field('email', 'Email', { type: 'email', auto: 'email' })}
                {field('subject', 'Subject')}
                {field('message', 'Message', { rows: 5 })}
                {/* Only bots fill this in: people never see it and can't tab to it. */}
                <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden">
                  <label>Leave this empty<input type="text" name="website" tabIndex={-1} autoComplete="off" value={formData.website} onChange={handleChange} /></label>
                </div>
                <CustomButton type="submit" size="lg" disabled={isSubmitting} className="w-full">{isSubmitting ? 'Sending…' : 'Send message'}</CustomButton>
              </form>
            )}
          </section>
        </div>
      </div>
    </PageLayout>
  );
}
