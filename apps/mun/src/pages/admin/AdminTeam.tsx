import React, { useEffect, useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { UsersRound, Plus, Pencil, Trash2, EyeOff, Upload, Loader2, ExternalLink, RotateCcw } from 'lucide-react';
import { photoStyle, type TeamMember } from '@/lib/teamPhoto';
import { TEAM_GROUP_KEYS } from '@/components/team/teamGroups';
import { TEAM_URL } from '@/lib/domains';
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

/** Phone photos are several MB; shrink to 600px JPEG before upload so the public page stays light. */
const shrink = (file: File): Promise<Blob> =>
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
  const [draft, setDraft] = useState<TeamMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fail = (title: string, e: any) => toast({ title, description: e?.message, variant: 'destructive' });

  const fetchAll = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('team_members').select('*').order('team').order('sort_order').order('name');
    if (error) fail('Could not load the team (has migration 046 been run?)', error);
    setMembers(data || []);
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
      const { error } = await supabase.storage.from('resources').upload(path, await shrink(file), { contentType: 'image/jpeg' });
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
    };
    if (!row.name) { toast({ title: 'Name is required', variant: 'destructive' }); return; }
    if (row.link_url && !/^https?:\/\//i.test(row.link_url)) {
      toast({ title: 'Link must start with https://', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const { error } = draft.id ? await supabase.from('team_members').update(row).eq('id', draft.id) : await supabase.from('team_members').insert(row);
    setSaving(false);
    if (error) { fail('Could not save', error); return; }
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
          <button onClick={() => setDraft(blank())} className="flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2 bg-panel-600 text-white rounded-lg text-sm hover:bg-panel-700">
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
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={draft.is_past} onChange={e => set({ is_past: e.target.checked })} />
                <span className="text-gray-700">Former member (shown under "Contributed"; write the year in the role)</span>
              </label>
            </div>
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
                <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={e => { uploadPhoto(e.target.files?.[0]); e.target.value = ''; }} />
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
                      </p>
                      <p className="text-sm text-gray-500 truncate">{m.role || '—'} · order {m.sort_order}</p>
                    </div>
                    <button onClick={() => setDraft({ ...m })} className="p-2 text-gray-500 hover:text-panel-600" aria-label={`Edit ${m.name}`}><Pencil className="h-4 w-4" /></button>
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
