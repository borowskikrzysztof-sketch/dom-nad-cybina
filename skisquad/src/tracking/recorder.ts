import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Barometer } from 'expo-sensors';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { isAbandoned } from '../core/chunks';
import { isCoarse } from '../core/coarse';
import { hasStuckAltitude } from '../core/filter';
import { uncovered } from '../data/added';
import { analyze, TrackEngine, type LiveState } from '../core/engine';
import { dayKey, km, speed as fmtSpeed } from '../core/format';
import { dist, pressureToAltitude } from '../core/geo';
import { fromGpx } from '../core/gpx';
import { places } from '../core/places';
import { simulateDay } from '../core/simulator';
import type { Activity, GpsPoint, Override, Run, Segment, Session } from '../core/types';
import { KOTELNICA } from '../data/demoBackend';
import { openStore } from '../data/openStore';
import type { LocalStore } from '../data/store';
import { nearestResort, resortAt, resortById, RESORTS } from '../services/resorts';
import { followResort, boot, bump, newId, sync, useApp } from '../state/app';
import { checkGps, requestGps, type GpsPermission } from './permissions';
import { watchWeb } from './webGps';
import { hidePresence, showPresence } from './presence';

export const TASK = 'skisquad-gps';
export const ACTIVITY_LABEL: Record<Activity, string> = { run: 'Zjazd', lift: 'Wyciąg', rest: 'Postój', walk: 'Chodzenie', car: 'Samochód', unknown: 'Rozpoznaję…' };
export type RideState = { status: 'idle' | 'recording' | 'paused'; session: Session | null; live: LiveState | null; recoverable: Session | null; busy: boolean; simulated: boolean };
export const useRide = create<RideState>(() => ({ status: 'idle', session: null, live: null, recoverable: null, busy: false, simulated: false }));
const set = useRide.setState, get = useRide.getState;

type Active = { scope: string; sessionId: string };
let engine: TrackEngine | null = null, store: LocalStore | null = null, scope = '';
let baro: { t: number; alt: number } | null = null, baroSub: { remove(): void } | null = null, sim: ReturnType<typeof setInterval> | null = null;
let lastPush = 0, lastPresence = 0, lastUi = 0, warned = 0, lastBat = 0, battery = 1;
const pausedMs = (s: Session, now = Date.now()) => s.pauses.reduce((a, [x, y]) => a + ((y ?? now) - x), 0);

/* ---------- odbiór pomiarów ---------- */
const toPoint = (l: Location.LocationObject): GpsPoint => ({ t: Math.round(l.timestamp), lat: l.coords.latitude, lon: l.coords.longitude, alt: l.coords.altitude ?? null, acc: l.coords.accuracy ?? 99, spd: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null, hdg: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null, baro: baro && Math.abs(baro.t - l.timestamp) < 5000 ? baro.alt : null, ...(l.mocked ? { mock: true } : {}) });

/** Rejestrowane na najwyższym poziomie modułu – system może uruchomić samo JS bez interfejsu. */
if (Platform.OS !== 'web') TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  await boot(); if (!engine) { if (AppState.currentState === 'active' && (await abandoned())) return; await attach(); } if (!engine) return;
  await ingest(data.locations.map(toPoint)); await extras();
});
let chain: Promise<void> = Promise.resolve(), aside: Promise<void> | null = null, asideAt = 0, got = 0, saved = 0, lastLog = 0, lastRx = 0, lastPlace = 0;
/** Zapis pomiarów ma własną kolejkę: nic poza bazą nie może jej zatrzymać. Błąd zapisu nie przerywa nagrywania, ale zostawia ślad w dzienniku. */
const ingest = (p: GpsPoint[]) => { got += p.length; lastRx = Date.now(); return (chain = chain.then(() => handle(p)).catch((e) => console.warn('[gps] zapis nieudany:', String(e?.message ?? e)))); };
/** Dodatki (pozycja dla ekipy, powiadomienie, bateria) idą obok; zawieszony dodatek po 20 s przestaje blokować następne. */
const extras = () => aside ?? Promise.resolve();
function runExtras(p: GpsPoint | undefined, now: number) {
  if (aside && now - asideAt < 20_000) return; asideAt = now;
  const mine: Promise<void> = Promise.all([share(p, now), presence(now), checkBattery(now)]).then(() => {}, () => {}).finally(() => { if (aside === mine) aside = null; }); aside = mine;
}
async function handle(batch: GpsPoint[]) {
  const s = get().session; if (!engine || !store || !s || get().status !== 'recording') return;
  const ok = engine.add(batch); await store.addPoints(s.id, ok); saved += ok.length;
  const now = Date.now(), fg = AppState.currentState !== 'background';
  if (fg && now - lastUi > 400) { lastUi = now; publish(); }
  if (Platform.OS !== 'web' && now - lastLog > 20_000) { lastLog = now; console.info(`[gps] odebrane ${got}, zapisane ${saved}`); } // tylko liczby, bez pozycji
  if (ok.length && now - lastPlace > 60_000) { lastPlace = now; await relocate(s, ok[ok.length - 1]); }
  runExtras(ok[ok.length - 1], now);
}
/** Ktoś nie zmienił ośrodka po przyjeździe w inne góry: bez właściwej mapy telefon z zamrożoną wysokością nie pokazałby zjazdów. */
async function relocate(s: Session, q: GpsPoint) {
  if (scope === 'demo') return; await followResort(q);
  const here = nearestResort(q.lat, q.lon), cur = resortById(s.resortId); if (!here || here.id === cur?.id || (cur && nearestResort(q.lat, q.lon, 8, [cur]))) return;
  const n: Session = { ...get().session!, resortId: here.id }; set({ session: n }); await store!.saveSession(n); engine = await build(n, store!); publish();
}
function publish() { const s = get().session; if (!engine || !s) return; engine.pausedMs = pausedMs(s); set({ live: engine.live() }); }

async function share(p: GpsPoint | undefined, now: number) {
  const { backend } = useApp.getState(); if (!p || !backend || backend.userId !== scopeUser()) return;
  const l = engine!.live(), every = l.activity === 'rest' ? 60_000 : backend.mode === 'demo' ? 2000 : 12_000; if (now - lastPush < every) return; lastPush = now;
  // serwer sam odrzuci zapis do ekip bez zgody; brak sieci jest tu normalny – pozycje na żywo nie są kolejkowane
  await Promise.race([backend.publishLocation({ lat: p.lat, lon: p.lon, alt: p.alt, speed: l.speed, heading: p.hdg ?? null, accuracy: p.acc, battery, activity: l.activity }).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
}
const scopeUser = () => (scope === 'demo' ? 'demo-krzysztof' : scope);
async function presence(now: number, force = false) {
  if (!useApp.getState().settings.liveActivity || (!force && now - lastPresence < 15_000)) return; lastPresence = now;
  const s = get().session, l = engine?.live(); if (!s || !l) return;
  const paused = get().status === 'paused';
  await showPresence({ speed: fmtSpeed(paused ? 0 : l.speed, 0), distance: km(l.totals.runDistance), runs: l.totals.runs, status: paused ? 'Pauza' : ACTIVITY_LABEL[l.activity], startedAt: s.startedAt, paused });
}
async function checkBattery(now: number) {
  if (now - lastBat < 120_000 || Platform.OS === 'web') return; lastBat = now;
  battery = await Battery.getBatteryLevelAsync().catch(() => 1); if (battery < 0) battery = 1;
  if (!useApp.getState().settings.batteryAlerts) return;
  const lvl = battery <= 0.1 ? 10 : battery <= 0.2 ? 20 : 0;
  if (lvl && (warned === 0 || lvl < warned)) { warned = lvl; await Notifications.scheduleNotificationAsync({ content: { title: `Bateria: ${Math.round(battery * 100)}%`, body: lvl === 10 ? 'Zostaw zapas na telefon alarmowy. Rozważ zakończenie nagrywania.' : 'Włącz tryb Oszczędny w ustawieniach GPS, aby dotrwać do końca dnia.' }, trigger: null }).catch(() => {}); }
}

/* ---------- źródła GPS ---------- */
function options(): Location.LocationTaskOptions {
  const g = useApp.getState().settings.gpsProfile;
  return {
    accuracy: g === 'precise' ? Location.Accuracy.Highest : Location.Accuracy.High,
    timeInterval: g === 'precise' ? 1000 : g === 'balanced' ? 2000 : 4000,
    // filtr odległości: na postoju system nie budzi aplikacji
    distanceInterval: g === 'precise' ? 2 : g === 'balanced' ? 5 : 12,
    deferredUpdatesInterval: g === 'saver' ? 15_000 : 0,
    activityType: Location.ActivityType.OtherNavigation, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: 'SkiSquad nagrywa jazdę', notificationBody: 'GPS działa w tle. Dotknij, aby otworzyć.', notificationColor: '#0066FF', killServiceOnDestroy: false },
  };
}
/** Symulator działa wyłącznie w trybie demo. */
export const isSim = () => { const { backend, settings } = useApp.getState(); return backend?.mode === 'demo' && (Platform.OS === 'web' || !settings.demoRealGps); };
let web: { stop(): void } | null = null;
async function startSource(resortId: string | null) {
  const useSim = isSim();
  set({ simulated: useSim });
  if (useSim) return startSim(resortId);
  if (Platform.OS === 'web') { web?.stop(); web = watchWeb((p) => ingest([p])); return; }
  await Location.startLocationUpdatesAsync(TASK, options());
  await startBaro();
}
/**
 * Ponawia zamówienie pozycji trwającej jazdy. Po zabiciu procesu Android potrafi usunąć zamówienie już po starcie nowego,
 * a system dalej zgłasza „nagrywanie trwa” – bez odnowienia pomiary nie wracają. Tylko na ekranie: w tle usługi nie wolno uruchomić.
 */
async function renewSource() {
  if (Platform.OS === 'web' || isSim() || !engine || get().status !== 'recording' || AppState.currentState !== 'active') return;
  if (!(await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) || get().status !== 'recording') return;
  lastRx = Date.now(); await Location.startLocationUpdatesAsync(TASK, options()).catch((e) => console.warn('[gps] odnowienie nieudane:', String(e?.message ?? e)));
}
if (Platform.OS !== 'web') AppState.addEventListener('change', (s) => { if (s === 'active' && Date.now() - lastRx > 30_000) renewSource().catch(() => {}); });
async function startBaro() {
  if (Platform.OS === 'web' || !useApp.getState().settings.barometer || baroSub || !(await Barometer.isAvailableAsync().catch(() => false)) || baroSub) return;
  Barometer.setUpdateInterval(1000); baroSub = Barometer.addListener((m) => { baro = { t: Date.now(), alt: pressureToAltitude(m.pressure) }; });
}
async function stopSource() {
  web?.stop(); web = null; if (sim) { clearInterval(sim); sim = null; } baroSub?.remove(); baroSub = null; baro = null;
  if (Platform.OS !== 'web' && (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false))) await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
}
/** Symulator: prawdziwe trasy ośrodka, punkty przechodzą dokładnie tę samą drogę co z GPS. */
function startSim(resortId: string | null) {
  const cand = [resortById(resortId), RESORTS[0]].filter(Boolean) as typeof RESORTS;
  let day: ReturnType<typeof simulateDay> | null = null;
  for (const r of cand) try { day = simulateDay(r, 0, 12, { seed: Math.floor(Date.now() / 1000) % 9999, skill: 0.7, spikes: true, baro: true, area: r.id === 'bialka' ? KOTELNICA : undefined }); break; } catch {}
  if (!day) return;
  // zaczynamy tuż przed pierwszym zjazdem, żeby od razu było co oglądać
  const first = day.truth.find((x) => x.type === 'run')!.start - 25_000; let i = day.points.findIndex((p) => p.t >= first), clock = day.points[i].t;
  const last = engine?.points[engine.points.length - 1]?.t ?? 0; let shift = Math.max(Date.now(), last + 1000) - clock;
  sim = setInterval(() => {
    clock += 1000 * useApp.getState().settings.demoSpeed; const b: GpsPoint[] = [];
    while (i < day!.points.length && day!.points[i].t <= clock) { b.push({ ...day!.points[i], t: day!.points[i].t + shift }); i++; }
    if (i >= day!.points.length) { shift += clock; clock = 0; i = 0; }
    if (b.length) ingest(b);
  }, 1000);
}

/* ---------- sterowanie ---------- */
async function setActive(a: Active | null) { await (await openStore('device')).set('active-ride', a); }
async function build(s: Session, st: LocalStore) {
  const e = new TrackEngine(resortById(s.resortId), scope === 'demo'); e.overrides = s.overrides; e.pausedMs = pausedMs(s);
  const p = await st.points(s.id); if (p.length) e.add(p); return e;
}
/** Podpina się do trwającej sesji po ponownym uruchomieniu procesu. */
let attaching: Promise<void> | null = null;
const attach = () => (attaching ??= doAttach().finally(() => { attaching = null; }));
async function doAttach() {
  if (engine) return; const a = await (await openStore('device')).get<Active>('active-ride'); if (!a) return;
  const st = await openStore(a.scope), s = await st.session(a.sessionId); if (!s || s.status === 'finished') { await setActive(null); return; }
  scope = a.scope; store = st; engine = await build(s, st); set({ session: s, status: s.status === 'paused' ? 'paused' : 'recording' }); publish();
  if (s.status === 'recording' && !isSim()) startBaro().catch(() => {}); // po zabiciu procesu czujnik trzeba włączyć od nowa
}
/** Długa przerwa po zabiciu procesu: system potrafi sam przywrócić GPS, ale nagrywania po godzinach nie wznawiamy bez pytania. */
async function abandoned() {
  const a = await (await openStore('device')).get<Active>('active-ride'); if (!a) return false;
  const st = await openStore(a.scope), s = await st.session(a.sessionId); if (!s || s.status !== 'recording') return false;
  const p = await st.points(s.id); return isAbandoned(p[p.length - 1]?.t ?? null, s, Date.now());
}
/** Start aplikacji: usługa nadal działa → podłącz się; nie działa → zaproponuj odzyskanie. */
export async function restore() {
  if (engine) return renewSource(); const a = await (await openStore('device')).get<Active>('active-ride'); if (!a) return;
  const { backend } = useApp.getState(); if (backend && a.scope !== (backend.mode === 'demo' ? 'demo' : backend.userId)) return;
  const s = await (await openStore(a.scope)).session(a.sessionId); if (!s || s.status === 'finished') { await setActive(null); return; }
  if (Platform.OS !== 'web' && (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false))) { if (!(await abandoned())) { await attach(); return renewSource(); } if (engine) return; await stopSource(); }
  set({ recoverable: s });
}
export async function recover(resume: boolean) {
  const s = get().recoverable; if (!s) return; set({ recoverable: null, busy: true });
  try {
    await attach(); if (!get().session) return;
    if (!resume) { await finish(); return; }
    // przerwa po awarii liczona jest jak pauza – nie zawyża czasu jazdy
    const last = engine!.points[engine!.points.length - 1]?.t ?? s.startedAt; const n: Session = { ...get().session!, status: 'recording', pauses: [...s.pauses.map(([x, y]) => [x, y ?? last] as [number, number]), [last, Date.now()]] };
    await store!.saveSession(n); set({ session: n, status: 'recording' }); await startSource(n.resortId);
  } finally { set({ busy: false }); }
}
const tripFor = async (st: LocalStore, group: string | null, day: string) => ((await st.get<any[]>(`q:trips:${group}`)) ?? []).find((t) => t.startsOn <= day && t.endsOn >= day);
export async function start(): Promise<GpsPermission> {
  if (get().status !== 'idle' || get().busy) return 'ok'; const app = useApp.getState(); if (!app.backend || !app.store) return 'denied';
  set({ busy: true });
  try {
    const demoSim = isSim();
    if (!demoSim) { let p = await checkGps(); if (p === 'denied') p = await requestGps(); if (p !== 'ok') return p; }
    scope = app.backend.mode === 'demo' ? 'demo' : app.backend.userId; store = app.store; warned = 0; lastPush = lastPresence = lastPlace = 0;
    const trip = await tripFor(store, app.groupId, dayKey(Date.now()));
    // jazda w ośrodku i terminie wyjazdu ekipy = udział w jego rankingu
    if (trip && trip.resortId === app.resortId && !trip.members?.includes(app.backend.userId)) app.backend.setTripMember(trip.id, true).catch(() => {});
    const s: Session = { id: newId(), resortId: app.resortId, tripId: app.backend.mode === 'live' ? trip?.id ?? null : 'demo-wyjazd', startedAt: Date.now(), endedAt: null, status: 'recording', pauses: [], totals: null, overrides: [], synced: false };
    engine = new TrackEngine(resortById(s.resortId), scope === 'demo');
    await store.saveSession(s); await setActive({ scope, sessionId: s.id }); set({ session: s, status: 'recording', live: engine.live() });
    try { await startSource(s.resortId); } catch (e) { await store.deleteSession(s.id); await setActive(null); reset(); throw e; }
    presence(Date.now(), true); return 'ok';
  } finally { set({ busy: false }); }
}
export async function pause() {
  const s = get().session; if (!s || !store || get().status !== 'recording') return;
  const n: Session = { ...s, status: 'paused', pauses: [...s.pauses, [Date.now(), null]] }; set({ session: n, status: 'paused' }); await stopSource(); await store.saveSession(n); publish(); presence(Date.now(), true);
}
export async function resume() {
  const s = get().session; if (!s || !store || get().status !== 'paused') return;
  const n: Session = { ...s, status: 'recording', pauses: s.pauses.map(([a, b]) => [a, b ?? Date.now()]) }; await store.saveSession(n); set({ session: n, status: 'recording' }); await startSource(n.resortId); presence(Date.now(), true);
}
function reset() { engine = null; set({ status: 'idle', session: null, live: null, simulated: false }); }
/** Przerwy, w których telefon przestał podawać pozycję, choć narciarz przejechał kawałek – zwykle oszczędzanie baterii. */
export const signalGaps = (p: readonly GpsPoint[]) => p.filter((q, i) => i > 0 && q.t - p[i - 1].t > 90_000 && dist(p[i - 1], q) > 150).length;
export async function finish(): Promise<string | null> {
  const s = get().session; if (!s || !engine || !store) return null; set({ busy: true });
  try {
    await stopSource(); await chain; await Promise.race([extras(), new Promise((r) => setTimeout(r, 3000))]); // spóźnione powiadomienie nie może wrócić po zakończeniu
    const e = engine, last = e.points[e.points.length - 1]?.t ?? Date.now(), endedAt = scope === 'demo' ? Math.max(last, s.startedAt + 1000) : Math.max(last, Math.min(Date.now(), last + 600_000));
    if (e.points.length < 5) { await store.deleteSession(s.id); await setActive(null); await hidePresence(); reset(); bump(); return null; }
    const done: Session = { ...s, status: 'finished', endedAt, pauses: s.pauses.map(([a, b]) => [a, b ?? endedAt]) };
    await persist(done, store, e.points); await setActive(null); await hidePresence(); reset(); bump(); sync().catch(() => {}); return done.id;
  } finally { set({ busy: false }); }
}
async function persist(s0: Session, st: LocalStore, points: readonly GpsPoint[]) {
  // o ośrodku decyduje ślad, a nie to, co było wybrane w aplikacji
  const s: Session = { ...s0, resortId: resortOf(points)?.id ?? s0.resortId };
  const pm = pausedMs(s, s.endedAt!), a = analyze(points, resortById(s.resortId), s.overrides, pm), every = await st.runs(), old = every.filter((r) => r.sessionId === s.id);
  // niezmienione zjazdy zachowują identyfikator
  const runs: Run[] = uncovered(a.runs, every).map((r) => { const o = old.find((x) => x.start === r.start && x.end === r.end); return { ...r, id: o?.id ?? newId(), sessionId: s.id, resortId: s.resortId, verified: o?.manual === r.manual ? o!.verified : null, flags: o?.flags ?? [], hidden: o?.hidden }; });
  await st.replaceRuns(s.id, runs); await st.saveSession({ ...s, synced: false, totals: { ...a.totals, totalTime: (s.endedAt! - s.startedAt - pm) / 1000 } }); await st.enqueue('session', s.id, {});
}
/** Ośrodek, przy którym leży najwięcej punktów – dojazd z domu nie może o tym decydować. */
export function resortOf(p: readonly GpsPoint[]) {
  const n = new Map<string, number>(), step = Math.max(1, Math.floor(p.length / 60)); for (let i = 0; i < p.length; i += step) { const x = nearestResort(p[i].lat, p[i].lon); if (x) n.set(x.id, (n.get(x.id) ?? 0) + 1); }
  return resortById([...n].sort((a, b) => b[1] - a[1])[0]?.[0]);
}
/** Import śladu nagranego inną aplikacją: ta sama analiza, ranking i weryfikacja co przy własnym nagraniu. */
export async function importGpx(xml: string): Promise<{ id: string; runs: number }> {
  const { store: st, backend, resortId } = useApp.getState(); if (!st || !backend) throw new Error('Najpierw się zaloguj');
  const p = fromGpx(xml); if (p.length < 20) throw new Error('W pliku nie ma śladu z godzinami pomiarów. Wyeksportuj go jako GPX.');
  const a = p[0].t, b = p[p.length - 1].t; if (b > Date.now() + 300_000) throw new Error('Ślad ma datę z przyszłości'); if (b - a > 86_400_000) throw new Error('Plik obejmuje więcej niż dobę. Wyeksportuj każdy dzień osobno.');
  for (const s of await st.sessions()) if (s.startedAt < b && (s.endedAt ?? Date.now()) > a) throw new Error('Masz już zapisaną jazdę z tych godzin');
  return importPoints(p, resortId);
}
/** Zapisuje gotowy ślad jako zakończoną jazdę. */
export async function importPoints(p: GpsPoint[], fallback: string | null): Promise<{ id: string; runs: number }> {
  const st = useApp.getState().store!, s = await savePoints(p, fallback);
  await persist(s, st, p); const n = (await st.runs()).filter((x) => x.sessionId === s.id).length; bump(); sync().catch(() => {}); return { id: s.id, runs: n };
}
async function savePoints(p: GpsPoint[], fallback: string | null): Promise<Session> {
  const { store: st, backend, groupId } = useApp.getState(); if (!st || !backend) throw new Error('Najpierw się zaloguj');
  const a = p[0].t, b = p[p.length - 1].t, rs = resortOf(p), trip = await tripFor(st, groupId, dayKey(a));
  if (trip && trip.resortId === rs?.id && !trip.members?.includes(backend.userId)) backend.setTripMember(trip.id, true).catch(() => {});
  const s: Session = { id: newId(), resortId: rs?.id ?? fallback, tripId: backend.mode === 'live' ? trip?.id ?? null : null, startedAt: a, endedAt: b, status: 'finished', pauses: [], totals: null, overrides: [], synced: false };
  await st.saveSession(s); await st.addPoints(s.id, p); return s;
}
let redo: Promise<number> | null = null;
/** Ostatnia jazda z Overland: do niej dokładają się kolejne partie śladu. */
export const LAST = 'tracker:last';
/** Jednorazowo przelicza jazdy zapisane przed poprawą algorytmu: ślad zgrubny, zawieszoną wysokość i kilka dni albo gór sklejonych w jedną. Ręcznych poprawek nie rusza. */
export const reanalyzeSaved = () => (redo ??= reanalyze().finally(() => { redo = null; }));
async function reanalyze(): Promise<number> {
  const { store: st, backend } = useApp.getState(), KEY = 'analysis:v6'; if (!st || backend?.mode !== 'live' || (await st.get<boolean>(KEY))) return 0; let n = 0;
  for (const { id } of await st.sessions()) {
    const s = await st.session(id); if (!s || s.status !== 'finished' || !s.endedAt || s.overrides.length) continue; const p = await st.points(id); if (!p.length) continue;
    const parts = s.pauses.length ? [] : places(p, resortAt, Infinity).filter((x) => x.points.length >= 20);
    if (parts.length > 1) { await split(s, parts.map((x) => x.points), st); n++; } else if (!s.totals || isCoarse(p) || hasStuckAltitude(p, resortById(s.resortId))) { await persist(s, st, p); n++; }
  }
  await st.set(KEY, true); if (n) { bump(); sync().catch(() => {}); } return n;
}
/** Najpierw zapis części, dopiero potem usunięcie całości: zamknięcie aplikacji w trakcie nie może zgubić śladu. */
async function split(s: Session, parts: GpsPoint[][], st: LocalStore) {
  for (const x of await st.sessions()) if (x.id !== s.id && !x.totals && x.status === 'finished' && x.startedAt >= s.startedAt && (x.endedAt ?? 0) <= s.endedAt!) await st.deleteSession(x.id); // resztki po przerwanym podziale
  const made: Session[] = []; for (const p of parts) made.push(await savePoints(p, s.resortId));
  if ((await st.get<string>(LAST)) === s.id) await st.set(LAST, made[made.length - 1].id);
  await removeSession(s.id); for (const x of made) await persist(x, st, await st.points(x.id));
}
/** Dokłada nowe pomiary do zapisanej jazdy (ślad z Overland przychodzi partiami w ciągu dnia). */
export async function extendSession(id: string, p: GpsPoint[]): Promise<number> {
  const st = useApp.getState().store!, s = (await st.session(id))!, had = (await st.runs()).filter((x) => x.sessionId === id).length;
  await st.addPoints(id, p); await persist({ ...s, endedAt: Math.max(s.endedAt ?? 0, p[p.length - 1].t) }, st, await st.points(id));
  const n = (await st.runs()).filter((x) => x.sessionId === id).length; bump(); sync().catch(() => {}); return Math.max(0, n - had);
}
export async function loadSession(id: string) {
  const st = useApp.getState().store; if (!st) return null; const s = await st.session(id); if (!s) return null; const points = await st.points(id);
  return { session: s, points, watch: (await st.runs()).some((r) => r.sessionId === id && r.flags.includes('watch')), ...analyze(points, resortById(s.resortId), s.overrides) };
}
/** Ręczna poprawka klasyfikacji: wynik jest przeliczany, oznaczany i ponownie weryfikowany przez serwer. */
export async function reclassify(id: string, seg: Segment, type: Activity) {
  const st = useApp.getState().store; if (!st) return; const s = await st.session(id); if (!s) return;
  const o: Override = { start: seg.start, end: seg.end, type, at: Date.now() }; await persist({ ...s, overrides: [...s.overrides, o] }, st, await st.points(id)); bump(); sync().catch(() => {});
}
export async function removeSession(id: string) { const st = useApp.getState().store; if (!st) return; await st.deleteSession(id); await st.enqueue('session-delete', id, {}); bump(); sync().catch(() => {}); }
