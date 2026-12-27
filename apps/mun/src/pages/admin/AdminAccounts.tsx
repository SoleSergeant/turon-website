import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Plus, Loader2, Power, Search, UserCog, X } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { refreshAdminRole, useAdminRole } from '@/hooks/useAdminRole';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { LEVEL_HINTS, LEVEL_LABELS, PROJECT_LABELS, PROJECT_LEVELS, type Level, type Scope } from '@/lib/adminNav';
import { addAdminMembership, listAdminMemberships, removeAdminMembership, type MembershipRow, errorMessage } from '@/lib/program';
import LoadFailed from '@/components/LoadFailed';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

const SCOPES: Scope[] = ['all', 'mun', 'debate', 'vibe', 'research', 'team'];
/** What a project lead may hand out in their own project. */
const LEAD_LEVELS: Level[] = ['reviewer', 'desk'];

interface Person { email: string; full_name: string | null; is_active: boolean; memberships: MembershipRow[] }

const chipTone: Record<Scope, string> = {
  all: 'bg-panel-100 text-panel-800',
  mun: 'bg-amber-50 text-amber-800',
  debate: 'bg-red-50 text-red-800',
  vibe: 'bg-violet-50 text-violet-800',
  research: 'bg-teal-50 text-teal-800',
  team: 'bg-blue-50 text-blue-800',
};

const membershipLabel = (m: { project: Scope; role: Level }) =>
  m.project === 'all' ? 'Owner' : `${PROJECT_LABELS[m.project]} · ${LEVEL_LABELS[m.role] ?? m.role}`;

/**
 * Admin accounts. Owners see everyone and give any level; a project lead
 * sees their project's people and adds or removes only Reviewers and Desk
 * there. Chairs are managed on the Chairs page. Someone added here signs in
 * with Google using that email, or with the password set here.
 */
const AdminAccounts = () => {
  const { toast } = useToast();
  const { isOwner, memberships: mine, email: me } = useAdminRole();
  const [rows, setRows] = useState<MembershipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const ledProjects = useMemo(() => mine.filter(m => m.role === 'lead' && m.project !== 'all').map(m => m.project), [mine]);
  const scopes = isOwner ? SCOPES : SCOPES.filter(s => ledProjects.includes(s));
  const levelsFor = (scope: Scope): Level[] => (isOwner ? PROJECT_LEVELS[scope] : PROJECT_LEVELS[scope].filter(l => LEAD_LEVELS.includes(l)));
  const canRemove = (m: MembershipRow) => isOwner || (ledProjects.includes(m.project) && LEAD_LEVELS.includes(m.role));

  const firstScope = scopes.find(s => s !== 'all') ?? scopes[0] ?? 'mun';
  const blankForm = () => ({ email: '', full_name: '', project: firstScope, role: levelsFor(firstScope)[0] ?? 'desk', password: '' });
  const [form, setForm] = useState(blankForm);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setRows(await listAdminMemberships());
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { setForm(blankForm()); }, [isOwner, ledProjects.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const people = useMemo(() => {
    const byEmail = new Map<string, Person>();
    rows.forEach(r => {
      const p = byEmail.get(r.email) ?? { email: r.email, full_name: r.full_name, is_active: r.is_active !== false, memberships: [] };
      p.memberships.push(r);
      byEmail.set(r.email, p);
    });
    const q = search.trim().toLowerCase();
    return [...byEmail.values()]
      .filter(p => !q || [p.email, p.full_name ?? ''].some(v => v.toLowerCase().includes(q)))
      .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email));
  }, [rows, search]);

  const setScope = (project: Scope) => setForm(f => ({ ...f, project, role: levelsFor(project).includes(f.role) ? f.role : levelsFor(project)[0] }));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = form.email.trim().toLowerCase();
    if (!email || !form.full_name.trim()) return;
    setSaving(true);
    try {
      if (form.password) {
        if (form.password.length < 8) throw new Error('Password must be at least 8 characters.');
        // A separate client, so your own session isn't replaced by the new user's.
        const temp = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
        const { error } = await temp.auth.signUp({ email, password: form.password, options: { data: { full_name: form.full_name.trim() } } });
        if (error && !error.message.toLowerCase().includes('already registered')) throw error;
      }
      await addAdminMembership(email, form.full_name, form.project, form.role);
      toast({ title: 'Access added', description: `${form.full_name.trim()} · ${membershipLabel(form)}` });
      if (email === me) refreshAdminRole();
      setForm(blankForm());
      setShowAdd(false);
      await load();
    } catch (err) {
      toast({ title: 'Could not add', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Person, m: MembershipRow) => {
    const who = p.full_name || p.email;
    const last = p.memberships.length === 1;
    if (!(await confirmAction(
      `Remove ${who} as ${membershipLabel(m)}?${last ? ' It is their only access, so they lose the admin panel. Their login stays.' : ''}`,
      { title: 'Remove access', confirmLabel: 'Remove', danger: true },
    ))) return;
    try {
      await removeAdminMembership(m.id);
      setRows(prev => prev.filter(r => r.id !== m.id));
      if (p.email === me) refreshAdminRole();
      toast({ title: 'Access removed' });
    } catch (err) {
      toast({ title: 'Could not remove', description: errorMessage(err), variant: 'destructive' });
    }
  };

  const toggleActive = async (p: Person) => {
    const next = !p.is_active;
    if (!next && !(await confirmAction(`Switch off ${p.full_name || p.email}? All their access stops until an owner switches it back on.`, { title: 'Switch off account', confirmLabel: 'Switch off', danger: true }))) return;
    const { error } = await supabase.from('admin_users').update({ is_active: next }).eq('email', p.email);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    setRows(prev => prev.map(r => (r.email === p.email ? { ...r, is_active: next } : r)));
    toast({ title: next ? 'Account switched on' : 'Account switched off' });
  };

  const input = 'w-full rounded-lg border border-gray-300 px-3 py-2';

  return (
    <AdminLayout title="Admin accounts">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <p className="max-w-2xl text-gray-600">
            {isOwner
              ? 'Who can use the admin panel, and in which projects. Chairs are managed on the Chairs page.'
              : `You can add and remove Reviewers and Desk in ${ledProjects.map(p => PROJECT_LABELS[p]).join(' and ')}. Ask an owner for anything else.`}
          </p>
          {scopes.length > 0 && (
            <button onClick={() => setShowAdd(v => !v)} className="flex shrink-0 items-center gap-2 self-start rounded-lg bg-panel-600 px-4 py-2 text-sm font-medium text-white hover:bg-panel-700">
              <Plus className="h-4 w-4" /> Add access
            </button>
          )}
        </div>

        {showAdd && (
          <form onSubmit={add} className="space-y-4 rounded-lg border bg-white p-5 shadow-sm">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block font-medium text-gray-700">Full name</span>
                <input required value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} className={input} />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-gray-700">Email</span>
                <input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={input} />
                <span className="mt-1 block text-xs text-gray-500">Already listed? Adding gives them one more level.</span>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-gray-700">Where</span>
                <select value={form.project} onChange={e => setScope(e.target.value as Scope)} className={input}>
                  {scopes.map(s => <option key={s} value={s}>{PROJECT_LABELS[s]}</option>)}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-gray-700">Level</span>
                <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as Level })} className={input}>
                  {levelsFor(form.project).map(l => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}
                </select>
                <span className="mt-1 block text-xs text-gray-500">{LEVEL_HINTS[form.role]}</span>
              </label>
              <label className="text-sm sm:col-span-2">
                <span className="mb-1 block font-medium text-gray-700">Password (optional)</span>
                <input type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Leave empty for Google sign-in" className={`${input} sm:max-w-sm`} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">Cancel</button>
              <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-lg bg-panel-600 px-4 py-2 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-50">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Add
              </button>
            </div>
          </form>
        )}

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input aria-label="Search accounts" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or email" className="w-full rounded-lg border border-gray-300 py-2 pl-10 pr-4" />
        </div>

        <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
          ) : loadError ? (
            <LoadFailed what="the accounts" onRetry={load} className="border-0" />
          ) : people.length === 0 ? (
            <p className="py-12 text-center text-gray-500">{rows.length ? 'Nothing matches.' : 'No one yet.'}</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {people.map(p => {
                const isMe = p.email === me;
                return (
                  <li key={p.email} className={`flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center ${p.is_active ? '' : 'bg-gray-50'}`}>
                    <div className="min-w-0 sm:w-64 sm:shrink-0">
                      <p className={`truncate font-medium ${p.is_active ? 'text-gray-900' : 'text-gray-400'}`}>
                        {p.full_name || '—'}{isMe && <span className="ml-2 text-xs font-normal text-gray-400">(you)</span>}
                      </p>
                      <p className="truncate text-xs text-gray-500">{p.email}</p>
                    </div>
                    <ul className="flex flex-1 flex-wrap gap-1.5" aria-label={`Access for ${p.full_name || p.email}`}>
                      {p.memberships.map(m => (
                        <li key={m.id} className={`inline-flex items-center gap-1 rounded-full py-1 pl-2.5 text-xs font-semibold ${canRemove(m) ? 'pr-1' : 'pr-2.5'} ${chipTone[m.project] ?? chipTone.all}`}>
                          {membershipLabel(m)}
                          {canRemove(m) && (
                            <button onClick={() => remove(p, m)} aria-label={`Remove ${membershipLabel(m)} from ${p.full_name || p.email}`} title="Remove" className="rounded-full p-0.5 opacity-70 hover:bg-black/10 hover:opacity-100">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    <div className="flex items-center gap-3 sm:justify-end">
                      {!p.is_active && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-600">Switched off</span>}
                      {isOwner && !isMe && (
                        <button onClick={() => toggleActive(p)} title={p.is_active ? 'Switch off' : 'Switch on'} aria-label={`${p.is_active ? 'Switch off' : 'Switch on'} ${p.full_name || p.email}`} className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                          <Power className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <p className="flex items-center gap-2 text-xs text-gray-500">
          <UserCog className="h-4 w-4 shrink-0" />
          {isOwner ? "The last owner can't be removed. Switching an account off stops all its access at once." : 'Leads and other levels are added by an owner.'}
        </p>
      </div>
    </AdminLayout>
  );
};

export default AdminAccounts;
