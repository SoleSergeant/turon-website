import { Loader2 } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

/** An application page that is still loading, or couldn't: never "not open" because of a bad connection. */
export default function FormLoadState({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
      <Navbar />
      <main className="flex-grow pt-28 pb-12 flex items-center justify-center px-6">
        {failed ? (
          <div role="alert" className="max-w-md text-center">
            <h1 className="mb-3 text-2xl font-bold text-diplomatic-900">The form could not load</h1>
            <p className="mb-6 text-neutral-600">Check your internet connection. Answers you already typed are saved in this browser.</p>
            <button type="button" onClick={onRetry} className="btn-primary min-h-[44px]">Try again</button>
          </div>
        ) : <Loader2 aria-label="Loading the form" className="h-8 w-8 animate-spin text-diplomatic-600" />}
      </main>
      <Footer />
    </div>
  );
}
