import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** Loads data, keeps the last good copy, and can refresh quietly every few seconds while the app is on screen. */
export function useLoad<T>(fetcher: () => Promise<T>, key: string, everyMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const run = useRef(0);
  const latest = useRef(fetcher);
  latest.current = fetcher;

  const load = useCallback(async (quiet = false) => {
    const mine = ++run.current;
    if (!quiet) { setRefreshing(true); setError(null); }
    try {
      const d = await latest.current();
      if (mine === run.current) { setData(d); setError(null); }
    } catch (e) {
      if (mine === run.current && !quiet) setError(e);
    } finally {
      if (mine === run.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => { setData(null); load(); return () => { run.current++; }; }, [key, load]);
  useEffect(() => {
    if (!everyMs) return;
    const id = setInterval(() => { if (AppState.currentState !== 'background') load(true); }, everyMs);
    return () => clearInterval(id);
  }, [everyMs, load]);

  /** Change the copy on screen after a saved write; an older load still on its way is dropped. */
  const patch = useCallback((f: (d: T) => T) => { run.current++; setRefreshing(false); setData(d => (d === null ? d : f(d))); }, []);
  return { data, error, refreshing, load, patch };
}
