import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { PROGRAMS, errorMessage, fetchCurrentRound } from '@/lib/program';
import { deleteGroup, placeStudent, saveGroup, schoolAdmin, type SchoolGroup } from '@/lib/research';
import { LAST_WEEK, MAY_MISS, TEAM_NUMBERS } from '@/lib/researchSchool';

type Data = NonNullable<Awaited<ReturnType<typeof schoolAdmin>>>;
type Draft = Omit<SchoolGroup, 'id'> & { id?: string };
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';
const primary = 'rounded-lg bg-[#013399] px-4 py-2 text-sm font-semibold text-white hover:bg-[#001644] disabled:opacity-60';
const EMPTY: Draft = { name: '', leader_name: '', leader_email: '', group_url: '' };

/** Admin → Turon Research → School → Groups: workshop groups, their leaders, and which student is where. */
export default function ResearchGroups() {
  const { toast } = useToast();
  const [round, setRound] = useState<string | null | undefined>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState('all');

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetchCurrentRound('research');
      setData(r ? await schoolAdmin(r.id) : null);
      setRound(r?.id ?? null);
    } catch (err) { setError(errorMessage(err)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (f: () => Promise<unknown>) => {
    setBusy(true);
    let ok = true;
    try { await f(); } catch (err) { ok = false; toast({ title: 'Could not save', description: errorMessage(err), variant: 'destructive' }); }
    await load();
    setBusy(false);
    return ok;
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !round) return;
    const clean = { ...draft, name: draft.name.trim(), leader_name: draft.leader_name?.trim() || null, leader_email: draft.leader_email?.trim().toLowerCase() || null, group_url: draft.group_url?.trim() || null };
    if (clean.group_url && !/^https:\/\/t\.me\/\S+$/.test(clean.group_url)) { toast({ title: 'Check the group link', description: 'It should start with https://t.me/', variant: 'destructive' }); return; }
    if (await act(() => saveGroup(round, clean))) { setDraft(null); toast({ title: 'Group saved' }); }
  };
  const remove = async (g: SchoolGroup) => {
    if (await confirmAction('Its teams, everything they wrote and the comments are deleted for good. The students stay, without a group.', { title: `Delete ${g.name}?`, confirmLabel: 'Delete the group', danger: true })) await act(() => deleteGroup(g.id));
  };
  const text = (k: 'name' | 'leader_name' | 'leader_email' | 'group_url', label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="text-sm"><span className="mb-1 block font-medium text-gray-700">{label}</span>
      <input {...props} value={draft?.[k] ?? ''} onChange={e => setDraft(d => d && { ...d, [k]: e.target.value })} className={input} /></label>
  );
  const students = data?.students ?? [];
  const rows = students.filter(s => show === 'all' || (show === 'none' ? !s.group_id : show === 'missed' ? s.missed > MAY_MISS : s.group_id === show));

  return (
    <AdminLayout title="Groups">
      {error ? <p role="alert" className="text-sm text-red-700">{error} <button type="button" onClick={() => void load()} className="underline">Try again</button></p>
        : round === undefined ? <Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading" />
        : !data ? <p className="rounded-lg border bg-white p-5 text-sm text-gray-600">There is no round yet. An owner starts one on the Round page.</p>
        : (
          <div className="space-y-6">
            <p className="max-w-2xl text-sm text-gray-600">{data.week > LAST_WEEK ? 'The School has finished.' : data.week > 0 ? `Week ${data.week} of ${LAST_WEEK}.` : 'The School hasn’t started.'} A group leader signs in with the email you write here and sees only their group. They need no admin account.</p>
            <section className="rounded-lg border bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <h2 className="text-lg font-semibold text-gray-900">Groups</h2>
                {!draft && <button type="button" onClick={() => setDraft(EMPTY)} className={`${primary} inline-flex items-center gap-1.5`}><Plus className="h-4 w-4" aria-hidden /> Add a group</button>}
              </div>
              {draft && (
                <form onSubmit={save} className="border-t border-gray-100 p-4 sm:p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {text('name', 'Group name', { required: true, maxLength: 60, autoFocus: true })}
                    {text('leader_name', 'Leader’s name', { maxLength: 120 })}
                    {text('leader_email', 'Leader’s email', { type: 'email', maxLength: 200 })}
                    {text('group_url', 'Telegram group link (optional)', { type: 'url', placeholder: 'https://t.me/+…', maxLength: 200 })}
                  </div>
                  <div className="mt-4 flex gap-3"><button type="submit" disabled={busy} className={primary}>Save the group</button><button type="button" onClick={() => setDraft(null)} className="px-2 text-sm font-medium text-gray-700 underline">Cancel</button></div>
                </form>
              )}
              {data.groups.length === 0 && !draft && <p className="border-t border-gray-100 p-5 text-sm text-gray-600">No groups yet. About 10–12 students in each works well.</p>}
              <ul className="divide-y divide-gray-100 border-t border-gray-100">
                {data.groups.map(g => (
                  <li key={g.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 sm:px-5">
                    <div className="min-w-0 flex-1 basis-56"><p className="font-medium text-gray-900">{g.name}</p>
                      <p className="break-words text-sm text-gray-600">{g.leader_name || 'No leader yet'}{g.leader_email && `, ${g.leader_email}`}</p></div>
                    <p className="text-sm text-gray-600">{(n => `${n} ${n === 1 ? 'student' : 'students'}`)(students.filter(s => s.group_id === g.id).length)}</p>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setDraft(g)} aria-label={`Edit ${g.name}`} className="rounded-lg p-2.5 text-gray-600 hover:bg-gray-100"><Pencil className="h-4 w-4" aria-hidden /></button>
                      <button type="button" onClick={() => void remove(g)} aria-label={`Delete ${g.name}`} className="rounded-lg p-2.5 text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" aria-hidden /></button>
                    </div>
                  </li>
                ))}
              </ul>
              {data.groups.length > 0 && <p className="border-t border-gray-100 p-4 text-sm sm:px-5"><a href={`${PROGRAMS.research.site}/group`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-[#013399] underline">Open the group leaders’ page <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a><span className="ml-2 text-gray-600">Teams, papers and attendance of every group. Sign in there with this account.</span></p>}
            </section>
            <section className="rounded-lg border bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <h2 className="text-lg font-semibold text-gray-900">Students with a place</h2>
                <label className="text-sm"><span className="sr-only">Show</span>
                  <select value={show} onChange={e => setShow(e.target.value)} className={input}>
                    <option value="all">Everyone ({students.length})</option>
                    <option value="none">Without a group ({students.filter(s => !s.group_id).length})</option>
                    <option value="missed">Missed more than one session ({students.filter(s => s.missed > MAY_MISS).length})</option>
                    {data.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select></label>
              </div>
              {rows.length === 0 ? <p className="border-t border-gray-100 p-5 text-sm text-gray-600">{students.length ? 'Nobody here.' : 'Accept students on the Applications page first.'}</p> : (
                <ul className="divide-y divide-gray-100 border-t border-gray-100">
                  {rows.map(s => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:px-5">
                      <div className="min-w-0 flex-1 basis-56"><p className="font-medium text-gray-900">{s.name}</p>
                        <p className="break-words text-sm text-gray-600">{[s.grade && `Grade ${s.grade}`, s.school, s.region].filter(Boolean).join(', ')}</p>
                        <p className="text-sm text-amber-800">{[!s.committed && 'hasn’t taken the place yet', !s.permission && 'no parent’s permission yet', s.missed > 0 && `missed ${s.missed} ${s.missed === 1 ? 'session' : 'sessions'}`].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase())}</p></div>
                      <select aria-label={`Group of ${s.name}`} disabled={busy} value={s.group_id ?? ''} className={`${input} !w-40`}
                        onChange={async e => {
                          const to = e.target.value || null;
                          if (s.team_no && !(await confirmAction('They leave their team, and the parts they lead become free.', { title: `Move ${s.name}?`, confirmLabel: 'Move' }))) return;
                          await act(() => placeStudent(s.id, to, null));
                        }}>
                        <option value="">No group</option>{data.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                      <select aria-label={`Team of ${s.name}`} disabled={busy || !s.group_id} value={s.team_no ?? ''} className={`${input} !w-28`}
                        onChange={e => { const n = e.target.value; void act(() => placeStudent(s.id, s.group_id, n ? Number(n) : null)); }}>
                        <option value="">No team</option>{TEAM_NUMBERS.map(n => <option key={n} value={n}>Team {n}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
    </AdminLayout>
  );
}
