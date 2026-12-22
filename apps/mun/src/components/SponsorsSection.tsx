import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Handshake } from 'lucide-react';
import { CustomButton } from './ui/custom-button';
import { useContent, useFill, rich } from '@/content/store';

type Sponsor = { name: string; src: string; url?: string };

const MARQUEE_DURATION_S = 40;
const SLIDE_GAP_PX = 20;

const SponsorsSection = () => {
  const text = useContent('sponsors');
  const fill = useFill();
  const [paused, setPaused] = useState(false);
  const sponsorLogos: Sponsor[] = text.logos
    .filter(l => l.image)
    .map(l => ({ name: l.name, src: l.image, url: l.url || undefined }));
  const loaded = true;

  const hasSponsors = sponsorLogos.length > 0;
  const marqueeItems = [...sponsorLogos, ...sponsorLogos];
  return (
    <section className="relative py-16 sm:py-20 lg:py-24 bg-gradient-to-b from-diplomatic-900 via-diplomatic-950 to-black overflow-hidden">
      <div className="absolute inset-0 opacity-30 blur-3xl bg-[radial-gradient(circle_at_top,_rgba(255,215,141,0.3),_transparent_60%)] pointer-events-none" />

      <div className="container relative z-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto text-center">
          <motion.h2 
            className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold text-white mb-6"
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.1 }}
          >
            {rich(fill(text.heading), 'text-gradient-gold')}
          </motion.h2>

          <motion.p 
            className="text-white/75 text-base sm:text-lg leading-relaxed mb-10"
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 0.15 }}
          >
            {fill(text.intro)}
          </motion.p>
        </div>

        {hasSponsors ? (
          <div
            className="max-w-6xl mx-auto select-none"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            <style>{`@keyframes marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }`}</style>
            <div className="overflow-hidden">
              <div
                className="flex items-stretch"
                style={{ gap: `${SLIDE_GAP_PX}px`, animation: `marquee ${MARQUEE_DURATION_S}s linear infinite`, animationPlayState: paused ? 'paused' : 'running' }}
              >
                {marqueeItems.map((logo, idx) => {
                  const Tile = (logo.url ? motion.a : motion.div) as typeof motion.a;
                  return (
                  <div
                    key={`${logo.name}-${idx}`}
                    // The list is drawn twice for the endless scroll: hide the copy from screen readers
                    aria-hidden={idx >= sponsorLogos.length || undefined}
                    className="min-w-0 flex-[0_0_70%] sm:flex-[0_0_40%] md:flex-[0_0_28%] lg:flex-[0_0_20%]"
                  >
                    <Tile
                      {...(logo.url ? { href: logo.url, target: '_blank', rel: 'noreferrer' } : {})}
                      className="group block"
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.35 }}
                    >
                      {/* White tiles so every logo (light or dark) reads the same on the navy section */}
                      <div className="relative flex h-28 items-center justify-center rounded-2xl bg-white p-5 shadow-lg shadow-black/30 transition-all will-change-transform sm:h-32">
                        <motion.div
                          whileHover={{ scale: 1.03 }}
                          className="w-full h-full flex items-center justify-center"
                        >
                          <img
                            src={logo.src}
                            alt={logo.name}
                            loading="lazy"
                            className="h-full w-full object-contain"
                          />
                        </motion.div>
                      </div>
                      <p className="mt-3 text-center text-sm font-medium leading-snug text-white/80 group-hover:text-white">
                        {logo.name}
                      </p>
                    </Tile>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : loaded ? (
          /* No sponsors yet — show a tasteful placeholder */
          <motion.div
            className="max-w-xl mx-auto text-center py-10"
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
          >
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-white/5 border border-white/10 mb-4">
              <Handshake className="w-7 h-7 text-gold-300/60" />
            </div>
            <p className="text-white/40 text-sm">
              {fill(text.empty_text)}
            </p>
          </motion.div>
        ) : null}

        <motion.div
          className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-4 text-white/80"
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.2 }}
        >
          <div className="text-center sm:text-left max-w-xl">
            <p className="text-sm uppercase tracking-[0.2em] text-gold-300 mb-1">{text.cta_eyebrow}</p>
            <p className="text-base sm:text-lg text-white/80">
              {fill(text.cta_text)}
            </p>
          </div>

          <CustomButton 
            to={text.cta_url || '/contact'}
            variant="accent"
            size="lg"
            className="group shadow-lg shadow-gold-400/30"
          >
            {text.cta_button}
            <ArrowRight className="ml-2 transition-transform group-hover:translate-x-1" size={18} />
          </CustomButton>
        </motion.div>
      </div>
    </section>
  );
};

export default SponsorsSection;

