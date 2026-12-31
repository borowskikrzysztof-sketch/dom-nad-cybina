import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { aggregate } from '../core/achievements';
import { addDays, dayKey, parseDay } from '../core/format';
import type { Live, Member } from '../data/backend';
import { useLocal, useQuery } from '../data/query';
import { followResort, useApp } from '../state/app';
import { checkGps, requestGps, type GpsPermission } from '../tracking/permissions';
import { startWebPos, useWebPos } from '../tracking/webPos';
import { useRide } from '../tracking/recorder';
import type { MapPerson } from '../map/types';
import { ACTIVITY_LABEL } from '../tracking/recorder';
import { useTheme } from './theme';

export function useNow(ms = 1000) { const [n, s] = useState(Date.now()); useEffect(() => { const i = setInterval(() => s(Date.now()), ms); return () => clearInterval(i); }, [ms]); return n; }
export type Gps = { level: 0 | 1 | 2 | 3; text: string; tone: 'ok' | 'warn' | 'bad'; perm: GpsPermission; pos: { lat: number; lon: number; alt: number | null } | null };
const lvl = (acc: number | null): 0 | 1 | 2 | 3 => (acc == null ? 0 : acc <= 8 ? 3 : acc <= 20 ? 2 : 1);
let asked = false; // o zgodę pytamy sami najwyżej raz na uruchomienie
/** Stan GPS: podczas jazdy z nagrywania, poza nią – z lekkiego nasłuchu tylko na aktywnym ekranie. */
export function useGps(): Gps {
  const live = useRide((s) => s.live), st = useRide((s) => s.status), demo = useApp((s) => s.backend?.mode === 'demo' && (Platform.OS === 'web' || !s.settings.demoRealGps)), now = useNow(3000);
  const web = useWebPos(), [nperm, setPerm] = useState<GpsPermission>('ok'), [nfix, setFix] = useState<Location.LocationObject | null>(null), isWeb = Platform.OS === 'web', perm: GpsPermission = isWeb ? (web.denied ? 'denied' : 'ok') : nperm, fix = isWeb ? web.fix : nfix;
  useEffect(() => { if (fix && !demo) followResort({ lat: fix.coords.latitude, lon: fix.coords.longitude }).catch(() => {}); }, [fix, demo]);
  useFocusEffect(useCallback(() => {
    if (demo) return; if (Platform.OS === 'web') return startWebPos(); if (st !== 'idle') return; let on = true, sub: Location.LocationSubscription | null = null;
    const go = async () => { let p = await checkGps(); if (p === 'denied' && !asked) { asked = true; p = await requestGps(); } if (!on) return; setPerm(p); if (p === 'ok' && !sub) { const x = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 5 }, setFix); if (on) sub = x; else x.remove(); } };
    go().catch(() => {}); const a = AppState.addEventListener('change', (s) => { if (s === 'active') go().catch(() => {}); }); return () => { on = false; sub?.remove(); a.remove(); };
  }, [demo, st]));
  if (st === 'paused') return { level: 0, text: 'GPS wstrzymany – pauza', tone: 'warn', perm: 'ok', pos: null };
  if (st === 'recording') { const age = live?.lastFix ? now - live.lastFix : Infinity, l = lvl(live?.accuracy ?? null); if (age > 45_000 && !demo) return { level: 0, text: live?.lastFix && live.activity === 'rest' ? 'GPS czuwa – postój' : live?.lastFix ? 'Brak sygnału GPS' : 'Szukam satelitów…', tone: 'warn', perm: 'ok', pos: null }; return { level: l, text: l >= 2 ? 'GPS aktywny' : 'Słaby sygnał GPS', tone: l >= 2 ? 'ok' : 'warn', perm: 'ok', pos: null }; }
  if (demo) return { level: 3, text: 'GPS aktywny', tone: 'ok', perm: 'ok', pos: { lat: 49.3867, lon: 20.0862, alt: 830 } };
  if (perm !== 'ok') return { level: 0, tone: 'bad', perm, pos: null, text: perm === 'services-off' ? 'GPS wyłączony w telefonie' : perm === 'approximate' ? 'Tylko przybliżona lokalizacja' : 'Brak zgody na lokalizację' };
  const l = lvl(fix?.coords.accuracy ?? null); return { level: l, perm, tone: l >= 2 ? 'ok' : 'warn', text: !fix ? 'Szukam satelitów…' : l >= 2 ? 'GPS aktywny' : 'Słaby sygnał GPS', pos: fix ? { lat: fix.coords.latitude, lon: fix.coords.longitude, alt: fix.coords.altitude } : null };
}
/** Statystyki dnia = zapisane sesje + trwająca jazda. */
export function useToday() {
  const k = dayKey(Date.now()), runs = useLocal((s) => s.runs(parseDay(k).getTime(), parseDay(addDays(k, 1)).getTime()), [k]), live = useRide((s) => s.live?.totals), a = aggregate(runs ?? []);
  return { maxSpeed: Math.max(a.maxSpeed, live?.maxSpeed ?? 0), distance: a.distance + (live?.runDistance ?? 0), runs: a.runs + (live?.runs ?? 0) };
}
export function useNotices() { const q = useQuery('notices', (b) => b.notices()), backend = useApp((s) => s.backend); useEffect(() => backend?.onNotice(q.reload), [backend, q.reload]); return { ...q, unread: (q.data ?? []).filter((n) => !n.readAt).length }; }
/** Znajomi na żywo: Realtime + odpytywanie awaryjne co 30 s. */
export function useSquad() {
  const g = useApp((s) => s.groupId), backend = useApp((s) => s.backend), members = useQuery<Member[]>(g ? `members:${g}` : null, (b) => b.members(g!)), [live, setLive] = useState<Live[]>([]), [err, setErr] = useState(false);
  useFocusEffect(useCallback(() => { if (!g || !backend) { setLive([]); return; } let on = true, busy = false; const load = () => { if (busy) return; busy = true; backend.live(g).then((l) => { if (on) { setLive(l); setErr(false); } }).catch(() => on && setErr(true)).finally(() => { busy = false; }); }; load(); const u = backend.onLive(g, load), i = setInterval(load, 30_000); return () => { on = false; u(); clearInterval(i); }; }, [g, backend]));
  const now = Date.now(), people = (members.data ?? []).map((m) => { const l = live.find((x) => x.userId === m.userId), age = l ? now - l.updatedAt : Infinity; return { m, l: l && age < 3 * 3600_000 ? l : null, active: age < 5 * 60_000 }; });
  return { groupId: g, people, members: members.data, me: people.find((p) => p.m.userId === backend?.userId), error: err, reload: members.reload };
}
export const toPins = (p: ReturnType<typeof useSquad>['people']): MapPerson[] => p.filter((x) => x.l).map((x) => ({ id: x.m.userId, name: x.m.name, avatar: x.m.avatar, lat: x.l!.lat, lon: x.l!.lon, alt: x.l!.alt, stale: !x.active, label: ACTIVITY_LABEL[x.l!.activity as 'run'] }));
export const useTone = () => { const t = useTheme(); return { ok: t.green, warn: t.amber, bad: t.red }; };
