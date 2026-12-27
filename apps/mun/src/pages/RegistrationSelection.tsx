import { tashkentDate } from '@/lib/tashkentTime';
import * as React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Users, Shield, Eye, Bell, Calendar, ArrowRight, Send, Clock, ExternalLink } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import CountdownMini from '../components/CountdownMini';
import { useFormSettings } from '@/hooks/useFormSettings';
import { useContent, useFill, rich } from '@/content/store';
import LoadFailed from '@/components/LoadFailed';

const RegistrationSelection = () => {
  const general = useContent('general');
  const text = useContent('registration');
  const fill = useFill();
  const { settings: delegateSettings, isEffectivelyClosed: delegateClosed, loading: delegateLoading, notOpenYet: delegateNotOpenYet, failed: delegateFailed, refresh: refreshDelegate } = useFormSettings('delegate');
  const { settings: chairSettings, isEffectivelyClosed: chairClosed, loading: chairLoading, failed: chairFailed, refresh: refreshChair } = useFormSettings('chair');

  const loading = delegateLoading || chairLoading;
  const failed = !loading && (delegateFailed || chairFailed);
  const known = !loading && !failed; // say nothing about open or closed until we know
  const allClosed = delegateClosed && chairClosed;

  // Countdown: prefer the "opens in" countdown when a future opens_at is set,
  // otherwise show "closes in" while the form is open and a deadline is set.
  const now = Date.now();
  const deadline = delegateSettings?.deadline ? new Date(delegateSettings.deadline) : null;
  const opensAt = delegateSettings?.opens_at ? new Date(delegateSettings.opens_at) : null;
  let countdown: { target: Date; label: string; accent: 'gold' | 'emerald' | 'amber' } | null = null;
  if (delegateNotOpenYet && opensAt) {
    countdown = { target: opensAt, label: 'Applications open in', accent: 'emerald' };
  } else if (!delegateClosed && deadline && deadline.getTime() > now) {
    countdown = { target: deadline, label: 'Applications close in', accent: 'amber' };
  }

  return (
    <div className="page-transition-container min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-grow pt-20">
        <div className="relative overflow-hidden py-16 md:py-24 bg-gradient-to-br from-diplomatic-900 via-diplomatic-800 to-diplomatic-700 min-h-screen">
          <div className="relative container mx-auto px-4 h-full flex items-center justify-center">
            <div className="w-full max-w-4xl">
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="text-center mb-10"
              >
                {/* Status badge */}
                <span className={`${known ? '' : 'invisible '}inline-block mb-5 px-4 py-1.5 rounded-full bg-gold-500/20 border border-gold-400/30 text-gold-300 text-sm font-semibold tracking-wide uppercase`}>
                  {allClosed
                      ? fill(text.badge_closed)
                      : fill(text.badge_open)}
                </span>
                <h1 className="text-4xl md:text-6xl font-display font-bold text-white mb-4">
                  {fill(text.title)}
                </h1>
                <p className={`text-white/85 text-lg max-w-xl mx-auto ${known ? '' : 'invisible'}`}>
                  {fill(allClosed ? text.intro_closed : text.intro_open)}
                </p>
              </motion.div>

              {/* Open/Close countdown */}
              {!loading && countdown && (
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.05 }}
                  className="flex justify-center mb-10"
                >
                  <CountdownMini targetDate={countdown.target} label={countdown.label} accent={countdown.accent} />
                </motion.div>
              )}

              {failed && (
                <LoadFailed what="the application dates" className="mx-auto mb-10 max-w-xl" onRetry={() => { refreshDelegate(); refreshChair(); }} />
              )}

              {/* Role cards */}
              <div className={`grid grid-cols-1 ${text.observer_enabled ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-6 max-w-4xl mx-auto mb-10`}>
                {/* Delegate */}
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.1 }}
                  className={`relative flex flex-col items-start backdrop-blur-lg bg-white/5 border rounded-3xl p-8 transition-all ${
                    !delegateClosed
                      ? 'border-white/30 hover:bg-white/10 hover:border-white/40'
                      : 'border-white/10 select-none'
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-6">
                    <Users className={`w-7 h-7 ${!delegateClosed ? 'text-white' : 'text-white/60'}`} />
                  </div>
                  <h2 className="text-2xl font-bold text-white mb-2">Delegate</h2>
                  <p className="text-white/80 text-sm mb-5 flex-1">
                    {fill(text.delegate_description)}
                  </p>

                  {!known ? (
                    <div className={`h-7 w-24 rounded-full bg-white/10 ${loading ? 'animate-pulse' : 'invisible'}`} />
                  ) : delegateClosed ? (
                    <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-white text-xs font-semibold">
                      <Bell className="w-3 h-3" /> Not open yet
                    </span>
                  ) : (
                    <div className="space-y-2">
                      {delegateSettings?.deadline && (
                        <p className="text-white/75 text-xs flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Deadline: {tashkentDate(delegateSettings.deadline)}
                        </p>
                      )}
                      <Link
                        to="/register/delegate"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-diplomatic-900 text-sm font-bold hover:bg-white/90 transition-colors"
                      >
                        Apply Now <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  )}
                </motion.div>

                {/* Chair */}
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.2 }}
                  className={`relative flex flex-col items-start backdrop-blur-lg bg-white/5 border rounded-3xl p-8 transition-all ${
                    !chairClosed
                      ? 'border-white/30 hover:bg-white/10 hover:border-white/40'
                      : 'border-white/10 select-none'
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-6">
                    <Shield className={`w-7 h-7 ${!chairClosed ? 'text-white' : 'text-white/60'}`} />
                  </div>
                  <h2 className="text-2xl font-bold text-white mb-2">Chair</h2>
                  <p className="text-white/80 text-sm mb-5 flex-1">
                    {fill(text.chair_description)}
                  </p>

                  {!known ? (
                    <div className={`h-7 w-24 rounded-full bg-white/10 ${loading ? 'animate-pulse' : 'invisible'}`} />
                  ) : chairClosed ? (
                    <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-white text-xs font-semibold">
                      <Bell className="w-3 h-3" /> Not open yet
                    </span>
                  ) : (
                    <div className="space-y-2">
                      {chairSettings?.deadline && (
                        <p className="text-white/75 text-xs flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Deadline: {tashkentDate(chairSettings.deadline)}
                        </p>
                      )}
                      <Link
                        to="/register/chair"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-diplomatic-900 text-sm font-bold hover:bg-white/90 transition-colors"
                      >
                        Apply Now <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  )}
                </motion.div>

                {/* Observer — external form, set in Site content → Registration */}
                {text.observer_enabled && (
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.4 }}
                  className={`relative flex flex-col items-start backdrop-blur-lg bg-white/5 border rounded-3xl p-8 transition-all ${allClosed || !text.observer_url ? 'border-white/10' : 'border-white/30 hover:bg-white/10 hover:border-white/40'}`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mb-6">
                    <Eye className={`w-7 h-7 ${allClosed || !text.observer_url ? 'text-white/60' : 'text-white'}`} />
                  </div>
                  <h2 className="text-2xl font-bold text-white mb-2">{text.observer_title}</h2>
                  <p className="text-white/80 text-sm mb-5 flex-1">
                    {fill(text.observer_description)}
                  </p>
                  {/* Observers follow the delegate form: no link to an old season's form while applications are closed */}
                  {!known ? (
                    <div className={`h-7 w-24 rounded-full bg-white/10 ${loading ? 'animate-pulse' : 'invisible'}`} />
                  ) : allClosed || !text.observer_url ? (
                    <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-white text-xs font-semibold">
                      <Bell className="w-3 h-3" /> Not open yet
                    </span>
                  ) : (
                  <a
                    href={text.observer_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-diplomatic-900 text-sm font-bold hover:bg-white/90 transition-colors"
                  >
                    Apply Now <ExternalLink className="w-4 h-4" />
                  </a>
                  )}
                </motion.div>
                )}
              </div>

              {/* Action row */}
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.35 }}
                className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-8"
              >
                <a
                  href={general.telegram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0077b5] hover:bg-[#006699] text-white font-semibold transition-colors"
                >
                  <Send className="w-4 h-4" />
                  Follow us on Telegram
                </a>
                <Link
                  to="/committees"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors border border-white/20"
                >
                  <Calendar className="w-4 h-4" />
                  View Committees
                </Link>
              </motion.div>

              <motion.div
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 0.5 }}
                className="text-center"
              >
                <Link to="/" className="inline-block py-3 text-white/60 hover:text-white/80 text-sm transition-colors">
                  ← Back to Home
                </Link>
              </motion.div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default RegistrationSelection;
