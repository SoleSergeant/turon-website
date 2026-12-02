import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

/**
 * "Page not found" for the project sites (Turon Debate, Vibe Turon): their own
 * name and colours, a link home, and noindex (a single-page app can't send a 404 status).
 */
export default function SiteNotFound({ name, buttonClass }: { name: string; buttonClass: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-white px-4 text-center">
      <Helmet>
        <title>{`Page not found · ${name}`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <p className="text-sm font-semibold text-neutral-500">{name}</p>
      <h1 className="mt-2 text-3xl font-bold text-neutral-900 sm:text-4xl">This page doesn't exist</h1>
      <p className="mt-3 max-w-md text-neutral-600">The link may be old or mistyped.</p>
      <Link
        to="/"
        className={`mt-8 inline-flex min-h-11 items-center rounded-lg px-6 font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${buttonClass}`}
      >
        Go to the {name} homepage
      </Link>
    </main>
  );
}
