import DialogPanel from '@/components/DialogPanel';
import { statusWord } from '@/lib/statusWord';
import React, { useState, useEffect, useCallback } from 'react';
import ApplicantCard from '@/components/admin/ApplicantCard';
import ApplicationManagementModal from '@/components/admin/ApplicationManagementModal';
import { usePhone } from '@/hooks/usePhone';
import AdminLayout from '@/components/admin/AdminLayout';
import { useAdminRole } from '@/hooks/useAdminRole';
import StatTiles from '@/components/admin/StatTiles';
import { supabase } from '@/integrations/supabase/client';
import { isChairApplication } from '@/lib/applications';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { createClient } from '@supabase/supabase-js';
import {
  Users,
  Plus,
  Edit,
  Trash2,
  Mail,
  Globe,
  Key,
  Check,
  XCircle,
  Loader2,
  X,
  Search,
  UserCheck,
  ClipboardList,
  CheckCircle2,
  Clock,
  ChevronDown,
} from 'lucide-react';
import { changedMeanwhile, changedMessage } from '@/lib/changedMeanwhile';
import { useToast } from "@/hooks/use-toast";
import { confirmAction } from '@/components/admin/ConfirmDialog';
import LoadFailed from '@/components/LoadFailed';
import { shortDate, tashkentDate } from '@/lib/tashkentTime';

// Secondary Supabase client — used to create auth users without logging out the current admin session
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

interface Chair {
  id: string;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  last_login: string | null;
  committee_name?: string;
  committee_id?: string;
}

interface Committee {
  id: string;
  name: string;
  chair: string | null;
  co_chair: string | null;
}

const ChairManagement = () => {
  const { toast } = useToast();
  const { isOwner } = useAdminRole();
  const [chairs, setChairs] = useState<Chair[]>([]);
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedChair, setSelectedChair] = useState<Chair | null>(null);

  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'chair',
    committee_id: '',
    user_id: '',
  });

  // ── Chair Applications (from applications table) ─────────────────────────
  interface ChairApp {
    id: string;
    full_name: string;
    email: string;
    telegram_username?: string;
    institution?: string;
    notes?: string;
    status: string;
    created_at: string;
    rolePreference: string;
    committeePreference1: string;
    committeePreference2: string;
    experience: string;
    /** The whole application, for the detail view. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    row: any;
  }
  const phone = usePhone();
  const [openAppId, setOpenAppId] = useState<string | null>(null);
  const [chairApps, setChairApps] = useState<ChairApp[]>([]);
  const [chairAppsLoading, setChairAppsLoading] = useState(true);
  const [chairAppsFailed, setChairAppsFailed] = useState(false);
  const [appStatusFilter, setAppStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [assignModal, setAssignModal] = useState<ChairApp | null>(null);
  const [assignRole, setAssignRole] = useState('chair');
  const [assignCommitteeId, setAssignCommitteeId] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);

  const parseNotes = (notes: string | undefined, label: string) => {
    if (!notes) return '';
    const m = notes.match(new RegExp(`${label}:\\s*(.+)`));
    return m ? m[1].trim() : '';
  };

  const fetchChairApps = useCallback(async () => {
    setChairAppsLoading(true);
    try {
      const season = await getCurrentSeason();
      const { data, error } = await inSeason(supabase.from('applications')
        .select('*'), season)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const apps: ChairApp[] = (data || [])
        .filter((a: any) =>
          isChairApplication(a)
        )
        .map((a: any) => ({
          id: a.id,
          full_name: a.full_name,
          email: a.email,
          telegram_username: a.telegram_username,
          institution: a.institution,
          notes: a.notes,
          status: a.status || 'pending',
          created_at: a.created_at,
          rolePreference: parseNotes(a.notes, 'Role Preference') || 'Chair',
          committeePreference1: a.committee_preference1 || '',
          committeePreference2: a.committee_preference2 || '',
          experience: a.experience || '',
          row: { ...a, status: a.status || 'pending' },
        }));

      setChairApps(apps);
      setChairAppsFailed(false);
    } catch (err: any) {
      console.error('Error fetching chair apps:', err);
      setChairAppsFailed(true);
    } finally {
      setChairAppsLoading(false);
    }
  }, []);

  useEffect(() => { fetchChairApps(); }, [fetchChairApps]);

  const handleRejectApp = async (appId: string) => {
    if (!(await confirmAction('Reject this chair application?', { title: 'Reject chair application', confirmLabel: 'Reject', danger: true }))) return;
    try {
      const changed = await changedMeanwhile('applications', chairApps.filter(a => a.id === appId));
      if (changed.length) { fetchChairApps(); toast({ ...changedMessage(changed), variant: 'destructive' }); return; }
    } catch (err: any) { toast({ title: 'Could not reject', description: err.message, variant: 'destructive' }); return; }
    const { error } = await supabase.from('applications')
      .update({ status: 'rejected', reviewed_at: new Date().toISOString() })
      .eq('id', appId);
    if (error) {
      toast({ title: 'Could not reject', description: error.message, variant: 'destructive' });
      return;
    }
    fetchChairApps();
    toast({ title: 'Application rejected' });
  };

  // Revert any non-pending decision back to pending so the admin can change
  // their mind. Also clears any assigned committee on the corresponding
  // admin_users row (if one was created via Accept & Assign).
  const handleRevertApp = async (app: ChairApp) => {
    if (!(await confirmAction(`Revert ${app.full_name}'s decision back to pending?`, { title: 'Revert decision', confirmLabel: 'Revert' }))) return;
    try {
      const { error } = await supabase.from('applications')
        .update({ status: 'pending', reviewed_at: null })
        .eq('id', app.id);
      if (error) throw error;

      // If Accept & Assign made them a chair, undo that: deactivate the chair
      // account (never a staff account with the same email) and take their
      // name off the committee.
      const { data: chairRows, error: findErr } = await supabase.from('admin_users')
        .select('id, role, committee_id')
        .eq('email', app.email.trim().toLowerCase())
        .in('role', ['chair', 'co_chair']);
      if (findErr) throw findErr;
      for (const row of (chairRows || []) as { id: string; role: string; committee_id: string | null }[]) {
        if (row.committee_id) {
          const field = row.role === 'co_chair' ? 'co_chair' : 'chair';
          const { error } = await supabase.from('committees')
            .update({ [field]: null })
            .eq('id', row.committee_id)
            .eq(field, app.full_name);
          if (error) throw error;
        }
        const { error } = await supabase.from('admin_users')
          .update({ is_active: false, committee_id: null })
          .eq('id', row.id);
        if (error) throw error;
      }

      await fetchChairApps();
      toast({ title: 'Reverted to pending', description: `${app.full_name} is back in the pending queue.` });
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message, variant: 'destructive' });
    }
  };

  // A rejected chair is often still a strong delegate: move the application
  // into the delegate pipeline as pending, instead of asking them to re-apply.
  const handleMakeDelegate = async (app: ChairApp) => {
    if (!(await confirmAction(
      `Move ${app.full_name} into the delegate pipeline? Their application becomes a pending delegate application in Delegates.`,
      { title: 'Make delegate', confirmLabel: 'Make delegate' },
    ))) return;
    const strippedNotes = (app.notes || '')
      .split('\n')
      .filter(line => !line.includes('APPLICATION TYPE: chair'))
      .join('\n')
      .trim();
    const conversionNote = `Converted from a rejected chair application on ${tashkentDate(new Date())}.`;
    const { error } = await supabase.from('applications')
      .update({
        application_type: 'delegate',
        notes: strippedNotes ? `${conversionNote}\n${strippedNotes}` : conversionNote,
        status: 'pending',
        reviewed_at: null,
      })
      .eq('id', app.id);
    if (error) {
      toast({ title: 'Could not convert', description: error.message, variant: 'destructive' });
      return;
    }
    await fetchChairApps();
    toast({ title: 'Moved to Delegates', description: `${app.full_name} is now a pending delegate application.` });
  };

  const handleAcceptAndAssign = async () => {
    if (!assignModal) return;
    if (!assignCommitteeId) {
      toast({ title: 'Please select a committee', variant: 'destructive' }); return;
    }
    setAssignLoading(true);
    try {
      const changed = await changedMeanwhile('applications', [assignModal]);
      if (changed.length) { setAssignModal(null); fetchChairApps(); toast({ ...changedMessage(changed), variant: 'destructive' }); return; }
      // Single SECURITY DEFINER RPC — bypasses RLS on admin_users safely.
      // The function: approves the application, upserts into admin_users,
      // and updates the committee's chair/co_chair name field.
      const { error } = await supabase.rpc('assign_chair_application', {
        p_application_id: assignModal.id,
        p_email:          assignModal.email,
        p_full_name:      assignModal.full_name,
        p_role:           assignRole,
        p_committee_id:   assignCommitteeId,
      });
      if (error) throw error;

      toast({
        title: 'Chair assigned!',
        description: `${assignModal.full_name} assigned as ${assignRole === 'co_chair' ? 'Co-Chair' : 'Chair'}`,
      });
      setAssignModal(null);
      setAssignRole('chair');
      setAssignCommitteeId('');
      fetchChairApps();
      fetchData();
    } catch (err: any) {
      toast({ title: 'Something went wrong', description: err.message, variant: 'destructive' });
    } finally {
      setAssignLoading(false);
    }
  };

  const filteredChairApps = appStatusFilter === 'all'
    ? chairApps
    : chairApps.filter(a => a.status === appStatusFilter);

  // 'existing' = promote existing user, 'new' = create new account
  const [addMode, setAddMode] = useState<'existing' | 'new'>('existing');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<{ id: string; full_name: string; email: string }[]>([]);
  const [selectedExistingUser, setSelectedExistingUser] = useState<{ id: string; full_name: string; email: string } | null>(null);
  const [userSearchLoading, setUserSearchLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch committees first
      const { data: committeesData, error: committeesError } = await supabase
        .from('committees')
        .select('*');

      if (committeesError) throw committeesError;
      setCommittees(committeesData || []);

      // Fetch chairs (admin_users with role chair/co-chair/co_chair)
      const { data: usersData, error: usersError } = await supabase
        .from('admin_users')
        .select('*')
        .in('role', ['chair', 'co-chair', 'co_chair']);

      if (usersError) throw usersError;

      // Map chairs to committees
      const mappedChairs = (usersData || []).map(user => {
        // Find committee where this user is chair or co-chair
        // Note: This relies on name matching which is fragile but consistent with current schema
        const committee = committeesData?.find(c =>
          c.chair === user.full_name || c.co_chair === user.full_name
        );

        return {
          ...user,
          committee_name: committee?.name,
          committee_id: committee?.id
        };
      });

      setChairs(mappedChairs);
      setFailed(false);
    } catch (error: any) {
      console.error('Error fetching data:', error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const searchUsers = useCallback(async (query: string) => {
    if (!query.trim() || query.length < 2) {
      setUserSearchResults([]);
      return;
    }
    setUserSearchLoading(true);
    try {
      // Uses the search_users_for_admin function that searches both
      // auth.users AND applications tables
      const { data } = await supabase
        .rpc('search_users_for_admin', { search_query: query });
      setUserSearchResults((data || []).map((u: any) => ({
        id: u.id,
        full_name: u.full_name || u.email,
        email: u.email,
      })));
    } catch {
      setUserSearchResults([]);
    } finally {
      setUserSearchLoading(false);
    }
  }, []);

  const handleAddChair = async (e: React.FormEvent) => {
    e.preventDefault();

    setActionLoading(true);

    try {
      let userId = '';
      let fullName = formData.full_name;
      let email = formData.email.trim().toLowerCase();

      if (addMode === 'existing') {
        if (!selectedExistingUser) throw new Error('Please search for and select an existing user.');
        userId = selectedExistingUser.id;
        fullName = selectedExistingUser.full_name;
        email = selectedExistingUser.email.trim().toLowerCase();
      } else {
        // Create new user via secondary client (keeps admin session intact)
        const tempClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: { persistSession: false }
        });
        const { data: authData, error: authError } = await tempClient.auth.signUp({
          email,
          password: formData.password,
          options: { data: { full_name: fullName } }
        });
        if (authError) {
          if (authError.message.includes('already registered')) {
            throw new Error("This email is already registered. Switch to the 'Existing User' tab instead.");
          }
          throw authError;
        }
        if (!authData.user) throw new Error('Failed to create user account.');
        userId = authData.user.id;
      }

      // Insert into admin_users
      const { error: dbError } = await supabase
        .from('admin_users')
        .insert({
          id: userId,
          email,
          full_name: fullName,
          role: formData.role,
          committee_id: formData.committee_id || null,
          password_hash: addMode === 'existing' ? 'existing_user' : 'managed_by_auth',
          is_active: true
        });
      if (dbError) throw dbError;

      // Assign to committee if selected
      if (formData.committee_id) {
        const field = formData.role === 'chair' ? 'chair' : 'co_chair';
        const { error: cErr } = await supabase.from('committees').update({ [field]: fullName }).eq('id', formData.committee_id);
        if (cErr) throw new Error(`Account created, but the committee wasn't updated: ${cErr.message}`);
      }

      toast({
        title: addMode === 'existing' ? 'Chair added' : 'Chair account created',
        description: addMode === 'existing' ? `${fullName} is now a ${formData.role === 'co_chair' ? 'co-chair' : 'chair'}` : `${fullName} can now sign in`,
      });

      setShowAddModal(false);
      setFormData({ full_name: '', email: '', password: '', role: 'chair', committee_id: '', user_id: '' });
      setSelectedExistingUser(null);
      setUserSearchQuery('');
      setUserSearchResults([]);
      fetchData();

    } catch (error: any) {
      console.error('Error adding chair:', error);
      toast({
        title: 'Could not add chair',
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleEditChair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChair) return;

    setActionLoading(true);

    try {
      // 1. Update admin_users
      const { error: dbError } = await supabase
        .from('admin_users')
        .update({
          full_name: formData.full_name,
          // Admin access follows the email, so only owners may change it (086).
          ...(isOwner ? { email: formData.email.trim().toLowerCase() } : {}),
          role: formData.role,
          committee_id: formData.committee_id || null,
        })
        .eq('id', selectedChair.id);

      if (dbError) throw dbError;

      // 2. Handle Committee Assignment
      // If committee changed or role changed, we need to update committees table

      // First, remove from old committee if exists
      if (selectedChair.committee_id) {
        // We need to check if they were chair or co-chair in the old committee
        // But since we rely on name matching, we can just check both fields for the OLD name
        const oldCommittee = committees.find(c => c.id === selectedChair.committee_id);
        if (oldCommittee) {
          const updates: any = {};
          if (oldCommittee.chair === selectedChair.full_name) updates.chair = null;
          if (oldCommittee.co_chair === selectedChair.full_name) updates.co_chair = null;

          if (Object.keys(updates).length > 0) {
            const { error: oldErr } = await supabase.from('committees').update(updates).eq('id', selectedChair.committee_id);
            if (oldErr) throw oldErr;
          }
        }
      }

      // Then assign to new committee
      if (formData.committee_id) {
        const updateField = formData.role === 'chair' ? 'chair' : 'co_chair';
        const { error: newErr } = await supabase
          .from('committees')
          .update({ [updateField]: formData.full_name })
          .eq('id', formData.committee_id);
        if (newErr) throw newErr;
      }

      toast({
        title: 'Chair updated',
      });

      setShowEditModal(false);
      fetchData();

    } catch (error: any) {
      console.error('Error updating chair:', error);
      toast({
        title: 'Could not update chair',
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteChair = async (chair: Chair) => {
    if (!(await confirmAction(`Remove ${chair.full_name} as ${chair.role === 'co_chair' ? 'co-chair' : 'chair'}? Their login stays, but they lose chair access.`, { title: 'Remove chair', confirmLabel: 'Remove', danger: true }))) return;

    try {
      // 1. Take their name off their own committee (matched by committee, not
      //    just by name, so someone else with the same name is untouched).
      if (chair.committee_id) {
        const field = chair.role === 'co_chair' ? 'co_chair' : 'chair';
        const { error: cErr } = await supabase.from('committees')
          .update({ [field]: null })
          .eq('id', chair.committee_id)
          .eq(field, chair.full_name);
        if (cErr) throw cErr;
      }
      const id = chair.id;

      // 2. Delete from admin_users
      const { data: removed, error } = await supabase
        .from('admin_users')
        .delete()
        .eq('id', id)
        .select('id');

      if (error) throw error;
      if (!removed?.length) throw new Error('Nothing was removed. You may not have permission.');

      toast({ title: 'Chair removed', description: `${chair.full_name} no longer has chair access.` });

      fetchData();
    } catch (error: any) {
      console.error('Error deleting chair:', error);
      toast({
        title: 'Could not delete chair',
        description: error.message,
        variant: "destructive",
      });
    }
  };

  /** Accept & Assign / Reject / Revert…, by status: in the table, on phones in the opened application. */
  const chairActions = (app: ChairApp) => (
    app.status === 'pending' ? (
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => {
            const rawRole = app.rolePreference.toLowerCase();
            const normalised = rawRole.includes('co') ? 'co_chair' : 'chair';
            setAssignRole(normalised);
            setAssignCommitteeId('');
            setAssignModal(app);
          }}
          className="flex items-center gap-1 px-2 py-1 bg-green-700 text-white text-xs rounded hover:bg-green-800 transition-colors"
        >
          <UserCheck className="h-3 w-3" />
          Accept &amp; Assign
        </button>
        <button
          onClick={() => handleRejectApp(app.id)}
          className="flex items-center gap-1 px-2 py-1 bg-red-100 text-red-700 text-xs rounded hover:bg-red-200 transition-colors"
        >
          <XCircle className="h-3 w-3" />
          Reject
        </button>
      </div>
    ) : app.status === 'approved' ? (
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => {
            const rawRole = app.rolePreference.toLowerCase();
            const normalised = rawRole.includes('co') ? 'co_chair' : 'chair';
            setAssignRole(normalised);
            setAssignCommitteeId('');
            setAssignModal(app);
          }}
          className="flex items-center gap-1 px-2 py-1 bg-panel-100 text-panel-700 text-xs rounded hover:bg-panel-200 transition-colors"
          title="Re-assign to a different committee or role"
        >
          <UserCheck className="h-3 w-3" />
          Reassign
        </button>
        <button
          onClick={() => handleRevertApp(app)}
          className="flex items-center gap-1 px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded hover:bg-gray-200 transition-colors"
          title="Move back to pending and revoke chair access"
        >
          Revert
        </button>
      </div>
    ) : app.status === 'rejected' ? (
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => handleMakeDelegate(app)}
          className="flex items-center gap-1 px-2 py-1 bg-sky-100 text-sky-800 text-xs rounded hover:bg-sky-200 transition-colors"
          title="Move this application into the delegate pipeline"
        >
          Make delegate
        </button>
        <button
          onClick={() => handleRevertApp(app)}
          className="flex items-center gap-1 px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded hover:bg-gray-200 transition-colors"
          title="Move back to pending"
        >
          Revert
        </button>
      </div>
    ) : (
      <span className="text-xs text-gray-400 italic">—</span>
    )
  );

  const openApp = chairApps.find(a => a.id === openAppId) ?? null;

  const openEditModal = (chair: Chair) => {
    setSelectedChair(chair);
    setFormData({
      full_name: chair.full_name,
      email: chair.email,
      password: '', // Don't load password
      role: chair.role,
      committee_id: chair.committee_id || '',
      user_id: '',
    });
    setShowEditModal(true);
  };

  const getStatusColor = (isActive: boolean) => {
    // Inactive is normal between seasons, not an error, so it stays neutral.
    return isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700';
  };

  return (
    <AdminLayout title="Chairs">
      <div className="space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <p className="text-gray-600">Manage committee chairs and their permissions</p>
          </div>
          <button
            onClick={() => {
              setFormData({ full_name: '', email: '', password: '', role: 'chair', committee_id: '', user_id: '' });
              setAddMode('existing');
              setSelectedExistingUser(null);
              setUserSearchQuery('');
              setUserSearchResults([]);
              setShowAddModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-panel-600 text-white rounded-lg hover:bg-panel-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Add Chair
          </button>
        </div>

        {!failed && <StatTiles items={[
          { label: 'Chairs', value: chairs.length },
          { label: 'Active', value: chairs.filter(c => c.is_active).length },
          { label: 'With a committee', value: chairs.filter(c => c.committee_id).length },
          { label: 'Without a committee', value: chairs.filter(c => !c.committee_id).length },
        ]} />}

        {/* ── Chair Applications ─────────────────────────────────────── */}
        <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
          <div className="px-4 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-panel-600" />
              <h2 className="text-lg font-semibold text-gray-900">Chair Applications</h2>
              <span className="ml-1 text-xs bg-panel-100 text-panel-700 rounded-full px-2 py-0.5 font-medium">
                {chairApps.filter(a => a.status === 'pending').length} pending
              </span>
            </div>
            <div className="flex gap-1">
              {(['all', 'pending', 'approved', 'rejected'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setAppStatusFilter(f)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                    appStatusFilter === f
                      ? 'bg-panel-600 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {statusWord(f)}
                </button>
              ))}
            </div>
          </div>
          {phone && !chairAppsLoading && filteredChairApps.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {filteredChairApps.map(app => (
                <ApplicantCard key={app.id} name={app.full_name} onOpen={() => setOpenAppId(app.id)}
                  lines={[app.institution, [app.rolePreference, app.committeePreference1].filter(Boolean).join(' · ')]}
                  status={app.status === 'approved' ? 'Accepted' : app.status}
                  tone={app.status === 'approved' ? 'bg-green-100 text-green-800' : app.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'} />
              ))}
            </ul>
          )}
          <div className={phone && !chairAppsLoading && filteredChairApps.length > 0 ? 'hidden' : 'overflow-x-auto'}>
            <table className="w-full">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Applicant</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role Pref.</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Committee Prefs</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Applied</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {chairAppsLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                      <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
                      Loading applications...
                    </td>
                  </tr>
                ) : chairAppsFailed ? (
                  <tr><td colSpan={6} className="p-0"><LoadFailed what="the chair applications" onRetry={fetchChairApps} className="border-0" /></td></tr>
                ) : filteredChairApps.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                      No {appStatusFilter !== 'all' ? appStatusFilter + ' ' : ''}chair applications found.
                    </td>
                  </tr>
                ) : (
                  filteredChairApps.map(app => (
                    <tr key={app.id} className="hover:bg-gray-50">
                      <td className="px-4 py-4">
                        <button type="button" onClick={() => setOpenAppId(app.id)} className="block !min-h-0 text-left text-sm font-medium text-gray-900 hover:underline">{app.full_name}</button>
                        <div className="text-xs text-gray-500">{app.email}</div>
                        {app.telegram_username && (
                          <div className="text-xs text-gray-400">@{String(app.telegram_username).replace(/^@+/, '')}</div>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-sm text-gray-700">{app.rolePreference || '—'}</span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-xs text-gray-600">1st: {app.committeePreference1 || '—'}</div>
                        <div className="text-xs text-gray-400">2nd: {app.committeePreference2 || '—'}</div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-xs text-gray-500">
                          {shortDate(app.created_at)}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-full ${
                          app.status === 'approved'
                            ? 'bg-green-100 text-green-800'
                            : app.status === 'rejected'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-yellow-100 text-yellow-800'
                        }`}>
                          {app.status === 'approved' ? (
                            <><CheckCircle2 className="h-3 w-3" /> Accepted</>
                          ) : app.status === 'rejected' ? (
                            <><XCircle className="h-3 w-3" /> Rejected</>
                          ) : (
                            <><Clock className="h-3 w-3" /> Pending</>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        {chairActions(app)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Chairs Table */}
        <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full max-md:[&_th:nth-child(2)]:hidden max-md:[&_td:nth-child(2)]:hidden max-md:[&_th:nth-child(3)]:hidden max-md:[&_td:nth-child(3)]:hidden max-md:[&_th:nth-child(5)]:hidden max-md:[&_td:nth-child(5)]:hidden">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Chair</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Committee</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Last Login</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                      <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
                      Loading chairs...
                    </td>
                  </tr>
                ) : failed ? (
                  <tr><td colSpan={6} className="p-0"><LoadFailed what="the chairs" onRetry={fetchData} className="border-0" /></td></tr>
                ) : chairs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                      No chairs found. Click "Add Chair" to create one.
                    </td>
                  </tr>
                ) : (
                  chairs.map((chair) => (
                    <tr key={chair.id} className="hover:bg-gray-50">
                      <td className="px-4 py-4">
                        <div>
                          <div className="text-sm font-medium text-gray-900">{chair.full_name}</div>
                          <div className="text-sm text-gray-500">{chair.email}</div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        {chair.committee_name ? (
                          <div className="flex items-center gap-1">
                            <Globe className="h-3 w-3 text-gray-400" />
                            <span className="text-sm text-gray-900">{chair.committee_name}</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400 italic">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-sm text-gray-900 capitalize">
                          {chair.role === 'co_chair' || chair.role === 'co-chair' ? 'Co-Chair' : chair.role}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(chair.is_active)}`}>
                          {chair.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-sm text-gray-900">
                          {chair.last_login ? shortDate(chair.last_login) : 'Never'}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => openEditModal(chair)}
                            className="p-1 text-panel-600 hover:bg-panel-100 rounded"
                            title="Edit"
                          >
                            <Edit className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteChair(chair)}
                            className="p-1 text-red-600 hover:bg-red-100 rounded"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add Chair Modal */}
        {showAddModal && (
          <div className="!mt-0 fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <DialogPanel label="Add chair" onClose={() => setShowAddModal(false)} className="bg-white rounded-xl max-w-lg w-full shadow-xl">
              <div className="p-6">
                {/* Header */}
                <div className="flex justify-between items-start mb-5">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">Add Chair</h2>
                    <p className="text-sm text-gray-500 mt-0.5">Promote an existing user or create a new account</p>
                  </div>
                  <button onClick={() => setShowAddModal(false)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Tabs */}
                <div className="flex rounded-lg border border-gray-200 p-1 mb-5 bg-gray-50">
                  <button
                    type="button"
                    onClick={() => { setAddMode('existing'); setSelectedExistingUser(null); setUserSearchQuery(''); setUserSearchResults([]); }}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-colors ${addMode === 'existing' ? 'bg-white shadow text-panel-700 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
                      }`}
                  >
                    <UserCheck className="h-4 w-4" />
                    Existing User
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode('new')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-colors ${addMode === 'new' ? 'bg-white shadow text-panel-700 border border-gray-200' : 'text-gray-500 hover:text-gray-700'
                      }`}
                  >
                    <Plus className="h-4 w-4" />
                    New Account
                  </button>
                </div>

                <form onSubmit={handleAddChair} className="space-y-4">
                  {/* EXISTING USER TAB */}
                  {addMode === 'existing' && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Search by name or email</label>
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                          <input
                            type="text"
                            value={userSearchQuery}
                            onChange={(e) => {
                              setUserSearchQuery(e.target.value);
                              setSelectedExistingUser(null);
                              searchUsers(e.target.value);
                            }}
                            className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500 focus:border-transparent"
                            placeholder="Type name or email..."
                          />
                          {userSearchLoading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-gray-400" />}
                        </div>
                      </div>

                      {/* Search Results */}
                      {userSearchResults.length > 0 && !selectedExistingUser && (
                        <div className="border border-gray-200 rounded-lg overflow-hidden divide-y divide-gray-100 max-h-48 overflow-y-auto">
                          {userSearchResults.map(u => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => { setSelectedExistingUser(u); setUserSearchQuery(u.full_name); setUserSearchResults([]); }}
                              className="w-full text-left px-4 py-3 hover:bg-panel-50 transition-colors"
                            >
                              <div className="font-medium text-gray-900 text-sm">{u.full_name}</div>
                              <div className="text-xs text-gray-500">{u.email}</div>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Selected User Card */}
                      {selectedExistingUser && (
                        <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-lg">
                          <div className="w-8 h-8 rounded-full bg-green-600 text-white flex items-center justify-center text-sm font-bold flex-shrink-0">
                            {selectedExistingUser.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900 text-sm">{selectedExistingUser.full_name}</div>
                            <div className="text-xs text-gray-500 truncate">{selectedExistingUser.email}</div>
                          </div>
                          <button type="button" onClick={() => { setSelectedExistingUser(null); setUserSearchQuery(''); }} className="text-gray-400 hover:text-gray-600">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      )}

                      {userSearchQuery.length >= 2 && userSearchResults.length === 0 && !userSearchLoading && !selectedExistingUser && (
                        <p className="text-sm text-gray-500 text-center py-2">No users found. Try the "New Account" tab to create one.</p>
                      )}
                    </div>
                  )}

                  {/* NEW ACCOUNT TAB */}
                  {addMode === 'new' && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                        <input
                          type="text"
                          required
                          value={formData.full_name}
                          onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                          placeholder="Jane Smith"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                        <input
                          type="email"
                          required
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                          placeholder="jane@example.com"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={formData.password}
                          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                          placeholder="Min. 6 characters"
                        />
                      </div>
                    </div>
                  )}

                  {/* Shared fields: Role + Committee */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                      <select
                        value={formData.role}
                        onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                      >
                        <option value="chair">Chair</option>
                        <option value="co_chair">Co-Chair</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Committee</label>
                      <select
                        value={formData.committee_id}
                        onChange={(e) => setFormData({ ...formData, committee_id: e.target.value })}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                      >
                        <option value="">None</option>
                        {committees.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading || (addMode === 'existing' && !selectedExistingUser)}
                      className="px-4 py-2 bg-panel-600 text-white rounded-lg hover:bg-panel-700 disabled:opacity-50 flex items-center gap-2 text-sm"
                    >
                      {actionLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                      {addMode === 'existing' ? 'Promote to Chair' : 'Create Account'}
                    </button>
                  </div>
                </form>
              </div>
            </DialogPanel>
          </div>
        )}

        {openApp && !assignModal && (
          <ApplicationManagementModal application={openApp.row} onClose={() => setOpenAppId(null)} onUpdateStatus={() => {}}
            actions={<div className="max-md:w-full [&_button]:min-h-[44px] [&_button]:rounded-lg [&_button]:px-4 [&_button]:text-sm max-md:[&_button]:flex-1 max-md:[&_button]:justify-center">{chairActions(openApp)}</div>} />
        )}

        {/* Accept & Assign Modal */}
        {assignModal && (
          <div className="!mt-0 fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <DialogPanel label={`Accept and assign ${assignModal.full_name}`} onClose={() => setAssignModal(null)} className="bg-white rounded-xl max-w-md w-full shadow-xl">
              <div className="p-6">
                <div className="flex justify-between items-start mb-5">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">Accept &amp; Assign Chair</h2>
                    <p className="text-sm text-gray-500 mt-0.5">{assignModal.full_name} · {assignModal.email}</p>
                  </div>
                  <button onClick={() => setAssignModal(null)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Assign as Role</label>
                    <select
                      value={assignRole}
                      onChange={e => setAssignRole(e.target.value)}
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                    >
                      <option value="chair">Chair</option>
                      <option value="co_chair">Co-Chair</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Assign to Committee</label>
                    <select
                      value={assignCommitteeId}
                      onChange={e => setAssignCommitteeId(e.target.value)}
                      className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                    >
                      <option value="">Select a committee…</option>
                      {committees.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  {(assignModal.committeePreference1 || assignModal.committeePreference2) && (
                    <div className="bg-panel-50 rounded-lg p-3 text-xs text-panel-700">
                      <p className="font-medium mb-1">Applicant's preferred committees:</p>
                      {assignModal.committeePreference1 && <p>1st choice: {assignModal.committeePreference1}</p>}
                      {assignModal.committeePreference2 && <p>2nd choice: {assignModal.committeePreference2}</p>}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-3 pt-5">
                  <button
                    onClick={() => setAssignModal(null)}
                    className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAcceptAndAssign}
                    disabled={assignLoading || !assignCommitteeId}
                    className="px-4 py-2 bg-green-700 text-white rounded-lg hover:bg-green-800 disabled:opacity-50 flex items-center gap-2 text-sm"
                  >
                    {assignLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    <CheckCircle2 className="h-4 w-4" />
                    Accept &amp; Assign
                  </button>
                </div>
              </div>
            </DialogPanel>
          </div>
        )}

        {/* Edit Chair Modal */}
        {showEditModal && (
          <div className="!mt-0 fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <DialogPanel label="Edit chair" onClose={() => setShowEditModal(false)} className="bg-white rounded-lg max-w-md w-full">
              <div className="p-6">
                <div className="flex justify-between items-start mb-4">
                  <h2 className="text-xl font-semibold">Edit Chair</h2>
                  <button onClick={() => setShowEditModal(false)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <form onSubmit={handleEditChair} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={formData.full_name}
                      onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      readOnly={!isOwner}
                      aria-describedby={isOwner ? undefined : 'chair-email-note'}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500 read-only:bg-gray-50 read-only:text-gray-500"
                    />
                    {!isOwner && <p id="chair-email-note" className="mt-1 text-xs text-gray-500">Only an owner can change the sign-in email.</p>}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                    <select
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                    >
                      <option value="chair">Chair</option>
                      <option value="co_chair">Co-Chair</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Assign to Committee</label>
                    <select
                      value={formData.committee_id}
                      onChange={(e) => setFormData({ ...formData, committee_id: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-panel-500"
                    >
                      <option value="">None</option>
                      {committees.map(committee => (
                        <option key={committee.id} value={committee.id}>{committee.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-end gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowEditModal(false)}
                      className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="px-4 py-2 bg-panel-600 text-white rounded-lg hover:bg-panel-700 disabled:opacity-50 flex items-center gap-2"
                    >
                      {actionLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            </DialogPanel>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default ChairManagement;
