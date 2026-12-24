import { plainError } from '@/lib/plainError';
import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Users, Calendar, FileText, Home, Gavel, Award, Megaphone, AlertCircle } from 'lucide-react';
import { DeskShell, PageHeader, type DeskNavItem } from '@/components/desk/Desk';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { supabase } from '@/integrations/supabase/client';
import { Seo } from '@/components/seo';

interface ChairNavItem {
  id: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  path: string;
}

const isChairSubdomain = window.location.hostname.startsWith('chair.');
const at = (sub: string) => (isChairSubdomain ? `/${sub || 'dashboard'}` : `/chair-dashboard${sub ? `/${sub}` : ''}`);

const NAV: ChairNavItem[] = [
  { id: 'overview', label: 'Overview', subtitle: 'Your committee at a glance', icon: Home, path: at('') },
  { id: 'command', label: 'Live session', subtitle: 'Run the session: roll call, speakers, motions and votes', icon: Gavel, path: at('command') },
  { id: 'announcements', label: 'Announcements', subtitle: 'Messages your delegates see on their dashboard', icon: Megaphone, path: at('announcements') },
  { id: 'papers', label: 'Position papers', subtitle: 'Read and grade submitted papers', icon: FileText, path: at('papers') },
  { id: 'awards', label: 'Awards', subtitle: "Pick your committee's award winners", icon: Award, path: at('awards') },
  { id: 'schedule', label: 'Schedule', subtitle: 'Conference sessions and events', icon: Calendar, path: at('schedule') },
  { id: 'delegates', label: 'Delegates', subtitle: 'Who is seated in your committee', icon: Users, path: at('delegates') },
];

// Chairs only see what they need to run a committee: no contact, payment or emergency details.
const DELEGATE_COLUMNS = 'id, full_name, institution, assigned_committee_id, status, checked_in_at';

export default function ChairDashboardLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [committees, setCommittees] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [positionPapers, setPositionPapers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noCommittee, setNoCommittee] = useState(false);
  const [chairName, setChairName] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user?.email) return;
        const { data: adminUser, error: adminError } = await supabase
          .from('admin_users')
          .select('full_name, committee_id')
          .eq('email', user.email.toLowerCase())
          .maybeSingle();
        if (adminError) throw adminError;

        setChairName((adminUser as any)?.full_name || '');
        // Always scoped to the chair's own committee, even for SG accounts.
        const committeeId: string | null = (adminUser as any)?.committee_id ?? null;
        if (!committeeId) { setNoCommittee(true); return; }

        const season = await getCurrentSeason();
        const [c, apps, papers, seats] = await Promise.all([
          supabase.from('committees').select('*').eq('id', committeeId),
          inSeason(supabase.from('applications').select(DELEGATE_COLUMNS).eq('status', 'approved').eq('assigned_committee_id', committeeId), season),
          supabase.from('position_papers').select('*').eq('committee_id', committeeId),
          supabase.from('country_assignments').select('application_id, country, country_name').eq('committee_id', committeeId),
        ]);
        const failed = [c, apps, papers].find(r => r.error);
        if (failed) throw failed.error;

        const countryOf: Record<string, string> = {};
        ((seats.data || []) as any[]).forEach(s => { countryOf[s.application_id] = s.country_name || s.country || ''; });
        setCommittees(c.data || []);
        setApplications(((apps.data || []) as any[]).map(a => ({ ...a, assigned_country: countryOf[a.id] || '' })));
        // Papers carry no season of their own: keep the ones from this season's delegates.
        const mine = new Set(((apps.data || []) as any[]).map(a => a.id));
        setPositionPapers((papers.data || []).filter(p => mine.has(p.application_id)));
      } catch (err: any) {
        setError(plainError(err?.message || 'Could not load your committee.'));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const active = NAV.find(item => location.pathname === item.path)
    ?? NAV.find(item => item.id !== 'overview' && location.pathname.startsWith(item.path))
    ?? NAV[0];

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate(isChairSubdomain ? '/' : '/chair-login');
  };

  const assignedDelegates = applications;
  // A paper counts as "submitted" once it leaves draft (submitted / reviewed / approved / needs_revision).
  const submittedPapers = positionPapers.filter(p => p.status && p.status !== 'draft').length;
  const toReview = positionPapers.filter(p => p.status === 'submitted').length;

  const nav: DeskNavItem[] = NAV.map(item => ({
    label: item.label, to: item.path, icon: item.icon, exact: item.id === 'overview',
    badge: item.id === 'papers' ? toReview : undefined,
  }));

  return (
    <DeskShell
      nav={nav}
      onSignOut={handleSignOut}
      brand={
        <p className="flex min-w-0 items-baseline gap-2.5">
          <span className="font-desk text-lg font-semibold tracking-[-0.01em]">TuronMUN</span>
          <span className="truncate text-sm text-white/75">{committees[0]?.name ? `Chair of ${committees[0].name}` : 'Chair'}</span>
        </p>
      }
      who={chairName}
    >
      <Seo title={`${active.label} · Chair`} />
      {error && (
        <p className="mb-6 flex items-center gap-2 rounded-lg border border-desk-fail/30 bg-desk-fail-wash px-4 py-3 text-sm text-desk-fail" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden /> {error} Reload the page to try again.
        </p>
      )}
      {noCommittee && (
        <p className="mb-6 rounded-lg border border-desk-gold/60 bg-desk-gold-wash px-4 py-3 text-sm text-desk-ink">
          You haven't been assigned a committee yet. Ask the Secretariat to assign you, then reload this page.
        </p>
      )}
      {active.id !== 'command' && active.id !== 'overview' && <PageHeader title={active.label} lede={active.subtitle} />}
      <Outlet context={{ committees, applications, positionPapers, setPositionPapers, loading, assignedDelegates, submittedPapers, noCommittee, pageSubtitle: active.subtitle }} />
    </DeskShell>
  );
}
