import { supabase } from '@/integrations/supabase/client';

/** Versions of the Android app (088): a private file only admins can download. */
export interface Release { version_code: number; version_name: string; notes: string | null; path: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const BUCKET = 'admin-app';

export async function fetchRelease(): Promise<Release | null> {
  const { data, error } = await db.from('app_releases').select('version_code, version_name, notes, path').order('version_code', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export async function releaseLink(r: Release): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(r.path, 3600, { download: `TuronAdmin-${r.version_name}.apk` });
  if (error) throw error;
  return data.signedUrl;
}

/** "TuronAdmin-1.0.0-1.apk" → version 1.0.0, number 1. Browsers may add " (1)" to a repeated download. */
export function parseApkName(name: string): { version_name: string; version_code: number } | null {
  const m = /^TuronAdmin-(\d+\.\d+\.\d+)-(\d+)(?: ?\(\d+\))?\.apk$/.exec(name);
  return m && Number(m[2]) > 0 ? { version_name: m[1], version_code: Number(m[2]) } : null;
}

export async function publishRelease(file: File): Promise<Release> {
  const v = parseApkName(file.name);
  if (!v) throw new Error('This file name has no version. Choose the file as you received it, like TuronAdmin-1.0.0-1.apk.');
  const now = await fetchRelease();
  if (now && now.version_code >= v.version_code) throw new Error(`Version ${now.version_name} is already there, and this one isn't newer.`);
  const path = `TuronAdmin-${v.version_name}-${v.version_code}-${Date.now()}.apk`;
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: 'application/vnd.android.package-archive' });
  if (up.error) throw up.error;
  const { error } = await db.from('app_releases').insert({ ...v, path });
  if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
  return { ...v, notes: null, path };
}
