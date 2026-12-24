import { tashkentDate } from '@/lib/tashkentTime';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CheckCircle2, XCircle, LogOut, Send, ExternalLink } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useContent } from '@/content/store';

interface Props { userEmail: string }

interface AppRow {
  id: string;
  full_name: string;
  email: string;
  status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  committee_preference1: string;
  committee_preference2: string;
  notes: string | null;
  created_at: string;
}

interface AdminRow {
  id: string;
  role: string;
  committee_id: string | null;
  committee?: { name: string } | null;
}

/**
 * Dashboard for users whose application was for the Chair / Co-Chair role.
 * Three states:
 *   1. pending  — "We're reviewing your application"
 *   2. approved + no admin_users row yet — "Approved, awaiting committee assignment"
 *   3. approved + admin_users row — link to Chair Dashboard (live access)
 *   4. rejected — gentle thank-you message
 */
const ChairApplicantDashboard: React.FC<Props> = ({ userEmail }) => {
  const general = useContent('general');
  const [application, setApplication] = useState<AppRow | null>(null);
  const [admin, setAdmin] = useState<AdminRow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userEmail) return;
    (async () => {
      const { data: app } = await supabase
        .from('applications')
        .select('id, full_name, email, status, committee_preference1, committee_preference2, notes, created_at')
        .eq('email', userEmail)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setApplication(app as any);

      const { data: au } = await supabase
        .from('admin_users')
        .select('id, role, committee_id')
        .eq('email', userEmail)
        .eq('is_active', true)
        .maybeSingle();
      if (au) {
        // Fetch committee name separately to avoid relationship issues
        let committee = null;
        if ((au as any).committee_id) {
          const { data: c } = await supabase
            .from('committees')
            .select('name')
            .eq('id', (au as any).committee_id)
            .maybeSingle();
          committee = c;
        }
        setAdmin({ ...(au as any), committee });
      }
      setLoading(false);
    })();
  }, [userEmail]);

  const rolePref = (() => {
    const m = (application?.notes || '').match(/Role Preference:\s*([^\n]+)/);
    return m?.[1]?.trim() || 'Chair';
  })();

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.href = '/';
  };

  if (loading) {
    return (
      <div className="desk min-h-screen flex items-center justify-center">
        <div className="text-desk-ink2 text-sm">Loading…</div>
      </div>
    );
  }

  // Already assigned to a committee → push them to the chair dashboard
  const isAssigned = !!admin && (admin.role === 'chair' || admin.role === 'co_chair') && !!admin.committee_id;

  const status = application?.status || 'pending';

  return (
    <div className="desk min-h-screen px-4 py-12 flex items-start justify-center">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-desk-ink2 hover:text-desk-ink text-sm">
            ← Back to site
          </Link>
          <button onClick={handleSignOut} className="flex items-center gap-1.5 text-desk-muted hover:text-desk-ink text-sm">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>

        <div className="desk-panel p-6 sm:p-8">
          <p className="text-sm text-desk-muted">Chair application</p>
          <h1 className="desk-title mb-6">
            {application?.full_name || userEmail}
          </h1>

          {/* State 1 — assigned: live chair dashboard available */}
          {isAssigned && (
            <div className="space-y-4 text-left">
              <div className="px-4 py-3 rounded-xl bg-desk-pass-wash border border-desk-pass/30 text-desk-pass text-left flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">You're confirmed as {admin?.role === 'co_chair' ? 'Co-Chair' : 'Chair'} of {admin?.committee?.name || 'your committee'}.</p>
                  <p className="text-xs text-desk-ink2 mt-1">Use the Chair Dashboard to manage delegates, review position papers, run sessions, and pick award winners.</p>
                </div>
              </div>
              <Link
                to="/chair-dashboard"
                className="desk-btn-primary"
              >
                Open the chair site
              </Link>
            </div>
          )}

          {/* State 2 — approved but not yet assigned */}
          {!isAssigned && status === 'approved' && (
            <div className="space-y-3 text-left">
              <div className="px-4 py-3 rounded-xl bg-desk-pass-wash border border-desk-pass/30 text-desk-pass flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">Your application has been approved.</p>
                  <p className="text-xs text-desk-ink2 mt-1">We're matching you to a committee. You'll get access to the Chair Dashboard once we assign you. We'll be in touch on Telegram.</p>
                </div>
              </div>
              <p className="text-desk-muted text-xs">
                Preferences: <strong>1.</strong> {application?.committee_preference1 || '—'}{application?.committee_preference2 && <>, <strong>2.</strong> {application.committee_preference2}</>}
              </p>
            </div>
          )}

          {/* State 3 — pending */}
          {!isAssigned && status === 'pending' && (
            <div className="space-y-3 text-left">
              <div className="px-4 py-3 rounded-xl bg-desk-gold-wash border border-desk-gold text-desk-gold-ink flex items-start gap-3">
                <Clock className="h-5 w-5 mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">Your chair application is under review.</p>
                  <p className="text-xs text-desk-ink2 mt-1">
                    Submitted {tashkentDate(application?.created_at || '')} for the <strong>{rolePref}</strong> role.
                    We'll reach out on Telegram with the decision.
                  </p>
                </div>
              </div>
              <p className="text-desk-muted text-xs">
                Preferences: <strong>1.</strong> {application?.committee_preference1 || '—'}{application?.committee_preference2 && <>, <strong>2.</strong> {application.committee_preference2}</>}
              </p>
            </div>
          )}

          {/* State 4 — rejected */}
          {!isAssigned && status === 'rejected' && (
            <div className="space-y-3 text-left">
              <div className="px-4 py-3 rounded-xl bg-desk-fail-wash border border-desk-fail/30 text-desk-fail flex items-start gap-3">
                <XCircle className="h-5 w-5 mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">Application not selected this season.</p>
                  <p className="text-xs text-desk-fail mt-1">Thank you for applying. We'd love to see you at TuronMUN as a delegate or at a future conference.</p>
                </div>
              </div>
            </div>
          )}

          {/* State 5 — waitlisted */}
          {!isAssigned && status === 'waitlisted' && (
            <div className="space-y-3 text-left">
              <div className="px-4 py-3 rounded-xl bg-desk-gold-wash border border-desk-gold text-desk-ink flex items-start gap-3">
                <Clock className="h-5 w-5 mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">You're on the chair waitlist.</p>
                  <p className="text-xs text-desk-ink2 mt-1">If a spot opens up, we'll reach out on Telegram.</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Contact */}
        <div className="desk-panel p-4 border border-desk-line flex items-center gap-3">
          <Send className="h-4 w-4 text-desk-gold-ink shrink-0" />
          <p className="text-desk-muted text-sm flex-1">
            Questions? Reach our team on{' '}
            <a href={general.telegram_url} target="_blank" rel="noreferrer" className="text-desk-gold-ink hover:underline inline-flex items-center gap-0.5">
              Telegram <ExternalLink className="h-3 w-3" />
            </a>.
          </p>
        </div>
      </div>
    </div>
  );
};

export default ChairApplicantDashboard;
