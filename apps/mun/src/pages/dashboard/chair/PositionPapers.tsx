import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FileText, Download, Eye, Search, X } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

import { safeHref } from '@/lib/safeUrl';
interface PositionPapersProps {
  committees: any[];
  applications: any[];
  positionPapers: any[];
  setPositionPapers: (papers: any[]) => void;
  loading: boolean;
  assignedDelegates: any[];
  submittedPapers: number;
}

export default function ChairPositionPapers() {
  const context = useOutletContext<PositionPapersProps>();
  const { committees, applications, positionPapers: papersData, setPositionPapers, loading, assignedDelegates, submittedPapers } = context || {};
  // Shared with the layout, so papers loaded after this page opened still show.
  const positionPapers = papersData || [];
  const { toast } = useToast();
  const [selectedPaper, setSelectedPaper] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'waiting' | 'reviewed' | 'draft'>('all');
  const filterCommittee = 'all'; // a chair has one committee
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewScore, setReviewScore] = useState(0);
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [reviewStatus, setReviewStatus] = useState<'pending' | 'approved' | 'needs_revision'>('pending');

  const filteredPapers = positionPapers.filter((paper: any) => {
    const delegate = applications.find(app => app.id === paper.application_id);
    const matchesSearch = paper.content?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      delegate?.full_name?.toLowerCase().includes(searchTerm.toLowerCase());
    const st = paper.status || 'draft';
    const matchesStatus = filterStatus === 'all'
      || (filterStatus === 'waiting' && st === 'submitted')
      || (filterStatus === 'draft' && st === 'draft')
      || (filterStatus === 'reviewed' && st !== 'submitted' && st !== 'draft');
    const matchesCommittee = filterCommittee === 'all' || delegate?.assigned_committee_id === filterCommittee;
    return matchesSearch && matchesStatus && matchesCommittee;
  });

  const handleReviewPaper = (paper: any) => {
    setSelectedPaper(paper);
    setReviewScore(paper.score || 0);
    setReviewFeedback(paper.feedback || '');
    setReviewStatus(paper.status || 'pending');
    setShowReviewModal(true);
  };

  const handleDownload = (paper: any) => {
    // Papers are uploaded files (PDF/DOC) — open the file directly.
    const fileUrl = safeHref(paper.file_url);
    if (fileUrl) {
      window.open(fileUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    // Fallback for any legacy text-only papers
    const delegate = applications.find(app => app.id === paper.application_id);
    const fileName = `position_paper_${delegate?.full_name || 'delegate'}_${new Date().toISOString().split('T')[0]}.txt`;
    const content = `Position Paper\n\nDelegate: ${delegate?.full_name}\nCommittee: ${committees.find(c => c.id === delegate?.assigned_committee_id)?.name}\nSubmitted: ${new Date(paper.created_at).toLocaleDateString()}\n\n${paper.content || '(no text — see uploaded file)'}`;
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitReview = async () => {
    if (!selectedPaper) return;

    try {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast({ title: 'You are signed out', description: 'Sign in again to save this review.', variant: 'destructive' });
        return;
      }

      // Get admin user record
      const { data: adminUser, error: adminError } = await supabase
        .from('admin_users')
        .select('id')
        .eq('email', (user.email || '').toLowerCase())
        .single();

      if (adminError || !adminUser) {
        toast({ title: 'Not allowed', description: 'Your account is not set up as a chair.', variant: 'destructive' });
        return;
      }

      // Update position paper with review
      const { error: updateError } = await supabase
        .from('position_papers')
        .update({
          score: reviewScore,
          feedback: reviewFeedback,
          chair_feedback: reviewFeedback,
          status: reviewStatus,
          reviewed_by: adminUser.id,
          reviewed_at: new Date().toISOString()
        })
        .eq('id', selectedPaper.id);

      if (updateError) {
        toast({ title: "Couldn't save the review", description: updateError.message, variant: 'destructive' });
        return;
      }

      // Update local state
      setPositionPapers(positionPapers.map(paper =>
        paper.id === selectedPaper.id
          ? { ...paper, score: reviewScore, feedback: reviewFeedback, status: reviewStatus }
          : paper
      ));

      toast({ title: 'Review saved' });
      setShowReviewModal(false);
      setSelectedPaper(null);
    } catch (error) {
      toast({ title: "Couldn't save the review", description: (error as any)?.message, variant: 'destructive' });
    }
  };

  // The same words as the chair Overview: "waiting for your review" = submitted, not yet graded.
  const statusLabel = (status: string | null) => ({
    submitted: 'Waiting for review', under_review: 'Under review', reviewed: 'Reviewed', approved: 'Approved',
    needs_revision: 'Needs revision', pending: 'Pending review', draft: 'Draft',
  } as Record<string, string>)[status || 'draft'] || status || 'Draft';
  const waitingCount = positionPapers.filter(p => p.status === 'submitted').length;
  const reviewedCount = positionPapers.filter(p => p.status && p.status !== 'submitted' && p.status !== 'draft').length;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'submitted': return 'bg-desk-wash text-desk-navy';
      case 'approved': return 'bg-desk-pass-wash text-desk-pass';
      case 'needs_revision': return 'bg-desk-gold-wash text-desk-gold-ink';
      default: return 'bg-gray-500/20 text-gray-400';
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-desk-pass';
    if (score >= 80) return 'text-desk-navy';
    if (score >= 70) return 'text-desk-gold-ink';
    return 'text-desk-fail';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <p className="text-desk-muted">Loading position papers...</p>
      </div>
    );
  }

  return (
    <motion.div
      className="space-y-6"
     
     
     
    >
      <dl className="grid grid-cols-3 overflow-hidden rounded-xl border border-desk-line bg-white">
        {([['Waiting for your review', waitingCount], ['Reviewed', reviewedCount], ['All papers', positionPapers.length]] as const).map(([k, v], i) => (
          <div key={k} className={`p-4 sm:p-5 ${i ? 'border-l border-desk-line' : ''}`}>
            <dt className="text-xs text-desk-muted sm:text-sm">{k}</dt>
            <dd className={`mt-1 font-desk text-2xl font-semibold tabular-nums ${i === 0 && v ? 'text-desk-gold-ink' : ''}`}>{v}</dd>
          </div>
        ))}
      </dl>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-desk-muted z-10 pointer-events-none" aria-hidden />
          <input
            type="text"
            aria-label="Search papers or delegates"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search papers or delegates..."
            className="w-full pl-10 pr-4 py-2 desk-panel text-desk-ink placeholder:text-[#6B7A99] border-desk-line focus:border-desk-gold focus:ring-1 focus:ring-gold-400/50 transition-all rounded-lg"
          />
        </div>
        <select
          aria-label="Filter by status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as any)}
          className="px-4 py-2 bg-white text-desk-ink border border-desk-line focus:border-desk-gold focus:ring-1 focus:ring-gold-400/50 transition-all rounded-lg"
        >
          <option value="all" className="bg-white">All Status</option>
          <option value="waiting" className="bg-white">Waiting for review</option>
          <option value="reviewed" className="bg-white">Reviewed</option>
          <option value="draft" className="bg-white">Draft</option>
        </select>
      </div>

      {/* Papers List */}
      <div className="space-y-4">
        {filteredPapers.map((paper: any) => {
          const delegate = applications.find(app => app.id === paper.application_id);

          return (
            <motion.div
              key={paper.id}
             
              className="desk-panel p-6"
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-3">
                    <h3 className="text-lg font-semibold text-desk-ink">
                      {delegate?.full_name || 'Unknown Delegate'}
                    </h3>
                    <span className={`px-2 py-1 text-xs rounded-full ${getStatusColor(paper.status)}`}>
                      {statusLabel(paper.status)}
                    </span>
                  </div>

                  {safeHref(paper.file_url) ? (
                    <a
                      href={safeHref(paper.file_url)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-2 mb-3 px-3 py-1.5 bg-[#FFB733]/10 border border-desk-gold text-desk-navy rounded-lg text-xs font-medium hover:bg-[#FFB733]/20 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" /> Open uploaded document
                    </a>
                  ) : (
                    <p className="text-desk-ink2 mb-3 line-clamp-3">{paper.content || 'No file uploaded yet.'}</p>
                  )}

                  <div className="flex items-center gap-4 text-sm text-desk-muted">
                    <span>{delegate?.email}</span>
                    <span>•</span>
                    <span>Submitted {new Date(paper.created_at).toLocaleDateString()}</span>
                    {paper.score && (
                      <>
                        <span>•</span>
                        <span className={`font-medium ${getScoreColor(paper.score)}`}>
                          Score: {paper.score}/100
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex gap-2 ml-4">
                  <button
                    onClick={() => handleDownload(paper)}
                    className="p-2 text-desk-muted hover:text-desk-ink hover:bg-desk-wash rounded-lg transition-colors"
                    title="Download paper"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleReviewPaper(paper)}
                    className="p-2 text-desk-muted hover:text-desk-gold-ink hover:bg-desk-gold-wash rounded-lg transition-colors"
                    title="View and review paper"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          );
        })}

        {filteredPapers.length === 0 && (
          <div className="text-center py-12">
            <FileText className="w-12 h-12 text-desk-line-strong mx-auto mb-4" />
            <p className="text-desk-muted">No position papers found</p>
          </div>
        )}
      </div>

      {/* Review Modal */}
      <AnimatePresence>
        {showReviewModal && selectedPaper && (
          <motion.div
            initial={{ opacity: 0 }}
           
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
            onClick={() => setShowReviewModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="desk-panel p-6 w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-semibold text-desk-ink">Review Position Paper</h3>
                <button
                  onClick={() => setShowReviewModal(false)}
                  className="p-2 text-desk-muted hover:text-desk-ink transition-colors rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-6">
                {/* Paper Info */}
                <div className="desk-panel p-4 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-desk-ink font-semibold">
                      {applications.find(app => app.id === selectedPaper.application_id)?.full_name}
                    </h4>
                    <span className={`px-2 py-1 text-xs rounded-full ${getStatusColor(selectedPaper.status)}`}>
                      {statusLabel(selectedPaper.status)}
                    </span>
                  </div>
                  {safeHref(selectedPaper.file_url) ? (
                    <a
                      href={safeHref(selectedPaper.file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFB733]/20 text-desk-navy rounded-lg text-sm font-medium hover:bg-[#FFB733]/30 transition-colors"
                    >
                      <FileText className="w-4 h-4" /> Open uploaded document
                    </a>
                  ) : (
                    <p className="text-desk-ink2 whitespace-pre-wrap">{selectedPaper.content || 'No file uploaded.'}</p>
                  )}
                </div>

                {/* Review Form */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-desk-ink2 mb-2">Score (0-100)</label>
                    <div className="flex items-center gap-4">
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={reviewScore}
                        onChange={(e) => setReviewScore(Number(e.target.value))}
                        className="flex-1"
                      />
                      <span className={`text-lg font-bold ${getScoreColor(reviewScore)} w-12 text-center`}>
                        {reviewScore}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-desk-ink2 mb-2">Review Status</label>
                    <select
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value as any)}
                      className="w-full px-4 py-2 bg-white text-desk-ink border border-desk-line focus:border-desk-gold focus:ring-1 focus:ring-gold-400/50 transition-all rounded-lg"
                    >
                      <option value="pending" className="bg-white text-desk-ink">Pending Review</option>
                      <option value="approved" className="bg-white text-desk-ink">Approved</option>
                      <option value="needs_revision" className="bg-white text-desk-ink">Needs Revision</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-desk-ink2 mb-2">Feedback</label>
                    <textarea
                      value={reviewFeedback}
                      onChange={(e) => setReviewFeedback(e.target.value)}
                      placeholder="Provide detailed feedback for the delegate..."
                      rows={4}
                      className="w-full px-4 py-3 desk-panel text-desk-ink placeholder:text-[#6B7A99] border-desk-line focus:border-desk-gold focus:ring-1 focus:ring-gold-400/50 transition-all rounded-lg resize-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowReviewModal(false)}
                  className="flex-1 px-4 py-3 desk-panel text-desk-ink hover:bg-desk-wash transition-colors rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitReview}
                  disabled={!reviewFeedback.trim()}
                  className="flex-1 px-4 py-3 bg-desk-gold hover:bg-[#FFB733] text-desk-deep font-semibold transition-colors rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                  title={!reviewFeedback.trim() ? 'Please provide feedback before submitting' : ''}
                >
                  Submit Review
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
