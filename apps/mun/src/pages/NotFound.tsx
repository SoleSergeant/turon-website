import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowLeft } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

const NotFound = () => (
  <div className="flex min-h-screen flex-col bg-white">
    {/* A single-page app can't send a real 404 status, so tell search engines not to index this page */}
    <Helmet>
      <title>Page not found · TuronMUN</title>
      <meta name="robots" content="noindex" />
    </Helmet>
    <Navbar />
    <main className="flex min-h-[70vh] flex-grow items-center justify-center px-4 pb-20 pt-32 text-center">
      <div className="max-w-lg">
        <h1 className="mb-4 font-display text-3xl font-bold text-diplomatic-900 sm:text-4xl">This page doesn’t exist</h1>
        <p className="mb-8 text-neutral-600">The link may be old or mistyped.</p>
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-diplomatic-600 px-5 font-medium text-white transition-colors hover:bg-diplomatic-700">
          <ArrowLeft size={16} aria-hidden /> Go to the TuronMUN homepage
        </Link>
      </div>
    </main>
    <Footer />
  </div>
);

export default NotFound;
