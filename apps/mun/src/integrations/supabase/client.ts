
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { DATA_CHANGED_EVENT, PREVIEW_BLOCKED, PREVIEW_BLOCKED_EVENT, isDataWrite, isPreviewing, isWrite } from '@/lib/adminPreview';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "";
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

// We rely on actual Supabase session logic for authentication

/**
 * Every request goes through here. While an owner previews the admin as
 * another level ("View as"), writes are answered locally with a 403 and never
 * reach Supabase. After a real write, the admin menu counts are refreshed.
 */
const turonFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (isPreviewing() && isWrite(method, url)) {
    window.dispatchEvent(new CustomEvent(PREVIEW_BLOCKED_EVENT));
    return new Response(JSON.stringify({ message: PREVIEW_BLOCKED, error: PREVIEW_BLOCKED, code: 'PREVIEW', details: null, hint: null }), {
      status: 403, headers: { 'Content-Type': 'application/json' },
    });
  }
  const res = await fetch(input, init);
  if (res.ok && isDataWrite(method, url)) window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  return res;
};

// Configure Supabase client with additional options for better reliability
export const supabase = createClient<Database>(
  SUPABASE_URL, 
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
    global: {
      fetch: turonFetch,
      headers: {
        'x-application-name': 'TuronMUN-website',
        'Accept': 'application/json',
      },
    },
  }
);


// Helper function to check current auth state
export const checkAuthState = async () => {
  try {
    // Check for real Supabase session
    const { data: { session }, error } = await supabase.auth.getSession();
    if (session && !error) {
      return { isAuthenticated: true, user: session.user };
    }

    return { isAuthenticated: false, user: null };
  } catch (error) {
    return { isAuthenticated: false, user: null };
  }
};

// Helper function to sign out
export const signOut = async () => {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    localStorage.removeItem('admin_session');
    return { success: true, message: 'Signed out successfully' };
  } catch (error: any) {
    console.error('Sign out error:', error.message);
    return { success: false, message: error.message };
  }
};
