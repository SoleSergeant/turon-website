import { supabase } from '@/integrations/supabase/client';
import { safeHref } from './safeUrl';
import { storedPath } from './storedPath';

/**
 * Applicants' files live in the private "applications" bucket. Rows keep the
 * file's path; a link that works for five minutes is made when someone who may
 * read the file opens it (storage policies in 086_security_hardening.sql).
 */
const LINK_SECONDS = 300;

/** A working link for a saved path (or an ordinary http address, unchanged). */
export async function privateFileUrl(value: string | null | undefined): Promise<string | undefined> {
  const path = storedPath(value);
  if (!path) return safeHref(value);
  const { data, error } = await supabase.storage.from('applications').createSignedUrl(path, LINK_SECONDS);
  if (error) throw error;
  return data.signedUrl;
}

/** Open the file in a new tab. The tab is opened first: browsers block one opened after a wait. */
export async function openPrivateFile(value: string | null | undefined): Promise<void> {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const url = await privateFileUrl(value);
    if (!url) throw new Error('This file has no valid address.');
    if (tab) tab.location.replace(url);
    else window.location.assign(url);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
