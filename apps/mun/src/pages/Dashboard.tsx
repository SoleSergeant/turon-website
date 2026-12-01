import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Home, FileText, Users, Radio, MessageSquare, History, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DeskShell, type DeskNavItem } from '@/components/desk/Desk';
import { useContent } from '@/content/store';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import ChairApplicantDashboard from './ChairApplicantDashboard';

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const general = useContent('general');
  const [appType, setAppType] = useState<'delegate' | 'chair' | null>(null);
  const [appChecking, setAppChecking] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login');
    }
  }, [loading, user, navigate]);

  // Detect whether this user applied as delegate or chair so we can branch.
  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      const { data } = await supabase
        .from('applications')
        .select('application_type')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const t = (data as any)?.application_type;
      setAppType(t === 'chair' ? 'chair' : 'delegate');
      setAppChecking(false);
    })();
  }, [user?.id]);

  if (loading || !user || appChecking) {
    return (
      <div className="desk flex min-h-[100dvh] items-center justify-center">
        <p className="text-sm text-desk-muted" role="status">Loading your dashboard…</p>
      </div>
    );
  }

  // Chair applicant → dedicated status screen, not the delegate dashboard
  if (appType === 'chair') {
    return <ChairApplicantDashboard userEmail={user.email || ''} />;
  }

  const name = (user.user_metadata as any)?.full_name || user.email || 'Delegate';
  const nav: DeskNavItem[] = [
    { label: 'Overview', to: '/dashboard', icon: Home, exact: true },
    { label: 'Application', to: '/dashboard/application', icon: FileText },
    { label: 'Committee', to: '/dashboard/committee', icon: Users },
    { label: 'Live session', to: '/dashboard/live', icon: Radio },
    { label: 'Messages', to: '/dashboard/messages', icon: MessageSquare },
    { label: 'History', to: '/dashboard/history', icon: History },
    { label: 'Settings', to: '/dashboard/settings', icon: Settings },
  ];

  return (
    <DeskShell
      nav={nav}
      onSignOut={async () => { await supabase.auth.signOut(); navigate('/login'); }}
      brand={
        <Link to="/" className="inline-flex items-baseline gap-2.5 rounded-md" title="Back to the TuronMUN site">
          <span className="font-desk text-lg font-semibold tracking-[-0.01em]">{general.site_name}</span>
          <span className="text-sm text-white/70">{general.season_label}</span>
        </Link>
      }
      who={name}
    >
      <Outlet />
    </DeskShell>
  );
}
