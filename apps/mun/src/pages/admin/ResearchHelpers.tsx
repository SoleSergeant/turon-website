import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/program';
import { HELPER_ROLES, deleteHelper, listHelpers, markContacted, type Helper } from '@/lib/research';
import { tashkentDate } from '@/lib/tashkentTime';

const roleName = (r: string) => HELPER_ROLES.find(x => x.id === r)?.title ?? r;

/** Admin → Turon Research → Applications → Helpers: people who offered to mentor, lead a group or review. */
export default function ResearchHelpers() {
  const { toast } = useToast();
  const [rows, setRows] = useState<Helper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try { setRows(await listHelpers()); } catch (err) { setError(errorMessage(err)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (f: () => Promise<unknown>) => {
    try { await f(); } catch (err) { toast({ title: 'Could not save', description: errorMessage(err), variant: 'destructive' }); }
    await load();
  };
  const remove = async (h: Helper) => {
    if (await confirmAction('Their contact and message are deleted for good.', { title: `Delete ${h.full_name}?`, danger: true })) await act(() => deleteHelper(h.id));
  };

  return (
    <AdminLayout title="Helpers">
      <p className="mb-4 max-w-2xl text-sm text-gray-600">People who left their contact on research.turon.one/help. Interview everyone before they work with students.</p>
      {error ? <p role="alert" className="text-sm text-red-700">{error} <button type="button" onClick={() => void load()} className="underline">Try again</button></p>
        : !rows ? <Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading" />
        : rows.length === 0 ? <p className="rounded-lg border bg-white p-5 text-sm text-gray-600">Nobody yet. New names appear here.</p>
        : (
          <ul className="divide-y divide-gray-100 rounded-lg border bg-white shadow-sm">
            {rows.map(h => (
              <li key={h.id} className="flex flex-wrap items-start gap-x-6 gap-y-2 p-4 sm:p-5">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-medium text-gray-900">{h.full_name}</p>
                  <p className="text-sm text-gray-500">{roleName(h.role)}, {tashkentDate(h.created_at)}</p>
                  <p className="mt-1 break-words text-sm text-gray-900">{h.contact}</p>
                  {h.about && <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-700">{h.about}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex min-h-[40px] items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={!!h.contacted_at} onChange={e => void act(() => markContacted(h.id, e.target.checked))} className="h-4 w-4" /> Contacted</label>
                  <button type="button" onClick={() => void remove(h)} aria-label={`Delete ${h.full_name}`} className="rounded-md p-2 text-gray-500 hover:bg-gray-100 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
    </AdminLayout>
  );
}
