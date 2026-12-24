/** Media tasks in the browser: uploads, downloads and previews. Everything else is in mediaApi.ts. */
import { supabase } from '@/integrations/supabase/client';
import { drive, MediaError, NO_NET } from '@/lib/mediaApi';
import { uploadFile, UploadExpired, xhrSend } from '@/lib/mediaUpload';
import type { MediaFile } from '@/lib/mediaRules';

export * from '@/lib/mediaApi';

const FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/media-drive`;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const headers = async () => {
  const { data } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token ?? ''}`, apikey: KEY };
};

// ── Files ──
/** Waits, and then on until the page is in front and online: iPhones pause pages in the background. */
const wait = async (ms: number) => {
  await new Promise(r => setTimeout(r, ms));
  while (document.hidden || !navigator.onLine) {
    await new Promise<void>(r => {
      const go = () => { document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); r(); };
      document.addEventListener('visibilitychange', go);
      window.addEventListener('online', go);
    });
  }
};

/** Puts one file into Drive. `onId` gives its row as soon as there is one. */
export async function sendToDrive(task: string, file: File, mime: string, o: { onId: (id: string) => void; onProgress: (part: number) => void; signal: AbortSignal }): Promise<string> {
  for (let turn = 0; ; turn++) {
    const { file: id, url, resumed } = await drive<{ file: string; url: string; resumed: boolean }>('start', { task, name: file.name, mime, size: file.size, restart: turn > 0 });
    o.signal.throwIfAborted();
    o.onId(id);
    try {
      await uploadFile({
        blob: file, resumed, wait, signal: o.signal, onProgress: o.onProgress,
        direct: xhrSend('PUT', url, () => ({}), 'Content-Range', x => ({ status: x.status, range: x.status === 308 ? x.getResponseHeader('Range') : null })),
        relay: xhrSend('PUT', `${FN}?file=${id}`, headers, 'X-Content-Range', x => {
          const a = JSON.parse(x.responseText || '{}');
          if (a.code === 'restart') throw new UploadExpired();
          if (x.status !== 200) throw new Error('relay');
          return a;
        }),
      });
      await drive('finish', { file: id });
      return id;
    } catch (e) {
      const again = e instanceof UploadExpired || (e instanceof MediaError && (e.code === 'restart' || e.code === 'incomplete'));
      if (!again || turn >= 2) throw e;
    }
  }
}
export const discardFile = (id: string) => drive('discard', { file: id });

export async function fetchOriginal(f: Pick<MediaFile, 'id' | 'name' | 'mime'>, name: string): Promise<File> {
  let res: Response;
  try { res = await fetch(`${FN}?file=${f.id}`, { headers: await headers() }); } catch { throw new MediaError(NO_NET); }
  if (!res.ok) { const a = await res.json().catch(() => ({})); throw new MediaError(a.error || 'Could not download the file.', a.code); }
  return new File([await res.blob()], name, { type: f.mime });
}

/** A small picture of a photo or of a video's start, under 200 KB; null when the browser can't read the file. */
export async function makePreview(file: File, mime: string): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    let source: CanvasImageSource, w: number, h: number;
    if (mime.startsWith('video/')) {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
      await new Promise<void>((ok, no) => {
        const timer = setTimeout(() => no(new Error('slow')), 10_000);
        v.onerror = () => { clearTimeout(timer); no(new Error('unreadable')); };
        v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
        v.onseeked = () => { clearTimeout(timer); ok(); };
        v.load();
      });
      source = v; w = v.videoWidth; h = v.videoHeight;
    } else {
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img; w = img.naturalWidth; h = img.naturalHeight;
    }
    for (const max of [960, 640, 400]) {
      const k = Math.min(1, max / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.8));
      if (blob && blob.size < 200 * 1024) return blob;
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
/** Without it the page shows a plain tile, so a failure is no problem. */
export const savePreview = (id: string, picture: Blob) =>
  supabase.storage.from('media-previews').upload(`${id}.jpg`, picture, { contentType: 'image/jpeg' }).catch(() => {});
