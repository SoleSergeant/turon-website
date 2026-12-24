/**
 * Sends a file to Google Drive in pieces, straight from the phone, and carries on after a break
 * (locked screen, lost signal). If the browser may not send to Google at all, the pieces go
 * through our own server. Pure: sending and waiting are passed in (tests/mediaUpload.test.ts).
 */
export const PIECE = 8 * 1024 * 1024; // Google wants multiples of 256 KB

export interface Answer { status: number; range?: string | null }
/** Sends one piece ("bytes 0-9/100") or, without a blob, asks how far it got ("bytes *\/100"). Rejects when there is no answer. */
export type Send = (contentRange: string, piece: Blob | null, onBytes: (sent: number) => void, signal?: AbortSignal) => Promise<Answer>;

/** The address no longer works: start this file again with a new one. */
export class UploadExpired extends Error { constructor() { super('The upload has to start again.'); this.name = 'UploadExpired'; } }
/** Too many breaks in a row. Trying again later continues where it stopped. */
export class UploadStopped extends Error { constructor() { super('The upload stopped. Check your internet and try again.'); this.name = 'UploadStopped'; } }

interface Options {
  blob: Blob;
  direct: Send;
  relay: Send;
  /** An earlier try may have sent some of it. */
  resumed?: boolean;
  onProgress?: (part: number) => void;
  signal?: AbortSignal;
  wait?: (ms: number) => Promise<void>;
}

const TRIES = 8;

export async function uploadFile({ blob, direct, relay, resumed = false, onProgress, signal, wait = ms => new Promise(r => setTimeout(r, ms)) }: Options): Promise<void> {
  const total = blob.size;
  let at = 0;
  let asking = resumed;
  let fails = 0;
  let deaf = 0; // direct tries in a row where not one byte left the phone
  let directWorks = false;
  let viaUs = false;

  while (true) {
    signal?.throwIfAborted();
    let moved = 0;
    let answer: Answer | null = null;
    const end = Math.min(at + PIECE, total);
    try {
      if (asking) {
        // Always through our server: a browser may be kept from reading Google's Range header.
        answer = await relay(`bytes */${total}`, null, () => {}, signal);
      } else {
        answer = await (viaUs ? relay : direct)(`bytes ${at}-${end - 1}/${total}`, blob.slice(at, end), n => {
          moved = n;
          onProgress?.(Math.min((at + n) / total, 0.999));
        }, signal);
      }
    } catch (e) {
      signal?.throwIfAborted();
      if (e instanceof UploadExpired) throw e;
      if (!asking && !viaUs) deaf = moved ? 0 : deaf + 1;
    }

    if (answer) {
      const { status, range } = answer;
      if (status === 200 || status === 201) { onProgress?.(1); return; }
      if (status === 404 || status === 410) throw new UploadExpired();
      if (status === 308) {
        const known = /-(\d+)$/.exec(range ?? '');
        const next = known ? Number(known[1]) + 1 : asking ? 0 : end;
        if (!asking && !viaUs) directWorks = true;
        if (asking && !viaUs && !directWorks && deaf >= 2) viaUs = true; // we have internet, but Google won't take it from this browser
        if (next > at) fails = 0;
        const stuck = !asking && next <= at;
        at = next;
        onProgress?.(Math.min(at / total, 0.999));
        if (!stuck) { asking = false; continue; }
      }
    }
    // No answer, a busy server, or no progress: wait, then ask how far it got.
    if (++fails >= TRIES) throw new UploadStopped();
    asking = true;
    await wait(Math.min(1000 * 2 ** (fails - 1), 20_000));
  }
}

/** One request with upload progress (fetch has none). */
export const xhrSend = (method: 'PUT', url: string, headers: () => Promise<Record<string, string>> | Record<string, string>, rangeHeader: string, read: (xhr: XMLHttpRequest) => Answer): Send =>
  async (contentRange, piece, onBytes, signal) => {
    const all = { ...(await headers()), [rangeHeader]: contentRange };
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      Object.entries(all).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.timeout = 180_000; // a paused iPhone page can leave a request hanging
      xhr.upload.onprogress = e => onBytes(e.loaded);
      const stop = () => xhr.abort();
      const done = () => signal?.removeEventListener('abort', stop);
      xhr.onload = () => { done(); try { resolve(read(xhr)); } catch (e) { reject(e); } };
      xhr.onerror = xhr.ontimeout = xhr.onabort = () => { done(); reject(new TypeError('No answer')); };
      signal?.addEventListener('abort', stop);
      xhr.send(piece);
    });
  };
