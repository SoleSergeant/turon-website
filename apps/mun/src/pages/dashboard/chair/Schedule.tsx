import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, Clock, MapPin, Filter } from 'lucide-react';
import { useSchedule } from '@/hooks/useSchedule';
import { cn } from '@/lib/utils';

const categoryConfig: Record<string, { dot: string; badge: string; label: string }> = {
  general:   { dot: 'bg-blue-500',       badge: 'bg-desk-wash text-desk-navy',         label: 'General'   },
  committee: { dot: 'bg-diplomatic-500', badge: 'bg-desk-wash text-desk-navy', label: 'Committee' },
  social:    { dot: 'bg-[#FFB733]',       badge: 'bg-[#FFB733]/20 text-desk-navy',          label: 'Social'    },
};

export default function ChairSchedule() {
  const { scheduleData, loading, error } = useSchedule();
  const [filter, setFilter] = useState<string | null>(null);
  const [expandedEvent, setExpandedEvent] = useState<string | null>(null);

  // Single-day conference — take the first (and only) day
  const day = scheduleData[0] ?? null;
  const visibleEvents = (day?.events ?? []).filter(
    e => !filter || e.category === filter
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-desk-navy border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-desk-muted">Loading schedule…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        {day && <p className="font-semibold text-desk-ink2">{day.date}</p>}
        {error && (
          <div className="mt-3 p-3 bg-desk-gold-wash border border-desk-gold rounded-lg">
            <p className="text-desk-gold-ink text-sm">{error}</p>
          </div>
        )}
      </div>

      {/* Filter bar */}
      <div className="desk-panel p-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter size={16} className="text-desk-muted" />
          <span className="text-sm font-medium text-desk-ink2">Filter:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.entries(categoryConfig) as [string, typeof categoryConfig[string]][]).map(([key, cfg]) => (
            <button
              key={key}
              onClick={() => setFilter(filter === key ? null : key)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                filter === key ? `${cfg.dot} text-desk-ink` : cfg.badge
              )}
            >
              {cfg.label}
            </button>
          ))}
          {filter && (
            <button
              onClick={() => setFilter(null)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-desk-paper text-desk-muted hover:bg-desk-wash transition-colors"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Timeline */}
      {!day ? (
        <div className="desk-panel p-12 text-center">
          <Calendar className="w-16 h-16 text-desk-line-strong mx-auto mb-4" />
          <h3 className="text-xl font-semibold text-desk-ink mb-2">No Schedule Yet</h3>
          <p className="text-desk-muted">The schedule will appear here once it's published.</p>
        </div>
      ) : visibleEvents.length === 0 ? (
        <div className="desk-panel p-8 text-center">
          <p className="text-desk-muted">
            No events match this filter.{' '}
            <button onClick={() => setFilter(null)} className="text-desk-gold-ink hover:underline">
              Show all
            </button>
          </p>
        </div>
      ) : (
        <div className="desk-panel overflow-hidden divide-y divide-desk-line">
          {visibleEvents.map((event, idx) => {
            const id = `event-${idx}`;
            const cfg = event.category ? categoryConfig[event.category] : categoryConfig.general;
            const isExpanded = expandedEvent === id;

            return (
              <motion.div
                key={id}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.03 }}
              >
                <button
                  type="button"
                  className="w-full text-left px-5 py-4 hover:bg-desk-wash transition-colors"
                  onClick={() => event.description ? setExpandedEvent(isExpanded ? null : id) : undefined}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {/* Color dot */}
                      <div className={`mt-1.5 w-2.5 h-2.5 rounded-full flex-shrink-0 ${cfg.dot}`} />

                      <div className="flex-1 min-w-0">
                        {/* Time + location */}
                        <div className="flex items-center gap-2 text-desk-muted text-xs mb-1 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Clock size={11} />
                            {event.time}
                          </span>
                          {event.location && (
                            <span className="flex items-center gap-1">
                              <MapPin size={11} />
                              {event.location}
                            </span>
                          )}
                        </div>
                        {/* Title */}
                        <h4 className="text-desk-ink font-semibold text-sm leading-snug">{event.title}</h4>
                      </div>
                    </div>

                    {/* Badges */}
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {event.isMandatory && (
                        <span className="px-2 py-0.5 text-[9px] font-bold bg-desk-fail-wash text-desk-fail rounded-full">
                          Required
                        </span>
                      )}
                      {event.category && (
                        <span className={cn('px-2 py-0.5 text-[9px] font-bold rounded-full', cfg.badge)}>
                          {cfg.label}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {/* Expanded description */}
                {isExpanded && event.description && (
                  <div className="px-5 pb-4 pt-1 border-t border-desk-line bg-white/3">
                    <p className="text-desk-ink2 text-sm">{event.description}</p>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
