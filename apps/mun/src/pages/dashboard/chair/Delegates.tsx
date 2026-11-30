import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Download, X } from 'lucide-react';
import { Flag as FlagImg } from '@/components/desk/Desk';
import { useOutletContext } from 'react-router-dom';
import { downloadCsv, datedFilename } from '@/lib/csv';

import { safeHref } from '@/lib/safeUrl';
interface DelegatesProps {
  committees: any[];
  applications: any[];
  positionPapers: any[];
  loading: boolean;
  assignedDelegates: any[];
  submittedPapers: number;
}

export default function ChairDelegates() {
  const context = useOutletContext<DelegatesProps>();
  const { committees, applications, positionPapers, loading, assignedDelegates } = context || {};
  const [searchTerm, setSearchTerm] = useState('');
  const [viewingPaper, setViewingPaper] = useState<any>(null);

  // Filter delegates based on search
  const filteredDelegates = (assignedDelegates || []).filter(delegate =>
    delegate.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    delegate.assigned_country?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    delegate.institution?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Get position paper status for a delegate
  const getDelegatePositionPaper = (delegateId: string) => {
    return positionPapers?.find(paper => paper.application_id === delegateId);
  };

  // Export delegates to CSV
  const handleExport = () => {
    if (!assignedDelegates || assignedDelegates.length === 0) return;

    // Create CSV header
    const headers = ['Name', 'Country', 'School or university', 'Position paper'];

    // Create CSV rows
    const rows = assignedDelegates.map(delegate => {
      const positionPaper = getDelegatePositionPaper(delegate.id);
      const raw = positionPaper?.status || 'not_submitted';
      const statusText = raw === 'not_submitted' ? 'Not Submitted' : raw === 'draft' ? 'Draft' : 'Submitted';

      return [
        delegate.full_name || '',
        delegate.assigned_country || '',
        delegate.institution || '',
        statusText
      ];
    });

    downloadCsv(datedFilename('delegates'), [headers, ...rows]);
  };

  if (loading) {
    return (
      <div className="text-center py-12">
        <div className="animate-spin w-8 h-8 border-4 border-desk-navy border-t-transparent rounded-full mx-auto mb-4"></div>
        <p className="text-desk-muted">Loading delegates...</p>
      </div>
    );
  }

  const total = assignedDelegates?.length || 0;
  const papersIn = (positionPapers?.filter(p => p.status && p.status !== 'draft').length || 0);
  const arrived = (assignedDelegates || []).filter(d => d.checked_in_at).length;
  const sorted = [...filteredDelegates].sort((x, y) => (x.assigned_country || 'zzz').localeCompare(y.assigned_country || 'zzz') || (x.full_name || '').localeCompare(y.full_name || ''));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-desk-ink2">
          {total ? <>{total} seated, {arrived} checked in, {papersIn} position paper{papersIn === 1 ? '' : 's'} in.</> : 'Nobody is seated in your committee yet.'}
        </p>
        <button onClick={handleExport} disabled={!total} className="desk-btn-quiet">
          <Download className="h-4 w-4" aria-hidden /> Download list (CSV)
        </button>
      </div>

      <div className="desk-panel overflow-hidden">
        <div className="border-b border-desk-line p-3 sm:px-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-desk-muted" aria-hidden />
            <label htmlFor="delegate-search" className="sr-only">Search delegates</label>
            <input id="delegate-search" type="search" placeholder="Name, country or school" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="desk-input pl-9" />
          </div>
        </div>
        {sorted.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-desk-muted">
            {searchTerm ? 'No delegate matches that search.' : 'Delegates appear here once the Secretariat seats them in your committee.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[0.9375rem]">
              <thead className="bg-desk-paper text-sm text-desk-muted">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium sm:pl-5">Country</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Delegate</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">School</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Arrived</th>
                  <th scope="col" className="px-4 py-2.5 font-medium sm:pr-5">Position paper</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-desk-line">
                {sorted.map(delegate => {
                  const paper = getDelegatePositionPaper(delegate.id);
                  const st = !paper ? 'none' : paper.status === 'draft' ? 'draft' : 'in';
                  return (
                    <tr key={delegate.id}>
                      <td className="px-4 py-3 sm:pl-5">
                        <span className="flex items-center gap-2.5"><FlagImg country={delegate.assigned_country} />
                          <span className={delegate.assigned_country ? 'font-medium' : 'text-desk-muted'}>{delegate.assigned_country || 'Not allocated'}</span></span>
                      </td>
                      <td className="px-4 py-3">{delegate.full_name}</td>
                      <td className="px-4 py-3 text-desk-ink2">{delegate.institution || '—'}</td>
                      <td className="px-4 py-3">{delegate.checked_in_at
                        ? <span className="text-desk-pass">{new Date(delegate.checked_in_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                        : <span className="text-desk-muted">Not yet</span>}</td>
                      <td className="px-4 py-3 sm:pr-5">
                        {st === 'in' ? (
                          <button onClick={() => setViewingPaper(paper)} className="font-medium text-desk-navy hover:underline">Submitted, open</button>
                        ) : st === 'draft' ? <span className="text-desk-gold-ink">Draft</span> : <span className="text-desk-muted">Not submitted</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Paper viewer modal */}
      <AnimatePresence>
        {viewingPaper && (
          <motion.div
            initial={{ opacity: 0 }}
           
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
            onClick={() => setViewingPaper(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white border border-desk-line rounded-2xl p-6 w-full max-w-3xl max-h-[85vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-desk-ink">Position Paper</h3>
                  <p className="text-xs text-desk-muted mt-0.5">
                    {assignedDelegates.find(d => d.id === viewingPaper.application_id)?.full_name || 'Delegate'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {safeHref(viewingPaper.file_url) && (
                    <a
                      href={safeHref(viewingPaper.file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 bg-desk-gold-wash text-desk-gold-ink rounded-lg text-xs font-bold hover:bg-desk-gold-wash transition-colors"
                    >
                      Open file
                    </a>
                  )}
                  <button
                    onClick={() => setViewingPaper(null)}
                    className="p-2 text-desk-muted hover:text-desk-ink hover:bg-desk-wash rounded-lg transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {viewingPaper.content ? (
                  <pre className="text-desk-ink2 text-sm whitespace-pre-wrap font-sans leading-relaxed">
                    {viewingPaper.content}
                  </pre>
                ) : (
                  <p className="text-desk-muted text-sm italic text-center py-8">
                    This paper was uploaded as a file. Use Open file above.
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
