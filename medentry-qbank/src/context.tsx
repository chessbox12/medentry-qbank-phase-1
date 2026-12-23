import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import type { Bootstrap } from './types';

type AppState = { data: Bootstrap | null; loading: boolean; error: string; refresh: () => Promise<void> };
const Context = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { setError(''); setData(await api.bootstrap()); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load QBank'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const value = useMemo(() => ({ data, loading, error, refresh }), [data, loading, error, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppState() {
  const value = useContext(Context);
  if (!value) throw new Error('App state is unavailable');
  return value;
}
