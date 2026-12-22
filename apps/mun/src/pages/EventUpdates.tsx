import { Helmet } from 'react-helmet-async';
import PageLayout from '@/components/layout/PageLayout';
import { CustomButton } from '@/components/ui/custom-button';
import { useContent, useFill } from '@/content/store';
import { sortUpdates, updateDate } from '@/lib/updates';

/** Dated news, newest first. With nothing to say yet it says so, and stays out of the menu (NavLinks). */
export default function EventUpdates() {
  const text = useContent('pages');
  const { telegram_url } = useContent('general');
  const fill = useFill();
  const items = sortUpdates(text.updates_items ?? []);

  return (
    <PageLayout>
      {items.length === 0 && <Helmet><meta name="robots" content="noindex" /></Helmet>}
      <div className="bg-white pb-20 pt-32 md:pt-36">
        <div className="container mx-auto max-w-3xl px-4">
          <h1 className="font-display text-4xl font-bold text-diplomatic-900 md:text-5xl">{text.updates_title}</h1>
          {items.length === 0 ? (
            <div className="mt-8 border-l-4 border-gold-400 pl-5">
              <h2 className="text-xl font-semibold text-diplomatic-900">{fill(text.updates_empty_title)}</h2>
              <p className="mt-2 text-lg text-neutral-700">{fill(text.updates_empty_text)}</p>
            </div>
          ) : (
            <ol className="mt-8 divide-y divide-neutral-200 border-y border-neutral-200">
              {items.map(u => (
                <li key={`${u.date}-${u.title}`} className="grid gap-1 py-6 sm:grid-cols-[9rem_1fr] sm:gap-6">
                  <time dateTime={u.date} className="text-sm font-medium text-neutral-600 sm:pt-1">{updateDate(u.date)}</time>
                  <div>
                    <h2 className="text-xl font-semibold text-diplomatic-900">{fill(u.title)}</h2>
                    {u.text && <p className="mt-1 whitespace-pre-line text-neutral-700">{fill(u.text)}</p>}
                    {u.url && <a href={u.url} className="mt-2 inline-flex min-h-[44px] items-center font-medium text-diplomatic-600 underline underline-offset-4">Read more</a>}
                  </div>
                </li>
              ))}
            </ol>
          )}
          <CustomButton to={telegram_url} external size="lg" className="mt-8">Follow on Telegram</CustomButton>
        </div>
      </div>
    </PageLayout>
  );
}
