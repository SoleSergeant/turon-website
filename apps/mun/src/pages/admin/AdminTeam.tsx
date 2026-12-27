import React, { useEffect, useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { UsersRound, Plus, Pencil, Trash2, EyeOff, Upload, Loader2, ExternalLink, RotateCcw, Mail, X } from 'lucide-react';
import { photoStyle, type TeamMember } from '@/lib/teamPhoto';
import { TEAM_GROUP_KEYS } from '@/components/team/teamGroups';
import { TEAM_URL } from '@/lib/domains';
import { dateToMonth, monthToDate, type ServiceEntry } from '@/lib/teamRecord';
import LoadFailed from '@/components/LoadFailed';

/** Owners-only details (migration 082): dashboard sign-in email and earlier roles. */
type Private = { email: string | null; verify_code: string };
type HistoryDraft = { role: string; team: string; from: string; to: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const CENTRED = { photo_x: 50, photo_y: 50, photo_zoom: 1 };
const blank = (team = 'TuronMUN'): TeamMember =>
  ({ name: '', role: '', team, photo_url: null, link_url: '', sort_order: 0, is_visible: true, is_past: false, ...CENTRED });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const FRAME = 176; // px, size of the square preview

/**
 * Drag the photo to move it, slider to zoom, arrow keys as the keyboard
 * alternative. Shows the big square card and the small circle (past members).
 */
function PhotoFramer({ m, onChange }: { m: TeamMember; onChange: (p: Partial<TeamMember>) => void }) {
  const drag = React.useRef<{ x: number; y: number } | null>(null);
  // Moving the pointer right should move the photo right, i.e. the focus point left.
  const nudge = (dx: number, dy: number) => onChange({
    photo_x: clamp(m.photo_x - (dx / FRAME) * 100 / m.photo_zoom, 0, 100),
    photo_y: clamp(m.photo_y - (dy / FRAME) * 100 / m.photo_zoom, 0, 100),
  });
  const keys: Record<string, [number, number]> = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] };

  return (
    <div className="flex flex-wrap items-end gap-5">
      <div
        role="img"
        aria-label="Photo framing. Drag, or use the arrow keys, to move the photo."
        tabIndex={0}
        className="relative overflow-hidden rounded-xl bg-gray-100 cursor-grab active:cursor-grabbing touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-panel-500"
        style={{ width: FRAME, height: FRAME }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={e => {
          if (!drag.current) return;
          nudge(e.clientX - drag.current.x, e.clientY - drag.current.y);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        onKeyDown={e => { const k = keys[e.key]; if (k) { e.preventDefault(); nudge(k[0], k[1]); } }}
      >
        <img src={m.photo_url!} alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" style={photoStyle(m)} />
      </div>
      <div className="w-11 h-11 rounded-full bg-gray-100 overflow-hidden" title="As a past member">
        <img src={m.photo_url!} alt="" className="w-full h-full object-cover" style={photoStyle(m)} />
      </div>
      <div className="space-y-2 text-sm min-w-[12rem] flex-1">
        <label className="block">
          <span className="font-medium text-gray-700">Zoom</span>
          <input
            type="range" min={1} max={3} step={0.05} value={m.photo_zoom}
            onChange={e => onChange({ photo_zoom: Number(e.target.value) })}
            className="block w-full accent-panel-600"
          />
        </label>
        <p className="text-xs text-gray-500">Drag the photo (or use the arrow keys) to move it.</p>
        <button type="button" onClick={() => onChange(CENTRED)} className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-panel-600">
          <RotateCcw className="h-3.5 w-3.5" /> Reset framing
        </button>
      </div>
    </div>
  );
}

/** iPhone photos (HEIC/HEIF). Browsers other than Safari can't draw them, and some phones send no type. */
const isHeic = (file: File) => /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

/**
 * HEIC → JPEG in the browser. The converter (libheif, ~3 MB) loads only when
 * someone picks a HEIC file. Its "csp" build runs under the app's
 * Content-Security-Policy as it is (the default build's blob worker doesn't).
 */
const fromHeic = async (file: File): Promise<Blob> => {
  const { heicTo } = await import('heic-to/csp');
  try {
    return await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 });
  } catch {
    throw new Error('Could not read this HEIC photo. Export it as JPEG and try again.');
  }
};

/** Phone photos are several MB; shrink to 600px JPEG before upload so the public page stays light. */
const shrink = (file: Blob): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 600 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not read the image'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => reject(new Error('That file is not an image'));
    img.src = URL.createObjectURL(file);
  });

const input = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-panel-500';

const AdminTeam = () => {
  const { toast } = useToast();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<TeamMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [privates, setPrivates] = useState<Record<string, Private>>({});
  const [services, setServices] = useState<Record<string, ServiceEntry[]>>({});
  const [draftEmail, setDraftEmail] = useState('');
  const [draftHistory, setDraftHistory] = useState<HistoryDraft[]>([]);

  const edit = (m: TeamMember) => {
    setDraft({ ...m });
    setDraftEmail(m.id ? privates[m.id]?.email ?? '' : '');
    setDraftHistory((m.id ? services[m.id] ?? [] : []).map(h => ({ role: h.role, team: h.team, from: dateToMonth(h.started_on), to: dateToMonth(h.ended_on) })));
  };

  const fail = (title: string, e: any) => toast({ title, description: e?.message, variant: 'destructive' });

  const fetchAll = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('team_members').select('*').order('team').order('sort_order').order('name');
    setFailed(!!error);
    setMembers(data || []);
    // Owners-only details; missing before migration 082, so failures stay quiet.
    const [{ data: priv }, { data: svc }] = await Promise.all([
      db.from('team_member_private').select('member_id, email, verify_code'),
      db.from('team_service').select('member_id, role, team, started_on, ended_on').order('started_on', { ascending: true, nullsFirst: true }),
    ]);
    setPrivates(Object.fromEntries((priv || []).map((p: Private & { member_id: string }) => [p.member_id, { email: p.email, verify_code: p.verify_code }])));
    const byMember: Record<string, ServiceEntry[]> = {};
    for (const s of (svc || []) as (ServiceEntry & { member_id: string })[]) (byMember[s.member_id] ||= []).push(s);
    setServices(byMember);
    setLoading(false);
  };
  useEffect(() => { fetchAll(); }, []);

  // The page's groups in page order, then any older group names still in use.
  const used = Array.from(new Set(members.map(m => m.team)));
  const teams = [...TEAM_GROUP_KEYS.filter(k => used.includes(k)), ...used.filter(k => !TEAM_GROUP_KEYS.includes(k))];
  const set = (patch: Partial<TeamMember>) => setDraft(d => (d ? { ...d, ...patch } : d));

  const uploadPhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const path = `team/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await supabase.storage.from('resources').upload(path, await shrink(isHeic(file) ? await fromHeic(file) : file), { contentType: 'image/jpeg' });
      if (error) throw error;
      set({ photo_url: supabase.storage.from('resources').getPublicUrl(path).data.publicUrl, ...CENTRED });
    } catch (e) {
      fail('Upload failed', e);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    const row = {
      name: draft.name.trim(),
      role: draft.role?.trim() || null,
      team: draft.team.trim() || 'TuronMUN',
      photo_url: draft.photo_url || null,
      link_url: draft.link_url?.trim() || null,
      sort_order: Number(draft.sort_order) || 0,
      is_visible: draft.is_visible,
      is_past: draft.is_past,
      photo_x: draft.photo_x,
      photo_y: draft.photo_y,
      photo_zoom: draft.photo_zoom,
      joined_on: draft.joined_on || null,
      left_on: draft.left_on || null,
    };
    const email = draftEmail.trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast({ title: 'That email doesn\'t look right', variant: 'destructive' }); return; }
    if (row.joined_on && row.left_on && row.left_on < row.joined_on) { toast({ title: 'Left must be after joined', variant: 'destructive' }); return; }
    const history = draftHistory.filter(h => h.role.trim()).map(h => ({ role: h.role.trim(), team: h.team || 'TuronMUN', started_on: monthToDate(h.from), ended_on: monthToDate(h.to) }));
    if (history.some(h => h.started_on && h.ended_on && h.ended_on < h.started_on)) { toast({ title: 'An earlier role ends before it starts', variant: 'destructive' }); return; }
    if (!row.name) { toast({ title: 'Name is required', variant: 'destructive' }); return; }
    if (row.link_url && !/^https?:\/\//i.test(row.link_url)) {
      toast({ title: 'Link must start with https://', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const res = draft.id
      ? await supabase.from('team_members').update(row).eq('id', draft.id).select('id').single()
      : await supabase.from('team_members').insert(row).select('id').single();
    if (res.error || !res.data) { setSaving(false); fail('Could not save', res.error); return; }
    const id = (res.data as { id: string }).id;
    // The private row is made by a trigger when the person is added.
    const steps = [
      await db.from('team_member_private').upsert({ member_id: id, email: email || null }, { onConflict: 'member_id' }),
      await db.from('team_service').delete().eq('member_id', id),
      ...(history.length ? [await db.from('team_service').insert(history.map(h => ({ ...h, member_id: id })))] : []),
    ];
    setSaving(false);
    const stepError = steps.find((s: { error: unknown }) => s.error)?.error;
    if (stepError) { fail('Saved the person, but not their dashboard details', stepError); fetchAll(); return; }
    toast({ title: draft.id ? 'Saved' : 'Added' });
    setDraft(null);
    fetchAll();
  };

  const remove = async (m: TeamMember) => {
    if (!(await confirmAction(`Remove ${m.name} from the team page?`, { danger: true }))) return;
    const { error } = await supabase.from('team_members').delete().eq('id', m.id);
    if (error) { fail('Could not remove', error); return; }
    setMembers(prev => prev.filter(x => x.id !== m.id));
  };

  return (
    <AdminLayout title="Team">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <p className="text-gray-600">
            People on <a href={TEAM_URL} target="_blank" rel="noreferrer" className="text-panel-600 underline">{TEAM_URL.replace('https://', '')}</a>, grouped as on the page. Lower order numbers come first (put the President and each Project Lead first).
          </p>
          <button onClick={() => edit(blank())} className="flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2 bg-panel-600 text-white rounded-lg text-sm hover:bg-panel-700">
            <Plus className="h-4 w-4" /> Add person
          </button>
        </div>

        {draft && (
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-gray-900">{draft.id ? `Edit ${draft.name}` : 'Add person'}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Name</span>
                <input className={input} value={draft.name} onChange={e => set({ name: e.target.value })} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Role</span>
                <input className={input} value={draft.role || ''} placeholder={draft.is_past ? 'e.g. Project Lead, TuronMUN · 2025' : 'e.g. Director of Media, Project Lead, Team member'} onChange={e => set({ role: e.target.value })} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Group</span>
                <select className={input} value={draft.team} onChange={e => set({ team: e.target.value })}>
                  {Array.from(new Set([...TEAM_GROUP_KEYS, draft.team])).map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Link (optional)</span>
                <input className={input} value={draft.link_url || ''} placeholder="https://instagram.com/…" onChange={e => set({ link_url: e.target.value })} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Order</span>
                <input type="number" className={input} value={draft.sort_order} onChange={e => set({ sort_order: Number(e.target.value) })} />
              </label>
              <label className="flex items-center gap-2 text-sm md:pt-6">
                <input type="checkbox" checked={draft.is_visible} onChange={e => set({ is_visible: e.target.checked })} />
                <span className="text-gray-700">Show on the public page</span>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Joined (month)</span>
                <input type="month" className={input} value={dateToMonth(draft.joined_on)} onChange={e => set({ joined_on: monthToDate(e.target.value) })} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-gray-700">Left (month, former members)</span>
                <input type="month" className={input} value={dateToMonth(draft.left_on)} onChange={e => set({ left_on: monthToDate(e.target.value) })} />
              </label>
              <label className="space-y-1 text-sm md:col-span-2">
                <span className="font-medium text-gray-700">Email for their dashboard</span>
                <input type="email" className={input} value={draftEmail} placeholder="The email they sign in with" onChange={e => setDraftEmail(e.target.value)} />
                <span className="block text-xs text-gray-500">Never shown publicly. With it they can sign in at {TEAM_URL.replace('https://', '')}/dashboard to see their service record and print a letter of service.</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.is_past} onChange={e => set({ is_past: e.target.checked })} />
                <span className="text-gray-700">Former member (shown under "Contributed"; write the year in the role)</span>
              </label>
            </div>
            <fieldset className="space-y-2 rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-sm font-medium text-gray-700">Earlier roles (service record)</legend>
              {draftHistory.length === 0 && <p className="text-xs text-gray-500">None. The current role above is always on the record, from the month they joined.</p>}
              {draftHistory.map((h, i) => {
                const upd = (p: Partial<HistoryDraft>) => setDraftHistory(list => list.map((x, j) => (j === i ? { ...x, ...p } : x)));
                return (
                  <div key={i} className="grid grid-cols-2 gap-2 md:grid-cols-[2fr_1.3fr_1fr_1fr_auto] md:items-end">
                    <label className="col-span-2 text-xs md:col-span-1"><span className="text-gray-600">Role</span><input className={input} value={h.role} placeholder="e.g. Media manager" onChange={e => upd({ role: e.target.value })} /></label>
                    <label className="col-span-2 text-xs md:col-span-1"><span className="text-gray-600">Group</span>
                      <select className={input} value={h.team} onChange={e => upd({ team: e.target.value })}>
                        {Array.from(new Set([...TEAM_GROUP_KEYS, h.team])).map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </label>
                    <label className="text-xs"><span className="text-gray-600">From</span><input type="month" className={input} value={h.from} onChange={e => upd({ from: e.target.value })} /></label>
                    <label className="text-xs"><span className="text-gray-600">To</span><input type="month" className={input} value={h.to} onChange={e => upd({ to: e.target.value })} /></label>
                    <button type="button" onClick={() => setDraftHistory(list => list.filter((_, j) => j !== i))} className="justify-self-start p-2 text-gray-500 hover:text-red-600" aria-label={`Remove earlier role ${i + 1}`}><X className="h-4 w-4" /></button>
                  </div>
                );
              })}
              <button type="button" onClick={() => setDraftHistory(list => [...list, { role: '', team: draft.team || 'TuronMUN', from: '', to: '' }])} className="inline-flex items-center gap-1 text-sm font-medium text-panel-700 hover:underline">
                <Plus className="h-4 w-4" /> Add an earlier role
              </button>
            </fieldset>
            {draft.photo_url && <PhotoFramer m={draft} onChange={set} />}
            <div className="flex items-center gap-4">
              {!draft.photo_url && (
                <div className="w-20 h-20 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <UsersRound className="h-8 w-8 text-gray-300" />
                </div>
              )}
              <label className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm hover:bg-gray-50 cursor-pointer">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {draft.photo_url ? 'Change photo' : 'Upload photo'}
                <input type="file" accept="image/*,.heic,.heif,image/heic,image/heif" className="sr-only" disabled={uploading} onChange={e => { uploadPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {draft.photo_url && (
                <button onClick={() => set({ photo_url: null })} className="text-sm text-red-600 hover:underline">Remove photo</button>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={save} disabled={saving || uploading} className="px-4 py-2 bg-panel-600 text-white rounded-lg text-sm hover:bg-panel-700 disabled:opacity-50">
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button onClick={() => setDraft(null)} className="px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Cancel</button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="text-center py-16 text-gray-400">Loading…</div>
        ) : failed ? (
          <LoadFailed what="the team list" onRetry={fetchAll} />
        ) : members.length === 0 ? (
          <div className="text-center py-16 text-gray-500 bg-white rounded-xl border border-gray-200">No one yet. Add the first person.</div>
        ) : (
          teams.map(t => (
            <div key={t}>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-2">{t}</h2>
              <ul className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
                {members.filter(m => m.team === t).map(m => (
                  <li key={m.id} className="flex items-center gap-3 p-3">
                    <div className="w-10 h-10 rounded-full bg-gray-100 overflow-hidden shrink-0">
                      {m.photo_url && <img src={m.photo_url} alt="" className="w-full h-full object-cover" style={photoStyle(m)} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-gray-900 truncate flex items-center gap-2">
                        {m.name}
                        {m.is_past && <span className="text-xs font-medium text-amber-800 bg-amber-50 rounded px-1.5">Former</span>}
                        {!m.is_visible && <EyeOff className="h-3.5 w-3.5 text-gray-400" aria-label="Hidden" />}
                        {m.link_url && <ExternalLink className="h-3.5 w-3.5 text-gray-400" aria-label="Has link" />}
                        {m.id && privates[m.id]?.email && <Mail className="h-3.5 w-3.5 text-gray-400" aria-label="Has a dashboard email" />}
                      </p>
                      <p className="text-sm text-gray-500 truncate">{m.role || '—'} · order {m.sort_order}</p>
                    </div>
                    <button onClick={() => edit(m)} className="p-2 text-gray-500 hover:text-panel-600" aria-label={`Edit ${m.name}`}><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(m)} className="p-2 text-gray-500 hover:text-red-600" aria-label={`Remove ${m.name}`}><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminTeam;
