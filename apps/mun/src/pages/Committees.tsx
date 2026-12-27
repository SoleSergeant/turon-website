import React, { useEffect } from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import CommitteeCard from '../components/CommitteeCard';
import { motion } from 'framer-motion';
import { Globe, FileBarChart, Landmark, Shield } from 'lucide-react';
import ApplyButton from '@/components/ApplyButton';
import { useFormSettings } from '@/hooks/useFormSettings';
import { useCommittees } from '../hooks/useCommittees';
import { useContent, useFill, rich } from '@/content/store';
import LoadFailed from '@/components/LoadFailed';

const Committees = () => {
  const text = useContent('pages');
  const fill = useFill();
  const { committees, loading, failed, refresh } = useCommittees();
  const { isEffectivelyClosed, loading: formLoading, failed: formFailed } = useFormSettings('delegate');
  const unknown = formLoading || formFailed; // say nothing about open or closed until we know
  const closed = !unknown && isEffectivelyClosed;
  
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
      <Navbar />
      <main className="flex-grow pt-20">
        <div className="relative overflow-hidden py-16 md:py-24">
          <div className="absolute -top-24 -right-24 w-80 h-80 bg-diplomatic-100 rounded-full opacity-20 blur-3xl"></div>
          <div className="absolute -bottom-32 -left-32 w-96 h-96 bg-gold-100 rounded-full opacity-20 blur-3xl"></div>
          
          <div className="container">
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="mb-12 text-center"
            >
              <span className="inline-block px-3 py-1 bg-gold-100 text-gold-700 rounded-full text-sm font-medium mb-3">{fill(text.committees_badge)}</span>
              <h1 className="text-4xl md:text-5xl font-display font-bold text-diplomatic-900 mb-6">
                {text.committees_title}
              </h1>
              <p className="text-lg text-neutral-600 max-w-2xl mx-auto">
                {fill(text.committees_intro)}
              </p>
            </motion.div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-8 mb-16">
              {loading && Array.from({ length: 4 }, (_, i) => <div key={i} className="h-72 animate-pulse rounded-xl border border-neutral-100 bg-white shadow-elegant" />)}
              {failed && <LoadFailed what="the committees" onRetry={refresh} className="md:col-span-2" />}
              {!loading && !failed && committees.length === 0 && (
                <p className="rounded-xl border border-diplomatic-100 bg-white p-8 text-center text-neutral-600 md:col-span-2">The committees for the next conference will be announced here.</p>
              )}
              {!failed && committees.map((committee, index) => {
                // Map icon based on abbreviation
                const getIcon = (abbr?: string) => {
                  switch (abbr) {
                    case 'UNGA': return Globe;
                    case 'WTO': return FileBarChart;
                    case 'ECOSOC': return Landmark;
                    case 'HRC': return Shield;
                    default: return Globe;
                  }
                };

                // Center the last card when there's an odd total (lone card on the last row)
                const isLastOdd = index === committees.length - 1 && committees.length % 2 !== 0;

                return (
                  <motion.div
                    key={committee.id}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: index * 0.05 }}
                    className={`committee-detail-card h-full ${isLastOdd ? 'md:col-span-2 md:justify-self-center md:w-1/2' : ''}`}
                  >
                    <CommitteeCard
                      name={committee.name}
                      abbreviation={committee.abbreviation || ''}
                      description={committee.description}
                      topics={committee.topics}
                      imageUrl={committee.imageUrl}
                      icon={getIcon(committee.abbreviation)}
                      chairs={committee.chairs}
                      headingLevel="h2"
                    />
                  </motion.div>
                );
              })}
            </div>
            
            <motion.div
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3, delay: 0.2 }}
              className={`mx-auto max-w-3xl rounded-2xl border border-diplomatic-100 bg-white p-8 text-center ${unknown ? 'invisible' : ''}`}
            >
              <h2 className="text-2xl font-display font-semibold mb-4">{closed ? text.committees_closed_title : text.committees_cta_title}</h2>
              <p className="mb-6 text-neutral-600">
                {fill(closed ? text.committees_closed_text : text.committees_cta_text)}
              </p>
<ApplyButton size="lg" label={text.committees_cta_button} />
            </motion.div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Committees;
