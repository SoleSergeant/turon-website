import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { can as canWith, legacyRole, type Access, type Level, type Membership } from '@/lib/adminNav';
import { fetchMyMemberships } from '@/lib/program';
import { effectiveMemberships, readPreview, stopPreview, type Preview } from '@/lib/adminPreview';

/** Old single MUN role, still read by pages that check `role === 'sg'`. */
export type AdminRole = 'sg' | 'academics' | 'logistics' | 'registration' | 'judge' | null;

interface RoleSnapshot {
  email: string | null;
  fullName: string | null;
  /** What the panel uses: the preview's level while an owner previews, else the real memberships. */
  memberships: Membership[];
  role: AdminRole;
  /** The signed-in admin's own memberships, whatever the preview. */
  realMemberships: Membership[];
  /** "View as" level, when an owner is previewing. */
  preview: Preview | null;
}

const EMPTY: RoleSnapshot = { email: null, fullName: null, memberships: [], role: null, realMemberships: [], preview: null };

// ── Module-level cache ────────────────────────────────────────────────
// Without this, every AdminLayout / AdminRoute / page that calls
// useAdminRole re-fetches on mount, which races with route changes and
// briefly shows menu items a restricted admin can't open. Resolved once per
// session; cleared on auth-state changes.
let cached: RoleSnapshot | null = null;
let inflight: Promise<RoleSnapshot> | null = null;

const fetchSnapshot = async (): Promise<RoleSnapshot> => {
  // The session is on the device; who it is gets asked from the server, which can fail.
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return EMPTY;
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && !(error.status && error.status >= 400 && error.status < 500)) throw error;
  if (!user?.email) return EMPTY;
  const email = user.email.toLowerCase();

  const [real, { data: row }] = await Promise.all([
    fetchMyMemberships(),
    supabase.from('admin_users').select('full_name, is_active').eq('email', email).eq('is_active', true).maybeSingle(),
  ]);
  // Only an owner can preview; anyone else with a stale preview key loses it.
  const stored = readPreview();
  const memberships = effectiveMemberships(real, stored);
  const preview = memberships === real ? null : stored;
  if (stored && !preview) stopPreview();
  return {
    email,
    fullName: (row as { full_name?: string | null } | null)?.full_name ?? null,
    memberships,
    role: legacyRole(memberships),
    realMemberships: real,
    preview,
  };
};

const getSnapshot = (): Promise<RoleSnapshot> => {
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = fetchSnapshot()
    .then(snap => { cached = snap; inflight = null; return snap; })
    .catch(err => { inflight = null; throw err; });
  return inflight;
};

supabase.auth.onAuthStateChange(event => {
  cached = null;
  inflight = null;
  if (event === 'SIGNED_OUT') stopPreview();
});

/** Forget the cached access (after an owner changes their own memberships). */
export const refreshAdminRole = () => { cached = null; inflight = null; };

/**
 * The signed-in admin's access, from `my_memberships()`:
 *   memberships  [{ project: 'all' | 'mun' | 'debate' | 'vibe' | 'research', role }]
 *   isOwner      an owner passes every check
 *   can(p, r)    true when the admin holds one of `r` in project `p` (or is an owner)
 *   role         the old single MUN role for pages not yet moved over:
 *                owner or MUN lead → 'sg', academics, logistics,
 *                MUN desk → 'registration', debate judge → 'judge'
 * The first call in a session hits Supabase; later calls read the cache.
 */
export function useAdminRole() {
  const [snap, setSnap] = useState<RoleSnapshot>(cached ?? EMPTY);
  const [loading, setLoading] = useState(cached === null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    getSnapshot()
      .then(s => { if (!cancelled) { setSnap(s); setLoading(false); } })
      .catch(() => { if (!cancelled) { setFailed(true); setLoading(false); } });
    return () => { cancelled = true; };
  }, []);

  const isOwner = snap.memberships.some(m => m.project === 'all' && m.role === 'owner');
  const can = (project: Access['project'], roles: Level[]) => canWith(snap.memberships, project, roles);

  return {
    role: snap.role,
    fullName: snap.fullName,
    email: snap.email,
    memberships: snap.memberships,
    realMemberships: snap.realMemberships,
    preview: snap.preview,
    /** The real account is an owner (true during a preview too). */
    isRealOwner: snap.realMemberships.some(m => m.project === 'all' && m.role === 'owner'),
    isOwner,
    can,
    loading,
    /** The access couldn't be read: say so, never treat it as "no access". */
    failed,
  };
}

export const ROLE_LABELS: Record<NonNullable<AdminRole>, string> = {
  sg: 'Secretary-General',
  academics: 'Academics Manager',
  logistics: 'Logistics Manager',
  registration: 'Registration Desk',
  judge: 'Debate Judge',
};
