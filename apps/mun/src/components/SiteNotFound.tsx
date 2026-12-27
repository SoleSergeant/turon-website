import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { TeamMark } from '@/components/team/TeamShell';

const UNBOUNDED = 'Unbounded:wght@700';
const SITES = {
  debate: { name: 'Turon Debate', font: 'Archivo:wdth,wght@100..125,600..900', logo: <img src="/debate/podium.svg" alt="" width={502} height={671} className="h-14 w-auto" />, heading: 'font-debate font-extrabold tracking-tight text-debate-blue', button: 'bg-debate-maroon hover:opacity-90 focus-visible:outline-debate-maroon' },
  vibe: { name: 'Vibe Turon', font: UNBOUNDED, logo: <img src="/vibe/mark.svg" alt="" width={107} height={107} className="h-14 w-14" />, heading: 'font-vibe font-bold tracking-[-0.02em] text-vibe-navy', button: 'bg-vibe-navy hover:bg-vibe-navy-800 focus-visible:outline-vibe-navy' },
  team: { name: 'Turon team', font: UNBOUNDED, logo: <TeamMark className="h-14 w-14 text-[#013399]" />, heading: 'font-vibe font-bold tracking-[-0.02em] text-[#0D1E4A]', button: 'bg-[#013399] hover:bg-[#001644] focus-visible:outline-[#013399]' },
};

/**
 * "Page not found" for the project sites: their own logo, letters and colours, a link
 * home, and noindex (a single-page app can't send a 404 status).
 */
export default function SiteNotFound({ site }: { site: keyof typeof SITES }) {
  const s = SITES[site];
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-white px-4 text-center font-sans">
      <Helmet>
        <title>{`Page not found · ${s.name}`}</title>
        <meta name="robots" content="noindex" />
        <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?family=${s.font}&display=swap`} />
      </Helmet>
      {s.logo}
      <p className="mt-3 font-semibold text-neutral-700">{s.name}</p>
      <h1 className={`mt-6 text-3xl leading-tight sm:text-4xl ${s.heading}`}>This page doesn’t exist</h1>
      <p className="mt-3 max-w-md text-neutral-600">The link may be old or mistyped.</p>
      <Link
        to="/"
        className={`mt-8 inline-flex min-h-11 items-center rounded-lg px-6 font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${s.button}`}
      >
        Go to the {s.name} homepage
      </Link>
    </main>
  );
}
