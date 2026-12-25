import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmAction } from '@/components/admin/ConfirmDialog';
import { useMedia } from '@/components/media/MediaGate';
import { Loaded, MediaPage, Note, Problem, Spinner, ui } from '@/components/media/MediaUi';
import { driveConnect, driveConnected, driveDisconnect, driveStatus, type DriveStatus } from '@/lib/media';
import { sizeText } from '@/lib/mediaRules';

const STATE = 'media-drive-state';

/** Owners: the Google account that holds the files. Google sends the owner back here with ?code=. */
export default function MediaDrive() {
  const { level } = useMedia();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const code = params.get('code');
  const [coming, setComing] = useState(!!code);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get('error') ? 'Google Drive wasn’t connected. Try again when you’re ready.' : '');
  const [failed, setFailed] = useState<string[]>([]);
  const used = useRef(false);
  const q = useQuery({ queryKey: ['media', 'drive'], queryFn: driveStatus, refetchOnMount: 'always', enabled: level === 'owner' && !coming });

  useEffect(() => {
    if (!code || used.current || level !== 'owner') return;
    used.current = true; // the code works once
    const wanted = sessionStorage.getItem(STATE);
    sessionStorage.removeItem(STATE);
    (async () => {
      try {
        if (!wanted || wanted !== params.get('state')) throw new Error('This link isn’t from a connection you started here. Connect again.');
        const s = await driveConnected(code);
        setFailed(s.failed ?? []);
        cache.setQueryData<DriveStatus>(['media', 'drive'], s);
      } catch (e) { setError((e as Error).message); }
      setComing(false);
      navigate('/tasks/drive', { replace: true });
    })();
  }, [code, level, params, cache, navigate]);

  if (level !== 'owner') return <Navigate to="/tasks" replace />;
  const connect = async () => {
    setBusy(true); setError('');
    try {
      const state = crypto.randomUUID();
      sessionStorage.setItem(STATE, state);
      window.location.assign((await driveConnect(state)).url);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const disconnect = async () => {
    if (!(await confirmAction('Disconnect Google Drive? Nobody can submit or download work until it’s connected again. The files stay in Drive.', { confirmLabel: 'Disconnect', danger: true }))) return;
    setBusy(true); setError('');
    try { cache.setQueryData<DriveStatus>(['media', 'drive'], await driveDisconnect()); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const s = q.data;

  return (
    <MediaPage narrow title="Google Drive" sub="Where the media team’s work is kept" back="/tasks/people">
      {error && <Problem>{error}</Problem>}
      {failed.length > 0 && <Note>Connected. Google couldn’t give {failed.join(', ')} access to the folder: there’s no Google account with that email.</Note>}
      {coming ? <Spinner /> : (
        <Loaded q={q}>
          {s && !s.configured ? <p className="leading-relaxed">The Google keys aren’t on the server yet. The steps are in the project’s guide, MEDIA_DRIVE_SETUP.md.</p>
            : s && s.state === 'off' ? (
              <>
                <p className="leading-relaxed">Connect the Google account that will hold the files. The platform makes a folder, Turon Media, and only sees the files it puts there itself.</p>
                <button type="button" onClick={connect} disabled={busy} className={ui.primary}>Connect Google Drive</button>
              </>
            ) : s && (
              <>
                {s.state === 'broken' && <Note><strong>The connection stopped working.</strong> Connect the same account again.</Note>}
                {s.state === 'full' && <Note><strong>This Drive is full.</strong> Free some space or buy more, then reload this page.</Note>}
                <dl className="grid gap-4">
                  <div><dt className={`text-sm ${ui.muted}`}>Account</dt><dd className="break-all font-semibold">{s.account}</dd></div>
                  {s.used !== undefined && <div><dt className={`text-sm ${ui.muted}`}>Space used</dt><dd className="font-semibold">{sizeText(s.used)}{s.limit ? ` of ${sizeText(s.limit)}` : ''}</dd></div>}
                  <div><dt className={`text-sm ${ui.muted}`}>Folder</dt><dd className="font-semibold">Turon Media</dd></div>
                </dl>
                <div className="flex flex-wrap gap-x-6">
                  <button type="button" onClick={connect} disabled={busy} className={ui.text}>Connect again</button>
                  <button type="button" onClick={disconnect} disabled={busy} className={ui.danger}>Disconnect</button>
                </div>
                <p className={`text-sm leading-relaxed ${ui.muted}`}>If you connect a different account, new work goes there. Files in the old account stay there and can’t be downloaded here any more.</p>
              </>
            )}
        </Loaded>
      )}
    </MediaPage>
  );
}
