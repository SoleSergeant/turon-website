/**
 * Android and desktop Chrome offer "install" once, soon after the page loads and
 * usually before anyone opens the App page: keep the offer until it's needed.
 */
interface InstallEvent extends Event { prompt: () => Promise<unknown> }
let offer: InstallEvent | null = null;
const listeners = new Set<(can: boolean) => void>();
const tell = () => listeners.forEach(f => f(offer !== null));

if (typeof window !== 'undefined' && window.location.hostname.startsWith('admin.')) {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; tell(); });
  window.addEventListener('appinstalled', () => { offer = null; tell(); });
}

export function onInstallPrompt(f: (can: boolean) => void) {
  listeners.add(f);
  f(offer !== null);
  return () => { listeners.delete(f); };
}

export async function promptInstall() {
  const e = offer;
  offer = null; // an offer can be shown only once
  tell();
  await e?.prompt();
}
