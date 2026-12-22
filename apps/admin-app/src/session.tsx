// Who is signed in and what they may do. The levels come from the database every time the app
// comes back on screen, so removed access ends here too.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Membership } from '@/lib/adminNav';
import { invalidateToday } from '@/lib/adminTodayData';
import { forgetDevice } from './push';
import { supabase } from './supabase';

type State =
  | { screen: 'loading' }
  | { screen: 'signin' }
  | { screen: 'code'; factorId: string }
  | { screen: 'none'; email: string }
  | { screen: 'failed'; error: unknown }
  | { screen: 'in'; email: string; name: string | null; memberships: Membership[] };

interface Session { state: State; refresh: () => Promise<void>; signOut: () => Promise<void> }
const Ctx = createContext<Session>(null as unknown as Session);
export const useSession = () => useContext(Ctx);
export function useMe() {
  const { state } = useSession();
  if (state.screen !== 'in') throw new Error('not signed in');
  return state;
}

async function read(): Promise<State> {
  const { data: { session } } = await supabase.auth.getSession();
  const email = session?.user.email?.toLowerCase();
  if (!email) return { screen: 'signin' };

  const { data: level, error: levelError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (levelError) throw levelError;
  if (level.nextLevel === 'aal2' && level.currentLevel !== 'aal2') {
    const { data: factors, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    const factor = factors.totp.find(f => f.status === 'verified');
    if (factor) return { screen: 'code', factorId: factor.id };
  }
  const [mine, me] = await Promise.all([
    supabase.rpc('my_memberships'),
    supabase.from('admin_users').select('full_name').eq('email', email).maybeSingle(),
  ]);
  if (mine.error) throw mine.error;
  const memberships = ((mine.data ?? []) as Membership[]).filter(m => m?.project && m.role);
  return memberships.length ? { screen: 'in', email, name: me.data?.full_name ?? null, memberships } : { screen: 'none', email };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ screen: 'loading' });
  const run = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++run.current;
    try {
      const next = await read();
      if (mine === run.current) setState(next);
    } catch (error) {
      // A lost connection while working doesn't close what's open; at the start it says so.
      if (mine === run.current) setState(s => (s.screen === 'in' ? s : { screen: 'failed', error }));
    }
  }, []);

  useEffect(() => {
    refresh();
    // Not inside the callback: supabase-js holds a lock there.
    const { data } = supabase.auth.onAuthStateChange(e => {
      if (e === 'SIGNED_OUT' || e === 'SIGNED_IN' || e === 'MFA_CHALLENGE_VERIFIED') setTimeout(refresh, 0);
    });
    const app = AppState.addEventListener('change', s => { if (s === 'active') refresh(); });
    return () => { data.subscription.unsubscribe(); app.remove(); };
  }, [refresh]);

  const signOut = useCallback(async () => {
    await forgetDevice().catch(() => {});
    invalidateToday();
    // This phone only; the website stays signed in.
    await supabase.auth.signOut({ scope: 'local' });
    setState({ screen: 'signin' });
  }, []);

  return <Ctx.Provider value={{ state, refresh, signOut }}>{children}</Ctx.Provider>;
}
