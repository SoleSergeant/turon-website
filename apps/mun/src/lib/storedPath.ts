const FOLDERS = /^(photos|position_papers)\/[^\s]+$/;

/**
 * The path of a file in the private "applications" bucket, from what a row
 * holds: the path itself, or a full storage address saved before the bucket
 * became private. Null for anything else.
 */
export function storedPath(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  if (FOLDERS.test(v)) return v;
  const m = v.match(/^https:\/\/[^/]+\/storage\/v1\/object\/(?:public|sign)\/applications\/([^?#\s]+)/);
  if (!m) return null;
  try {
    const path = decodeURIComponent(m[1]);
    return FOLDERS.test(path) ? path : null;
  } catch { return null; }
}

/** True when there is something to open: a saved file or an http(s) link. */
export const hasFile = (value: string | null | undefined): boolean =>
  !!storedPath(value) || /^https?:\/\//i.test((value ?? '').trim());
