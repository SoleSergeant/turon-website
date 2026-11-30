import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, X, Clock, Users, CheckCircle, Bell, Search, Trash2 } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface AnnouncementsProps {
  committees: any[];
  applications: any[];
  positionPapers: any[];
  loading: boolean;
  assignedDelegates: any[];
  submittedPapers: number;
}

export default function ChairAnnouncements() {
  const context = useOutletContext<AnnouncementsProps>();
  const { committees, assignedDelegates, loading: ctxLoading } = context || {};
  const { toast } = useToast();

  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [loadingAnn, setLoadingAnn] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);
  const [sending, setSending] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [selectedCommittee, setSelectedCommittee] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Load announcements for all the chair's committees
  useEffect(() => {
    if (!committees?.length) { if (!ctxLoading) setLoadingAnn(false); return; }
    const ids = committees.map((c: any) => c.id);
    supabase
      .from('committee_announcements')
      .select('*')
      .in('committee_id', ids)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!error && data) setAnnouncements(data);
        setLoadingAnn(false);
      });
  }, [committees, ctxLoading]);

  const handleSend = async () => {
    if (!announcementTitle.trim() || !announcementContent.trim()) {
      toast({ title: 'Missing fields', description: 'Title and content are required.', variant: 'destructive' });
      return;
    }
    const committeeId = selectedCommittee || committees?.[0]?.id;
    if (!committeeId) {
      toast({ title: 'No committee', description: 'No committee selected.', variant: 'destructive' });
      return;
    }

    setSending(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { data: adminUser } = await supabase
        .from('admin_users')
        .select('id')
        .eq('email', (user?.email || '').toLowerCase())
        .single();

      const { data, error } = await supabase.from('committee_announcements')
        .insert({
          committee_id: committeeId,
          title: announcementTitle.trim(),
          content: announcementContent.trim(),
          sent_by: adminUser?.id ?? null,
          recipients: 'all',
        })
        .select()
        .single();

      if (error) throw error;

      setAnnouncements(prev => [data, ...prev]);
      setAnnouncementTitle('');
      setAnnouncementContent('');
      setShowNewModal(false);
      toast({ title: 'Announcement sent', description: 'All delegates in this committee will see it.' });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message || 'Failed to send announcement.', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this announcement?')) return;
    const { data, error } = await supabase.from('committee_announcements').delete().eq('id', id).select('id');
    if (error || !data?.length) {
      toast({ title: "Couldn't delete the announcement", description: error?.message, variant: 'destructive' });
      return;
    }
    setAnnouncements(prev => prev.filter(a => a.id !== id));
  };

  const filtered = announcements.filter(a =>
    a.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    a.content.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getCommitteeName = (id: string) =>
    committees?.find((c: any) => c.id === id)?.name || 'Unknown Committee';

  if (ctxLoading || loadingAnn) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <p className="text-desk-muted">Loading announcements…</p>
      </div>
    );
  }

  return (
    <motion.div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex-1 max-w-md relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-desk-muted z-10 pointer-events-none" aria-hidden />
          <input
            aria-label="Search announcements"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search announcements…"
            className="w-full pl-10 pr-4 py-2 desk-panel text-desk-ink placeholder:text-[#6B7A99] border-desk-line focus:border-desk-gold focus:ring-1 focus:ring-gold-400/50 transition-all rounded-lg"
          />
        </div>
        <button
          onClick={() => setShowNewModal(true)}
          className="flex items-center gap-2 bg-desk-gold hover:bg-[#FFB733] px-4 py-2 text-desk-deep transition-colors rounded-lg font-semibold"
        >
          <Send className="w-4 h-4" />
          New Announcement
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {[
          { label: 'Total Sent', value: announcements.length, icon: Bell, color: 'text-desk-navy' },
          { label: 'Delegates in Committee', value: assignedDelegates?.length || 0, icon: Users, color: 'text-desk-gold-ink' },
          { label: 'This Week', value: announcements.filter(a => new Date(a.created_at) > new Date(Date.now() - 7 * 86400000)).length, icon: Clock, color: 'text-desk-pass' },
        ].map((stat) => (
          <div key={stat.label} className="desk-panel p-4 flex items-center gap-3">
            <stat.icon className={`w-6 h-6 ${stat.color}`} />
            <div>
              <p className="text-2xl font-bold text-desk-ink">{stat.value}</p>
              <p className="text-xs text-desk-ink2">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* List */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <motion.div className="desk-panel p-12 text-center border border-desk-line">
            <Bell className="w-12 h-12 text-desk-muted mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-desk-ink mb-2">No announcements yet</h3>
            <p className="text-desk-ink2 text-sm">Click "New Announcement" to send a message to your delegates.</p>
          </motion.div>
        ) : (
          filtered.map((ann) => (
            <motion.div key={ann.id} className="desk-panel p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2 flex-wrap">
                    <h3 className="text-lg font-semibold text-desk-ink">{ann.title}</h3>
                    <span className="px-2 py-0.5 bg-desk-pass-wash text-desk-pass text-xs rounded-full flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" /> Sent
                    </span>
                    <span className="px-2 py-0.5 bg-desk-paper text-desk-muted text-xs rounded-full">
                      {getCommitteeName(ann.committee_id)}
                    </span>
                  </div>
                  <p className="text-desk-ink2 text-sm mb-3 whitespace-pre-wrap">{ann.content}</p>
                  <div className="flex items-center gap-4 text-xs text-desk-muted">
                    <span className="flex items-center gap-1">
                      <Users className="w-3 h-3" /> All delegates
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(ann.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => handleDelete(ann.id)}
                  aria-label={`Delete "${ann.title}"`}
                  title="Delete" 
                  className="p-2 text-desk-muted hover:text-desk-fail hover:bg-desk-fail-wash rounded-lg transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          ))
        )}
      </div>

      {/* New Announcement Modal */}
      <AnimatePresence>
        {showNewModal && (
          <motion.div
            initial={{ opacity: 0 }}
           
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
            onClick={() => setShowNewModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white border border-desk-line rounded-2xl p-6 w-full max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-xl font-bold text-desk-ink">New Announcement</h3>
                <button onClick={() => setShowNewModal(false)} className="text-desk-ink2 hover:text-desk-ink transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {committees && committees.length > 1 && (
                  <div>
                    <label className="block text-sm font-medium text-desk-ink2 mb-1">Committee</label>
                    <select
                      value={selectedCommittee}
                      onChange={(e) => setSelectedCommittee(e.target.value)}
                      className="w-full px-3 py-2 bg-desk-paper border border-desk-line text-desk-ink rounded-lg focus:outline-none focus:ring-2 focus:ring-gold-400"
                    >
                      {committees.map((c: any) => (
                        <option key={c.id} value={c.id} className="bg-white">{c.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-desk-ink2 mb-1">Title</label>
                  <input
                    type="text"
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                    placeholder="e.g. Position paper deadline reminder"
                    className="w-full px-3 py-2 bg-desk-paper border border-desk-line text-desk-ink rounded-lg placeholder:text-[#6B7A99] focus:outline-none focus:ring-2 focus:ring-gold-400"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-desk-ink2 mb-1">Message</label>
                  <textarea
                    value={announcementContent}
                    onChange={(e) => setAnnouncementContent(e.target.value)}
                    placeholder="Write your announcement here…"
                    rows={5}
                    className="w-full px-3 py-2 bg-desk-paper border border-desk-line text-desk-ink rounded-lg placeholder:text-[#6B7A99] focus:outline-none focus:ring-2 focus:ring-gold-400 resize-none"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowNewModal(false)}
                  className="flex-1 px-4 py-2.5 text-desk-ink2 hover:text-desk-ink border border-desk-line hover:bg-desk-wash rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSend}
                  disabled={sending || !announcementTitle.trim() || !announcementContent.trim()}
                  className="flex-1 px-4 py-2.5 bg-desk-gold hover:bg-[#FFB733] text-desk-deep rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending…' : 'Send to All Delegates'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
