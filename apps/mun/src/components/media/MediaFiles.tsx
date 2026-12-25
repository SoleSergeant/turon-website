import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchOriginal, MediaError } from '@/lib/media';
import { DOWNLOAD_MAX, driveDownload, driveView, sizeText, type MediaFile, type MediaTask, type MediaVersion } from '@/lib/mediaRules';
import { ui } from './MediaUi';

const saveAs = (file: File) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
};

/** Download and "Open in Drive" for one file. Photos and small videos open the iPhone's save sheet. */
function FileActions({ file, name }: { file: MediaFile; name: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'ready'>('idle');
  const [ready, setReady] = useState<File | null>(null);
  const [error, setError] = useState('');
  const small = file.size <= DOWNLOAD_MAX;

  const save = async (f: File) => {
    // The save sheet is for phones; a computer downloads.
    if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f] }); } catch (e) {
        // The phone wants a fresh tap when the download took long: the button now says "Save".
        if ((e as Error).name === 'NotAllowedError') { setReady(f); setState('ready'); return; }
        if ((e as Error).name !== 'AbortError') saveAs(f);
      }
    } else saveAs(f);
    setState('idle'); setReady(null);
  };
  const get = async () => {
    setError('');
    if (ready) return save(ready);
    setState('busy');
    try { await save(await fetchOriginal(file, name)); } catch (e) { setState('idle'); setError((e as MediaError).message); }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-x-6">
        {small ? (
          <button type="button" onClick={get} disabled={state === 'busy'} className={ui.text}>
            {state === 'busy' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{state === 'busy' ? 'Downloading…' : state === 'ready' ? 'Save to this phone' : 'Download'}
          </button>
        ) : <a href={driveDownload(file.drive_id!)} target="_blank" rel="noopener noreferrer" className={ui.text}>Download</a>}
        <a href={driveView(file.drive_id!)} target="_blank" rel="noopener noreferrer" className={ui.text}>Open in Drive</a>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-[#A3123A]">{error}</p>}
    </div>
  );
}

const extension = (name: string) => /\.[a-z0-9]{1,5}$/i.exec(name)?.[0].toLowerCase() ?? '';

/** The files of one version: pictures, then download links. */
export function VersionFiles({ task, version, thumbs, tile }: { task: MediaTask; version: MediaVersion; thumbs: Record<string, string>; tile: (src?: string) => React.ReactNode }) {
  const pictures = version.files.filter(f => thumbs[f.id]);
  const many = version.files.length > 1;
  return (
    <div className="flex flex-col gap-4">
      {pictures.length > 1
        ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{pictures.map(f => <a key={f.id} href={driveView(f.drive_id!)} target="_blank" rel="noopener noreferrer" aria-label={`Open file ${f.part} in Drive`}><img src={thumbs[f.id]} alt="" className="h-48 w-full lg:h-60 rounded-[10px] bg-[#DDE5F4] object-cover" /></a>)}</div>
        : <div className="flex justify-center">{tile(pictures[0] && thumbs[pictures[0].id])}</div>}
      <ul className={many ? 'divide-y divide-[#D5DEEE] border-y border-[#D5DEEE]' : ''}>
        {version.files.map((f, i) => {
          const name = `${task.title} v${version.n}${many ? ` (${i + 1})` : ''}${extension(f.name)}`.replace(/[/\\]/g, ' ');
          return (
            <li key={f.id} className={many ? 'py-2' : ''}>
              <p className="break-words text-sm text-[#42557E]">{many && `${i + 1}. `}{f.mime.startsWith('video/') ? 'Video' : 'Photo'}, {sizeText(f.size)}</p>
              <FileActions file={f} name={name} />
            </li>
          );
        })}
      </ul>
      {version.files.some(f => f.size > DOWNLOAD_MAX) && <p className={`text-sm ${ui.muted}`}>Large videos download from Google Drive. Sign in there with the email you use here.</p>}
    </div>
  );
}
