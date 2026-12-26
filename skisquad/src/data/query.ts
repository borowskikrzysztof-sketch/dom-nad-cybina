import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../state/app';
import type { Backend } from './backend';

/** Zapytanie z pamięcią podręczną w lokalnej bazie: offline pokazuje ostatnie znane dane. */
export function useQuery<T>(key: string | null, fn: (b: Backend) => Promise<T>) {
  const backend = useApp((s) => s.backend), store = useApp((s) => s.store), rev = useApp((s) => s.rev);
  const [st, set] = useState<{ key: string | null; data: T | undefined; error: string | null; loading: boolean }>({ key: null, data: undefined, error: null, loading: true });
  const f = useRef(fn); f.current = fn;
  const load = useCallback(async () => {
    if (!backend || !store || !key) return;
    try { const d = await f.current(backend); set({ key, data: d, error: null, loading: false }); store.set(`q:${key}`, d).catch(() => {}); }
    catch (e: any) { const c = await store.get<T>(`q:${key}`).catch(() => null); set((o) => ({ key, data: o.key === key && o.data !== undefined ? o.data : c ?? undefined, error: String(e?.message ?? e), loading: false })); }
  }, [backend, store, key]);
  useEffect(() => {
    let on = true;
    if (store && key && backend?.mode === 'live') store.get<T>(`q:${key}`).then((c) => { if (on && c) set((o) => (o.key === key ? o : { key, data: c, error: null, loading: true })); }).catch(() => {});
    load(); return () => { on = false; };
  }, [load, rev, store, key, backend]);
  return { data: st.key === key ? st.data : undefined, error: st.error, loading: st.loading || st.key !== key, reload: load };
}
/** Dane z lokalnej bazy (własne sesje i zjazdy). */
export function useLocal<T>(fn: (s: NonNullable<ReturnType<typeof useApp.getState>['store']>) => Promise<T>, deps: unknown[] = []) {
  const store = useApp((s) => s.store), rev = useApp((s) => s.rev); const [d, set] = useState<T>();
  useEffect(() => { let on = true; if (store) fn(store).then((x) => on && set(x)).catch(() => {}); return () => { on = false; }; }, [store, rev, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}
