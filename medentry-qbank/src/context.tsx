import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import type { Bootstrap } from './types';

type AppState = { data: Bootstrap | null; loading: boolean; error: string; refresh: () => Promise<Bootstrap | null> };
const Context = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const dataRef = useRef<Bootstrap | null>(null);
  const refreshGeneration = useRef(0);
  const refresh = useCallback(async () => {
    const generation = ++refreshGeneration.current;
    if (!dataRef.current) setLoading(true);
    try {
      const next = await api.bootstrap();
      if (refreshGeneration.current === generation) {
        dataRef.current = next;
        setError('');
        setData(next);
        return next;
      }
      return null;
    }
    catch (cause) {
      // An obsolete error must not reach an action's catch handler and put
      // a failure banner over the newer, successfully refreshed list.
      if (refreshGeneration.current !== generation) return null;
      const failure = cause instanceof Error ? cause : new Error('Could not load QBank');
      setError(failure.message);
      throw failure;
    }
    finally { if (refreshGeneration.current === generation) setLoading(false); }
  }, []);
  useEffect(() => { void refresh().catch(() => undefined); }, [refresh]);
  const value = useMemo(() => ({ data, loading, error, refresh }), [data, loading, error, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppState(): AppState;
export function useAppState(options: { optional: true }): AppState | null;
export function useAppState(options?: { optional: true }) {
  const value = useContext(Context);
  if (!value && !options?.optional) throw new Error('App state is unavailable');
  return value;
}
