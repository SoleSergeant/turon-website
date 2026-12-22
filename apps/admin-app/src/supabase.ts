import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { storage } from './storage';

// The public address and key of turon-one, the same ones every visitor's browser gets.
// What an account may see or change is decided by the database.
const URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://acqfxuvnhmmgblkmcpnh.supabase.co';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFjcWZ4dXZuaG1tZ2Jsa21jcG5oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NTUxMDEsImV4cCI6MjExMTIzMTEwMX0.SM01Xr1q7ywInVyeGErdjgf3_aIhUCQcXY68wuJ0NI4';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const supabase = createClient<any>(URL, KEY, {
  auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
});

// Keep the login fresh only while the app is on screen.
AppState.addEventListener('change', s => (s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh()));
