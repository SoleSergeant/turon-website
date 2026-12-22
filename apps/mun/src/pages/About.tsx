import PageLayout from '@/components/layout/PageLayout';
import ApplyButton from '@/components/ApplyButton';
import { CustomButton } from '@/components/ui/custom-button';
import { Link } from 'react-router-dom';
import { useContent } from '@/content/store';
import { TEAM_URL } from '@/lib/domains';

/** Three parts: how it started, what it adds up to, who runs it. */
export default function About() {
  const text = useContent('about_page');
  return (
    <PageLayout>
      <div className="bg-white">
        <section className="container mx-auto max-w-5xl px-4 pb-14 pt-32 md:pb-20 md:pt-36">
          <h1 className="font-display text-4xl font-bold text-diplomatic-900 md:text-5xl">{text.title}</h1>
          <p className="mt-5 max-w-[65ch] text-lg leading-relaxed text-neutral-800">{text.intro}</p>
          {text.photo && (
            <img src={text.photo} alt={text.photo_alt} width={1280} height={960} fetchPriority="high" decoding="async"
              className="mt-8 aspect-[4/3] w-full rounded-xl bg-neutral-100 object-cover md:aspect-[16/9]" />
          )}
          <p className="mt-8 max-w-[65ch] text-lg leading-relaxed text-neutral-700">{text.mission_statement}</p>
        </section>

        <section className="bg-diplomatic-600 text-white" aria-labelledby="about-numbers">
          <div className="container mx-auto max-w-5xl px-4 py-14 md:py-20">
            <h2 id="about-numbers" className="font-display text-3xl font-bold">{text.numbers_title}</h2>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
              {text.numbers.map(n => (
                <div key={n.label} className="flex flex-col-reverse justify-end">
                  <dt className="mt-1 text-white/85">{n.label}</dt>
                  <dd className="font-display text-5xl font-bold tabular-nums text-gold-400">{n.value}</dd>
                </div>
              ))}
            </dl>
            {text.awards.length > 0 && (
              <ul className="mt-10 space-y-1 border-t border-white/25 pt-6 text-white/90">
                {text.awards.map(a => <li key={a}>{a}</li>)}
              </ul>
            )}
            <Link to="/past-conferences" className="mt-6 inline-flex min-h-[44px] items-center font-semibold underline decoration-gold-400 decoration-2 underline-offset-4 hover:text-gold-300">{text.seasons_link}</Link>
          </div>
        </section>

        <section className="container mx-auto max-w-5xl px-4 py-14 md:py-20">
          <h2 className="font-display text-3xl font-bold text-diplomatic-900">{text.people_title}</h2>
          <p className="mt-4 max-w-[65ch] text-lg leading-relaxed text-neutral-700">{text.people_text}</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <CustomButton size="lg" to={TEAM_URL} external>{text.people_button}</CustomButton>
            <ApplyButton size="lg" variant="outline" label={text.primary_button} />
          </div>
        </section>
      </div>
    </PageLayout>
  );
}
