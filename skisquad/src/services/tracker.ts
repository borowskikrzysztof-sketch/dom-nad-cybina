import { create } from 'zustand';
import { chunks } from '../core/chunks';
import { recentPoor } from '../core/coarse';
import { newDay, places } from '../core/places';
import type { GpsPoint } from '../core/types';
import { api, plError, supabase } from '../data/supabase';
import { nearestResort, resortAt, resortById, RESORTS } from './resorts';
import { followResort, useApp } from '../state/app';
import { extendSession, importPoints, LAST, reanalyzeSaved, removeSession } from '../tracking/recorder';
/** Nagrywanie w tle przez osobną aplikację Overland (iPhone + wersja internetowa). */
export type TrackerStatus = { on: boolean; lastAt: number | null; waiting: number; live: boolean };
const rpc = async (f: string, a?: object): Promise<any> => { const { data, error } = await supabase.rpc(f, a); if (error) throw new Error(plError(error)); return data; };
export const trackerStatus = async (): Promise<TrackerStatus> => { const r = await rpc('tracker_status'); return { on: r.on, lastAt: r.last_at ? Date.parse(r.last_at) : null, waiting: r.waiting, live: !!r.live }; };
export const trackerOff = () => rpc('tracker_delete');
/** Pozycja na żywo dla ekipy: serwer pokazuje ją tylko w pobliżu ośrodków. */
export const trackerLive = (on: boolean) => rpc('tracker_live', { p_on: on, p_zones: on ? RESORTS.map((r) => [r.lat, r.lon]) : [] });
/** Kod jest jednorazowo widoczny; ponowne włączenie unieważnia poprzedni. Klucz w adresie to publiczny klucz aplikacji. */
export async function trackerOn() {
  const code: string = await rpc('tracker_create'), { url, key } = api(), endpoint = `${url}/rest/v1/rpc/tracker_ingest?apikey=${key}`;
  return { code, endpoint, link: `overland://setup?url=${encodeURIComponent(endpoint)}&device_id=${code}` };
}
const IDLE = 20 * 60_000, GAP = 30 * 60_000, POOR = 'tracker:poor', near = (p: GpsPoint) => !!nearestResort(p.lat, p.lon);
/** Czy ostatnio dodany ślad był zgrubny (Overland dostawał pozycje z Wi-Fi i nadajników zamiast GPS). */
export const trackerPoor = async () => !!(await useApp.getState().store?.get<boolean>(POOR));
let busy: Promise<{ runs: number; sessions: number }> | null = null;
/** Pobiera ślad z serwera. Jazda rośnie na bieżąco: kolejne partie trafiają do tej samej sesji. `now` dodaje też bardzo krótki ślad. */
export async function trackerImport(now = false): Promise<{ runs: number; sessions: number }> {
  if (busy) { const r = await busy.catch(() => ({ runs: 0, sessions: 0 })); if (!now) return r; const x = await trackerImport(true); return { runs: r.runs + x.runs, sessions: r.sessions + x.sessions }; } // guzik nie może się oprzeć na ostrożniejszym, automatycznym wczytaniu
  busy = run(now); try { return await busy; } finally { busy = null; }
}
/** Stan wczytywania dla ekranów Start i Jazda. */
export const useTracker = create<{ st: TrackerStatus | null; at: number | null; busy: boolean; err: string }>(() => ({ st: null, at: null, busy: false, err: '' }));
/** Automatyczne (co minutę i po powrocie do aplikacji) albo ręczne wczytanie wszystkiego, co przysłał Overland. */
export async function trackerRefresh(now = false) {
  if (now) useTracker.setState({ busy: true });
  try {
    let st = await trackerStatus(); useTracker.setState({ st }); const none = { runs: 0, sessions: 0 }; if (!st.on && !st.waiting) return none;
    const r = now || st.waiting ? await trackerImport(now) : none; if (st.waiting) st = await trackerStatus();
    useTracker.setState({ st, at: Date.now(), err: '' }); return r;
  } catch (e: any) { useTracker.setState({ err: `Nie udało się wczytać: ${e.message}` }); throw e; } finally { if (now) useTracker.setState({ busy: false }); }
}
async function run(now: boolean) {
  const { store, backend } = useApp.getState(); let runs = 0, sessions = 0; if (!store || backend?.mode !== 'live') return { runs, sessions };
  await reanalyzeSaved(); const all: GpsPoint[] = [];
  for (let after = '-infinity'; ;) { const r: any[] = await rpc('tracker_fetch', { p_after: after }); for (const x of r) all.push({ t: Date.parse(x.t), lat: x.lat, lon: x.lon, alt: x.alt, acc: x.acc, spd: x.spd, hdg: x.hdg, baro: null }); if (r.length < 1000) break; after = r[r.length - 1].t; }
  for (const c of chunks(all)) {
    const from = c[0].t, to = c[c.length - 1].t, last = await store.get<string>(LAST), open = last ? await store.session(last) : null, cont = !!open?.endedAt && open.startedAt <= from && from - open.endedAt < GAP;
    // początek dnia: czekamy na minutę śladu w ośrodku, żeby nie gubić pierwszych pomiarów
    if (!now && !cont && Date.now() - to < IDLE && c.filter(near).length < 60) continue;
    const over = (await store.sessions()).filter((s) => s.startedAt <= to && (s.endedAt ?? Date.now()) >= from && !(cont && s.id === last));
    if (over.some((s) => s.status !== 'finished')) continue; // trwa jazda w SkiSquad – zdecydujemy po jej zakończeniu
    // Ktoś nacisnął „Rozpocznij jazdę” i zablokował telefon: zapis strony ma dziury, więc wygrywa pełniejszy ślad z Overland
    // Sesja bez punktów to zjazdy dopisane (np. z zegarka): nie zastępujemy jej i nie wycinamy przez nią śladu
    for (const s of over) { const own = (await store.points(s.id)).length; if (!own) continue; const his = c.filter((q) => near(q) && q.t >= s.startedAt && q.t <= (s.endedAt ?? 0)).length; if (!s.overrides.length && his > own * 1.2) await removeSession(s.id); }
    // Dom, praca i dojazd nas nie interesują: zostają tylko punkty w ośrodkach, a każdy dzień i każda góra to osobna jazda
    const taken: number[][] = []; for (const s of await store.sessions()) if (s.status !== 'finished' || (await store.points(s.id)).length) taken.push([s.startedAt, s.endedAt ?? Date.now()]);
    const p = c.filter((q) => near(q) && !taken.some(([x, y]) => q.t >= x && q.t <= y)); let done = to;
    for (const { points: part } of places(p, resortAt, GAP)) {
      const id = await store.get<string>(LAST), prev = id ? await store.session(id) : null, t0 = part[0].t, home = resortById(prev?.resortId);
      if (prev?.endedAt && prev.startedAt <= t0 && t0 - prev.endedAt < GAP && !newDay(prev.startedAt, t0) && home && nearestResort(part[0].lat, part[0].lon, 8, [home])) { runs += await extendSession(prev.id, part); sessions++; }
      else if (part.length >= 20) { const r = await importPoints(part, null); await store.set(LAST, r.id); runs += r.runs; sessions++; }
      else if (!now && Date.now() - part[part.length - 1].t < IDLE) { done = t0 - 1; break; } // świeży początek dnia albo przyjazd w inne góry: poczeka na więcej pomiarów
    }
    const end = p[p.length - 1]; if (end && Date.now() - end.t < 6 * 3600_000) await followResort(end);
    const bad = recentPoor(p); if (bad !== null) await store.set(POOR, bad);
    // kasujemy dopiero po zapisaniu na urządzeniu; +1 ms, bo baza trzyma mikrosekundy
    await rpc('tracker_ack', { p_from: new Date(from).toISOString(), p_to: new Date(done + 1).toISOString() });
  }
  return { runs, sessions };
}
