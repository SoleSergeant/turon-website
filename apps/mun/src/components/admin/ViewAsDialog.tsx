import { useEffect, useRef, useState } from 'react';
import { homePath, LEVEL_HINTS, LEVEL_LABELS, PROJECT_KEY, PROJECT_LABELS, PROJECT_LEVELS, type Level, type ProjectId } from '@/lib/adminNav';
import { startPreview } from '@/lib/adminPreview';
import { adminPath } from '@/lib/adminPath';

const PROJECTS: ProjectId[] = ['mun', 'debate', 'vibe', 'research'];

/**
 * Owner-only picker for "View as". Starting a preview reloads the panel so
 * every page reads the new level from the start.
 */
export default function ViewAsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [project, setProject] = useState<ProjectId>('debate');
  const [role, setRole] = useState<Level>('judge');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const pickProject = (p: ProjectId) => {
    setProject(p);
    setRole(PROJECT_LEVELS[p][0]);
  };

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    startPreview({ project, role });
    try { sessionStorage.setItem(PROJECT_KEY, project); } catch { /* ignore */ }
    const home = homePath([{ project, role }], project) ?? '/today';
    window.location.assign(adminPath(home));
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={e => { if (e.target === ref.current) onClose(); }}
      aria-labelledby="viewas-title"
      className="w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={start} className="space-y-5 p-6">
        <div>
          <h2 id="viewas-title" className="text-lg font-semibold">View the admin as…</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600">
            See the menu, pages and buttons exactly as this level does. Nothing you click is saved or sent.
            The data shown is still read with your Owner access.
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-semibold text-gray-700">Project</legend>
          <div className="flex flex-wrap gap-2">
            {PROJECTS.map(p => (
              <label
                key={p}
                className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold ${project === p ? 'border-panel-600 bg-panel-50 text-panel-800' : 'border-gray-300 bg-white text-gray-700'}`}
              >
                <input type="radio" name="viewas-project" value={p} checked={project === p} onChange={() => pickProject(p)} className="accent-panel-600" />
                {PROJECT_LABELS[p]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-semibold text-gray-700">Level</legend>
          {PROJECT_LEVELS[project].map(l => (
            <label
              key={l}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${role === l ? 'border-panel-600 bg-panel-50' : 'border-gray-300 bg-white'}`}
            >
              <input type="radio" name="viewas-level" value={l} checked={role === l} onChange={() => setRole(l)} className="mt-1 accent-panel-600" />
              <span>
                <span className="block text-sm font-semibold text-gray-900">{LEVEL_LABELS[l]}</span>
                <span className="block text-xs text-gray-600">{LEVEL_HINTS[l]}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
          <button type="submit" className="min-h-10 rounded-lg bg-panel-600 px-4 text-sm font-semibold text-white hover:bg-panel-700">Start preview</button>
        </div>
      </form>
    </dialog>
  );
}
