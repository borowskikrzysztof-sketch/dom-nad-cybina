import { hasOverlap, pullServer } from '../data/added';
import { randomUUID } from 'expo-crypto';
import { Appearance } from 'react-native';
import { create } from 'zustand';
import type { Backend, Profile } from '../data/backend';
import { DemoBackend } from '../data/demoBackend';
import { openStore } from '../data/openStore';
import type { LocalStore } from '../data/store';
import { accounts, configured, supabase } from '../data/supabase';
import { SupabaseBackend } from '../data/supabaseBackend';
import { syncAll, type SyncResult } from '../data/sync';
import { nearestResort, RESORTS, resortById } from '../services/resorts';

export type Settings = {
  theme: 'system' | 'light' | 'dark'; haptics: boolean;
  gpsProfile: 'precise' | 'balanced' | 'saver'; barometer: boolean; motion: boolean;
  liveActivity: boolean; batteryAlerts: boolean; demoSpeed: number; demoRealGps: boolean;
};
const DEFAULTS: Settings = { theme: 'system', haptics: true, gpsProfile: 'precise', barometer: true, motion: false, liveActivity: true, batteryAlerts: true, demoSpeed: 1, demoRealGps: false };
type AppState = {
  phase: 'boot' | 'auth' | 'ready'; error: string | null;
  backend: Backend | null; store: LocalStore | null; profile: Profile | null;
  groupId: string | null; resortId: string; settings: Settings; sync: SyncResult & { busy: boolean; at: number | null };
  /** rośnie przy każdej zmianie danych – odświeża ekrany */
  rev: number;
};
export const useApp = create<AppState>(() => ({ phase: 'boot', error: null, backend: null, store: null, profile: null, groupId: null, resortId: 'bialka', settings: DEFAULTS, sync: { sent: 0, failed: 0, left: 0, busy: false, at: null }, rev: 0 }));
const set = useApp.setState, get = useApp.getState;
export const bump = () => set((s) => ({ rev: s.rev + 1 }));
export const newId = () => randomUUID();

let booting: Promise<void> | null = null;
/** Idempotentne: wywoływane przez UI oraz przez zadanie GPS uruchomione w tle bez interfejsu. */
export const boot = () => (booting ??= (async () => {
  try {
    const dev = await openStore('device');
    set({ settings: { ...DEFAULTS, ...((await dev.get<Settings>('settings')) ?? {}) } }); applyTheme();
    if ((await dev.get('mode')) === 'demo') return await enterDemo();
    if (configured) {
      supabase.auth.onAuthStateChange((e, s) => { if (s && (e === 'TOKEN_REFRESHED' || e === 'SIGNED_IN')) accounts.remember(s).catch(() => {}); });
      const { data } = await supabase.auth.getSession(); // działa offline: sesja z pęku kluczy
      if (data.session) return await enterLive(data.session.user.id);
    }
    set({ phase: 'auth' });
  } catch (e: any) { set({ phase: 'auth', error: String(e?.message ?? e) }); }
})());

async function activate(backend: Backend, store: LocalStore) {
  const cached = await store.get<Profile>('profile');
  set({ backend, store, profile: cached, resortId: (await store.get<string>('resort')) ?? 'bialka', groupId: await store.get<string>('group'), phase: 'ready', error: null, sync: { sent: 0, failed: 0, left: await store.queueSize(), busy: false, at: null } });
  bump(); refreshProfile().catch(() => {}); pickGroup().catch(() => {});
}
export async function enterDemo() { const store = await openStore('demo'), b = await DemoBackend.open(store, RESORTS); await (await openStore('device')).set('mode', 'demo'); await activate(b, store); }
export async function enterLive(userId: string) {
  const store = await openStore(userId), b = new SupabaseBackend(userId);
  await (await openStore('device')).set('mode', 'live'); await activate(b, store);
  sync().catch(() => {}); refreshHistory(true).catch(() => {});
}
let pulling: Promise<void> | null = null, pulledAt = 0;
/** Dociąga historię z serwera: nowy telefon, jazda z innego urządzenia, zjazdy dopisane z zegarka. */
export function refreshHistory(force = false): Promise<void> {
  const { backend, store } = get(); if (backend?.mode !== 'live' || !store) return Promise.resolve(); if (pulling) return pulling; if (!force && Date.now() - pulledAt < 60_000) return Promise.resolve();
  return (pulling = pullServer(backend, store).then((c) => { pulledAt = Date.now(); if (c && get().store === store) bump(); }).finally(() => { pulling = null; }));
}
export async function leave(signOut = false) {
  const b = get().backend; const dev = await openStore('device');
  if (b?.mode === 'live' && signOut) { await b.stopSharing().catch(() => {}); await supabase.auth.signOut({ scope: 'local' }); await accounts.forget(b.userId); }
  await dev.set('mode', null); set({ phase: 'auth', backend: null, store: null, profile: null, groupId: null });
}
export async function refreshProfile() { const { backend, store } = get(); if (!backend || !store) return; const p = await backend.profile(); await store.set('profile', p); if (get().backend === backend) set({ profile: p }); }
export async function pickGroup(id?: string) {
  const { backend, store } = get(); if (!backend || !store) return;
  const g = await backend.groups(), cur = id ?? get().groupId, next = g.some((x) => x.id === cur) ? cur : g[0]?.id ?? null;
  await store.set('group', next); set({ groupId: next }); if (id) bump();
}
/** Przyjazd w inne góry sam zmienia ośrodek. Tylko raz na zmianę miejsca, więc ręczny wybór innego do obejrzenia zostaje. */
export async function followResort(q: { lat: number; lon: number }) {
  const { store, backend, resortId } = get(), id = nearestResort(q.lat, q.lon)?.id; if (!id || !store || backend?.mode !== 'live') return;
  if ((await store.get<string>('resort:here')) === id) return; await store.set('resort:here', id); if (id !== resortId) await setResort(id);
}
export async function setResort(id: string) { set({ resortId: id }); await get().store?.set('resort', id); }
export async function setSettings(p: Partial<Settings>) { const s = { ...get().settings, ...p }; set({ settings: s }); applyTheme(); await (await openStore('device')).set('settings', s); }
function applyTheme() { const t = get().settings.theme; try { Appearance.setColorScheme(t === 'system' ? 'unspecified' : t); } catch {} }

export async function sync(force = false) {
  const { backend, store } = get(); if (!backend || !store || get().sync.busy) return;
  set((s) => ({ sync: { ...s.sync, busy: true } }));
  try { const r = await syncAll(store, backend, resortById, force); set({ sync: { ...r, busy: false, at: Date.now() } }); if (r.sent) { bump(); if (await hasOverlap(store)) refreshHistory(true).catch(() => {}); } }
  catch { set((s) => ({ sync: { ...s.sync, busy: false } })); }
}
