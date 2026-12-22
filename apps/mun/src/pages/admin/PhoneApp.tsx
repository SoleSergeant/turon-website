import React, { useEffect, useState } from 'react';
import { Bell, Check, Download, Loader2, Smartphone, Upload } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { useToast } from '@/hooks/use-toast';
import { useAdminRole } from '@/hooks/useAdminRole';
import { isIos, topicsFor } from '@/lib/adminApp';
import { onInstallPrompt, promptInstall } from '@/lib/installPrompt';
import { fetchRelease, publishRelease, releaseLink, type Release } from '@/lib/appRelease';
import { disablePush, loadPush, pushSupported, savePush } from '@/lib/push';

const installed = () => window.matchMedia('(display-mode: standalone)').matches
  || (navigator as { standalone?: boolean }).standalone === true;

const message = (e: unknown) => (e as { message?: string })?.message || 'Something went wrong. Please try again.';

/** Admin → App and notifications (every level): install Turon Admin, choose what this device hears about. */
export default function PhoneApp() {
  return (
    <AdminLayout title="App and notifications">
      <div className="max-w-2xl space-y-6">
        <AndroidApp />
        <Install />
        <Notifications />
      </div>
    </AdminLayout>
  );
}

const Card = ({ icon: Icon, title, children }: { icon: typeof Bell; title: string; children: React.ReactNode }) => (
  <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
    <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900"><Icon className="h-5 w-5 text-panel-600" aria-hidden="true" /> {title}</h2>
    {children}
  </section>
);

/** The real Android app (apps/admin-app): admins download it here, Owners put new versions here. */
function AndroidApp() {
  const { toast } = useToast();
  const { isOwner, preview } = useAdminRole();
  const [release, setRelease] = useState<Release | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<'get' | 'put' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const load = () => fetchRelease().then(r => { setRelease(r); setFailed(false); }).catch(() => setFailed(true));
  useEffect(() => { load(); }, []);
  if (!release && !isOwner && !failed) return null;

  const get = async () => {
    setBusy('get');
    try { window.location.assign(await releaseLink(release!)); }
    catch (e) { toast({ title: "Couldn't start the download", description: message(e), variant: 'destructive' }); }
    finally { setBusy(null); }
  };
  const put = async () => {
    setBusy('put');
    try {
      const r = await publishRelease(file!);
      setFile(null);
      await load();
      toast({ title: `Version ${r.version_name} is ready for admins` });
    } catch (e) { toast({ title: "Couldn't add the version", description: message(e), variant: 'destructive' }); }
    finally { setBusy(null); }
  };

  return (
    <Card icon={Smartphone} title="Turon Admin for Android">
      {failed ? <p role="alert" className="mt-2 text-sm text-red-700">Could not check for the app. Reload the page to try again.</p> : release ? (
        <>
          <p className="mt-2 text-sm text-gray-700">Version {release.version_name}. Open this page on your Android phone and download the app, then open the file. The first time, Android asks you to allow installing apps from your browser.</p>
          <button type="button" onClick={get} disabled={!!busy} className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-panel-600 px-5 text-sm font-semibold text-white hover:bg-panel-700 disabled:opacity-60">
            {busy === 'get' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />} Download for Android
          </button>
        </>
      ) : <p className="mt-2 text-sm text-gray-700">No version has been added yet.</p>}
      {isOwner && (
        <div className="mt-5 border-t border-gray-200 pt-4">
          <label htmlFor="apk" className="block text-sm font-semibold text-gray-900">Add a new version</label>
          <p className="mt-1 text-sm text-gray-600">Choose the file as you received it, for example TuronAdmin-1.0.0-1.apk.</p>
          <input key={release?.version_code ?? 0} id="apk" type="file" accept=".apk,application/vnd.android.package-archive" disabled={!!busy || !!preview} onChange={e => setFile(e.target.files?.[0] ?? null)} className="mt-2 block w-full text-sm" />
          {file && (
            <button type="button" onClick={put} disabled={!!busy || !!preview} className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60">
              {busy === 'put' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />} {busy === 'put' ? 'Uploading…' : 'Give it to admins'}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function Install() {
  const [canPrompt, setCanPrompt] = useState(false);
  useEffect(() => onInstallPrompt(setCanPrompt), []);
  const ios = isIos(navigator.userAgent, navigator.maxTouchPoints);

  if (installed()) {
    return (
      <Card icon={Smartphone} title="Turon Admin app">
        <p className="mt-2 flex items-center gap-2 text-sm text-gray-700"><Check className="h-4 w-4 text-green-600" aria-hidden="true" /> You're using the app.</p>
      </Card>
    );
  }
  return (
    <Card icon={Smartphone} title="Install the web version">
      <p className="mt-2 text-sm text-gray-700">Get its own icon and open it full screen, like any other app.</p>
      {canPrompt ? (
        <button type="button" onClick={promptInstall} className="mt-4 min-h-[44px] rounded-lg bg-panel-600 px-5 text-sm font-semibold text-white hover:bg-panel-700">Install</button>
      ) : ios ? (
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-gray-800">
          <li>Open admin.turon.one in Safari.</li>
          <li>Tap the Share button, then <strong>Add to Home Screen</strong>.</li>
          <li>Open Turon Admin from the home screen and sign in once more.</li>
        </ol>
      ) : (
        <p className="mt-3 text-sm text-gray-800">Open your browser's menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
      )}
    </Card>
  );
}

function Notifications() {
  const { toast } = useToast();
  const { memberships, preview } = useAdminRole();
  const topics = topicsFor(memberships);
  const [on, setOn] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const supported = pushSupported();

  useEffect(() => {
    if (!supported) { setLoading(false); return; }
    loadPush().then(setOn).catch(e => setFailed(message(e))).finally(() => setLoading(false));
  }, [supported]);

  if (!topics.length) {
    return <Card icon={Bell} title="Notifications"><p className="mt-2 text-sm text-gray-700">There are no notifications for your level.</p></Card>;
  }

  const change = async (next: string[] | null) => {
    if (busy) return;
    const before = on;
    setBusy(true);
    setFailed(null);
    setOn(next);
    try {
      if (next === null) await disablePush();
      else await savePush(next);
    } catch (e) {
      setOn(before);
      toast({ title: 'Could not change notifications', description: message(e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const ios = isIos(navigator.userAgent, navigator.maxTouchPoints);
  const groups = [...new Set(topics.map(t => t.group))];
  return (
    <Card icon={Bell} title="Notifications on this device">
      {!supported ? (
        <p className="mt-2 text-sm text-gray-700">
          {ios && !installed() ? 'On an iPhone or iPad, notifications work once Turon Admin is on your home screen. Install it first, then open this page in the app.'
            : 'This browser can\'t show notifications for Turon Admin.'}
        </p>
      ) : loading ? (
        <Loader2 className="mt-4 h-5 w-5 animate-spin text-gray-400" aria-label="Loading" />
      ) : (
        <>
          <p className="mt-2 text-sm text-gray-700">They say which project and how many, never anyone's name. New items of one kind are grouped, at most one notification every 10 minutes.</p>
          {failed && <p role="alert" className="mt-3 text-sm text-red-700">Could not load your settings: {failed}</p>}
          {on === null ? (
            <button type="button" disabled={busy || !!preview} onClick={() => change(topics.map(t => t.id))}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-panel-600 px-5 text-sm font-semibold text-white hover:bg-panel-700 disabled:opacity-60">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Turn on notifications
            </button>
          ) : (
            <>
              {groups.map(g => (
                <fieldset key={g} className="mt-5">
                  <legend className="text-sm font-semibold text-gray-900">{g}</legend>
                  <div className="mt-1 divide-y divide-gray-100">
                    {topics.filter(t => t.group === g).map(t => (
                      <label key={t.id} className="flex min-h-[48px] cursor-pointer items-center justify-between gap-4 text-sm text-gray-800">
                        {t.label}
                        <input type="checkbox" checked={on.includes(t.id)} disabled={busy || !!preview} className="h-5 w-5 shrink-0 accent-panel-600"
                          onChange={e => change(e.target.checked ? [...on, t.id] : on.filter(x => x !== t.id))} />
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <button type="button" disabled={busy || !!preview} onClick={() => change(null)} className="mt-4 min-h-[44px] text-sm font-medium text-gray-600 underline underline-offset-2 disabled:opacity-60">Turn off on this device</button>
            </>
          )}
          {preview && <p className="mt-3 text-sm text-gray-600">Exit the preview to change notifications.</p>}
        </>
      )}
    </Card>
  );
}
