import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import './native';
import { up } from './stack.mjs';
import { analyze } from '../../src/core/engine';
import { simulateDay } from '../../src/core/simulator';
import { dayKey, parseDay } from '../../src/core/format';
import type { Session } from '../../src/core/types';

let s: any, A: typeof import('../../src/services/auth'), D: typeof import('../../src/data/supabase'), app: typeof import('../../src/state/app');
const st = () => app.useApp.getState(), be = () => st().backend!;
async function register(name: string) { const mail = `${name.toLowerCase()}@skisquad.test`; expect(await A.signUp(mail, 'zimowe-haslo-1', name, true)).toBe('code'); await A.verify(mail, await s.code(mail), 'signup'); return mail; }
const ids: Record<string, string> = {}; let group = '', trip = '';
beforeAll(async () => {
  s = await up(); vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', s.url); vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', s.anon);
  D = await import('../../src/data/supabase'); app = await import('../../src/state/app'); A = await import('../../src/services/auth');
}, 60000);
afterAll(() => s?.down());

describe('logowanie na prawdziwym serwerze Supabase Auth', () => {
  it('rejestracja z kodem z e-maila tworzy konto i profil', async () => { await register('Ania'); ids.Ania = be().userId; expect(st().phase).toBe('ready'); expect((await be().profile()).name).toBe('Ania'); });
  it('odrzuca brak zgody, słabe hasło, zły kod i drugie konto na ten sam adres', async () => {
    await expect(A.signUp('x@skisquad.test', 'zimowe-haslo-1', 'X', false)).rejects.toThrow('prywatności'); await expect(A.signUp('x@skisquad.test', 'abc', 'X', true)).rejects.toThrow(/za słabe/);
    await A.signUp('zly@skisquad.test', 'zimowe-haslo-1', 'Z', true); await expect(A.verify('zly@skisquad.test', '000000', 'signup')).rejects.toThrow(/Kod wygasł/);
    await expect(A.signIn('zly@skisquad.test', 'zimowe-haslo-1')).rejects.toThrow(/Potwierdź adres/); await A.signUp('ania@skisquad.test', 'inne-haslo-123', 'Oszust', true); await expect(A.signIn('ania@skisquad.test', 'inne-haslo-123')).rejects.toThrow('Nieprawidłowy e-mail lub hasło');
  });
  it('drugie konto jest niezależne, a przełączanie nie wymaga hasła', async () => {
    await register('Bartek'); ids.Bartek = be().userId; expect(ids.Bartek).not.toBe(ids.Ania); expect((await D.accounts.list()).map((a) => a.name).sort()).toEqual(['Ania', 'Bartek']);
    await st().store!.set('resort', 'szczyrk'); await D.accounts.switchTo(ids.Ania); await app.enterLive(ids.Ania); expect((await be().profile()).name).toBe('Ania'); expect(st().resortId).toBe('bialka');
    await D.accounts.switchTo(ids.Bartek); await app.enterLive(ids.Bartek); expect((await be().profile()).name).toBe('Bartek'); expect(st().resortId).toBe('szczyrk');
  });
  it('odzyskiwanie hasła: kod z e-maila i nowe hasło', async () => {
    await app.leave(true); expect(st().phase).toBe('auth'); await new Promise((r) => setTimeout(r, 1100)); await A.sendReset('bartek@skisquad.test'); await A.verify('bartek@skisquad.test', await s.code('bartek@skisquad.test'), 'recovery'); await A.setPassword('nowe-haslo-456'); expect(be().userId).toBe(ids.Bartek);
    await app.leave(true); await expect(A.signIn('bartek@skisquad.test', 'zimowe-haslo-1')).rejects.toThrow('Nieprawidłowy'); await A.signIn('bartek@skisquad.test', 'nowe-haslo-456'); expect(be().userId).toBe(ids.Bartek);
  });
  it('sesja przetrwa ponowne uruchomienie aplikacji', async () => { const { data } = await D.supabase.auth.getSession(); expect(data.session?.user.id).toBe(ids.Bartek); expect(await D.secure.getItem('skisquad-auth')).toContain('refresh_token'); });
});
describe('pełny przepływ aplikacji: ekipa → jazda → ranking', () => {
  const as = async (n: string) => { await D.accounts.switchTo(ids[n]); await app.enterLive(ids[n]); };
  const ride = async (seed: number, skill: number, tr: string | null) => {
    const r = (await import('../../src/services/resorts')).resortById('bialka')!, start = parseDay(dayKey(Date.now() - 86400_000)).getTime() + 9 * 3600_000, p = simulateDay(r, start, 4, { seed, skill, baro: true }).points, a = analyze(p, r), id = crypto.randomUUID(), store = st().store!;
    const x: Session = { id, resortId: 'bialka', tripId: tr, startedAt: p[0].t, endedAt: p[p.length - 1].t, status: 'finished', pauses: [], totals: a.totals, overrides: [], synced: false };
    await store.addPoints(id, p); await store.saveSession(x); await store.replaceRuns(id, a.runs.map((q) => ({ ...q, id: crypto.randomUUID(), sessionId: id, resortId: 'bialka', verified: null, flags: [] }))); await store.enqueue('session', id, {}); return { id, a };
  };
  it('ekipa, zaproszenie i dołączenie kodem', async () => { await as('Ania'); group = await be().createGroup('Testowa'); const code = await be().invite(group); await as('Bartek'); await expect(be().members(group)).resolves.toEqual([]); await be().join(code); expect((await be().members(group)).map((m) => [m.name, m.role, m.sharing])).toEqual([['Ania', 'admin', false], ['Bartek', 'member', false]]); });
  it('wyjazd i synchronizacja jazdy: serwer sam weryfikuje zjazdy', async () => {
    await as('Ania'); const d = dayKey(Date.now() - 86400_000); trip = await be().createTrip({ groupId: group, name: 'Test', resortId: 'bialka', startsOn: d, endsOn: d }); const { a, id } = await ride(3, 0.7, trip); await app.sync(true);
    expect(st().sync).toMatchObject({ left: 0, failed: 0 }); const runs = await st().store!.runs(); expect(runs).toHaveLength(a.runs.length); expect(runs.every((r) => r.verified)).toBe(true); expect((await st().store!.session(id))!.synced).toBe(true);
    await st().store!.enqueue('session', id, {}); await app.sync(true); expect((await be().ranking(group, { scope: 'all' })).distance[0].value).toBeCloseTo(runs.reduce((q, r) => q + r.distance, 0), -2); // ponowna wysyłka niczego nie dubluje
  });
  it('dwa niezależne rankingi we wszystkich zakresach', async () => {
    await as('Bartek'); await be().setTripMember(trip, true); await ride(9, 0.45, trip); await app.sync(true); const d = dayKey(Date.now() - 86400_000), y = (await import('../../src/core/format')).seasonOf(Date.now() - 86400_000);
    for (const sc of [{ scope: 'day', day: d }, { scope: 'trip', tripId: trip }, { scope: 'season', season: y }, { scope: 'all' }] as const) { const r = await be().ranking(group, sc); expect(r.speed.map((x) => x.place)).toEqual([1, 2]); expect(r.speed[0].value).toBeGreaterThan(r.speed[1].value); expect(r.speed[0].value).toBeLessThan(120); expect(r.distance[0].value).toBeGreaterThanOrEqual(r.distance[1].value); expect(r.distance).toHaveLength(2); }
    expect((await be().ranking(group, { scope: 'day', day: '2020-01-01' })).speed).toEqual([]);
  });
  it('pozycja na żywo tylko po zgodzie i tylko dla ekipy', async () => {
    const pos = { lat: 49.39, lon: 20.09, alt: 900, speed: 5, heading: 10, battery: 0.8, activity: 'run' }; await as('Ania'); await be().publishLocation(pos); await as('Bartek'); expect(await be().live(group)).toEqual([]);
    await as('Ania'); await be().setSharing(group, true, null); await be().publishLocation(pos); await as('Bartek'); expect(await be().live(group)).toMatchObject([{ userId: ids.Ania, activity: 'run' }]);
    await as('Ania'); await be().stopSharing(); await as('Bartek'); expect(await be().live(group)).toEqual([]);
  });
  it('wydatek dodany offline wysyła się raz', async () => { const e = { id: crypto.randomUUID(), tripId: trip, title: 'Obiad', amount: 10001, currency: 'PLN', paidBy: ids.Bartek, createdBy: ids.Bartek, settlement: false, createdAt: Date.now(), shares: [{ userId: ids.Ania, cents: 5000 }, { userId: ids.Bartek, cents: 5001 }] }; await st().store!.enqueue('expense', e.id, e); await app.sync(true); await st().store!.enqueue('expense', e.id, e); await app.sync(true); expect((await be().expenses(trip)).map((x) => [x.title, x.amount, x.shares.length])).toEqual([['Obiad', 10001, 2]]); });
  it('spotkanie, skipass, powiadomienia i osiągnięcia', async () => {
    await be().addMeeting(group, { label: 'Karczma', lat: 49.39, lon: 20.09, at: Date.now() + 3600_000 }); expect((await be().meetings(group))[0].label).toBe('Karczma'); await be().saveSkipass({ resortId: 'bialka', label: 'Karnet', code: '123', from: null, to: null }); expect(await be().skipasses()).toHaveLength(1);
    await as('Ania'); expect(await be().skipasses()).toHaveLength(0); expect((await be().notices()).map((n) => n.type)).toEqual(expect.arrayContaining(['meeting_point', 'expense', 'achievement'])); await be().markRead(); expect((await be().notices()).every((n) => n.readAt)).toBe(true); expect(Object.keys(await be().achievements(ids.Ania))).toContain('first-run');
  });
  it('nowy telefon odtwarza historię z serwera', async () => { const h = await be().pullHistory([]); expect(h).toHaveLength(1); expect(h[0].runs.length).toBeGreaterThan(2); expect(h[0].points.length).toBeGreaterThan(100); });
  it('ukrycie statystyk usuwa z rankingu u innych', async () => { await be().updateProfile({ visibility: 'private' }); await as('Bartek'); expect((await be().ranking(group, { scope: 'all' })).speed.map((x) => x.userId)).toEqual([ids.Bartek]); });
  it('eksport i trwałe usunięcie konta', async () => {
    await as('Ania'); expect(JSON.stringify(await be().exportData())).toContain('Ania'); await be().deleteAccount(); await app.leave(true); expect((await s.db.query('select count(*)::int n from auth.users where id=$1', [ids.Ania])).rows[0].n).toBe(0); expect((await s.db.query('select count(*)::int n from public.runs where user_id=$1', [ids.Ania])).rows[0].n).toBe(0);
    await expect(A.signIn('ania@skisquad.test', 'zimowe-haslo-1')).rejects.toThrow('Nieprawidłowy'); await as('Bartek'); expect((await be().members(group)).map((m) => m.name)).toEqual(['Bartek']);
  });
});
describe('nagrywanie w tle przez Overland', () => {
  it('ślad z telefonu trafia do historii i rankingu, a zły kod niczego nie zapisze', async () => {
    const T = await import('../../src/services/tracker'), r = (await import('../../src/services/resorts')).resortById('bialka')!, g = st().groupId ?? (await be().createGroup('Tło')); await app.pickGroup(g);
    const start = Date.now() - 6 * 3600_000, day = simulateDay(r, start, 3, { seed: 11, skill: 0.6 }).points, home = Array.from({ length: 40 }, (_, i) => ({ ...day[0], t: day[0].t - 400_000 + i * 5000, lat: 52.4, lon: 17 }));
    const cfg = await T.trackerOn(), body = (p: any[], id: string) => ({ locations: p.map((q) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [q.lon, q.lat] }, properties: { timestamp: new Date(q.t).toISOString(), altitude: q.alt, speed: q.spd ?? -1, horizontal_accuracy: q.acc, course: -1, device_id: id, motion: ['driving'] } })), current: {}, trip: { distance: 1 } });
    const send = (p: any[], id = cfg.code) => fetch(cfg.endpoint.replace(/\?.*/, ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(p, id)) });
    expect((await send(day.slice(0, 5), 'zly-kod')).ok).toBe(false); expect((await T.trackerStatus()).waiting).toBe(0);
    const before = (await st().store!.runs()).length, all = [...home, ...day]; for (let i = 0; i < all.length; i += 1000) { const x = await send(all.slice(i, i + 1000)); expect(await x.json()).toEqual({ result: 'ok' }); }
    await send(day.slice(0, 1000)); expect((await T.trackerStatus()).waiting).toBe(all.length);
    const out = await T.trackerImport(); expect(out.sessions).toBe(1); expect(out.runs).toBe(analyze(day, r).runs.length); expect((await T.trackerStatus()).waiting).toBe(0);
    const s0 = (await st().store!.sessions()).find((x) => x.startedAt >= day[0].t - 1000 && x.startedAt <= day[0].t + 1000)!; expect((await st().store!.points(s0.id)).every((q) => q.lat < 50)).toBe(true);
    await vi.waitFor(async () => { await app.sync(true); expect(st().sync).toMatchObject({ left: 0, busy: false }); }, 15000); const mine = (await st().store!.runs()).filter((x) => x.sessionId === s0.id); expect(mine.length + before).toBe((await st().store!.runs()).length); expect(mine.map((x) => [x.verified, x.flags])).toEqual(mine.map(() => [true, []]));
    await send(day.slice(0, 1000)); expect((await T.trackerImport()).sessions).toBe(0); // ponowna wysyłka z telefonu niczego nie dubluje
    // jazda włączona także w SkiSquad, ale telefon zablokowany: dziurawy zapis ustępuje pełnemu, także na serwerze
    // 54 h, a nie 30 h: jazdy z początku testu są z wczoraj od 9:00, więc po południu godziny by się nałożyły i aplikacja słusznie by je pominęła
    const d2 = simulateDay(r, Date.now() - 54 * 3600_000, 2, { seed: 12, skill: 0.6 }).points, { importPoints } = await import('../../src/tracking/recorder'), weak = await importPoints(d2.filter((_, i) => i < 60 || i > d2.length - 60), 'bialka');
    const settle = () => vi.waitFor(async () => { await app.sync(true); expect(st().sync).toMatchObject({ left: 0, busy: false }); }, 15000); await settle();
    for (let i = 0; i < d2.length; i += 1000) await send(d2.slice(i, i + 1000)); expect((await T.trackerImport()).runs).toBe(analyze(d2, r).runs.length); await settle();
    expect(await st().store!.session(weak.id)).toBeNull(); expect((await s.db.query('select count(*)::int n from public.tracking_sessions where id=$1', [weak.id])).rows[0].n).toBe(0);
    expect((await st().store!.runs()).filter((x) => x.start >= d2[0].t && x.end <= d2[d2.length - 1].t + 1000).map((x) => x.verified)).toEqual([true, true]);
    // na bieżąco: kolejne partie dokładają się do tej samej jazdy, a ekipa widzi pozycję tylko po zgodzie i tylko w ośrodku
    const raw = simulateDay(r, Date.now() - 3 * 3600_000, 3, { seed: 13, skill: 0.6 }).points, sh = Date.now() - 5000 - raw[raw.length - 1].t, d3 = raw.map((q) => ({ ...q, t: q.t + sh })), k = Math.floor(d3.length * 0.6), n0 = (await st().store!.sessions()).length;
    const put = async (p: any[]) => { for (let i = 0; i < p.length; i += 1000) expect((await send(p.slice(i, i + 1000))).ok).toBe(true); }, mineLive = async () => (await be().live(g)).filter((x) => x.userId === be().userId);
    await be().setSharing(g, true, null); await put(d3.slice(0, k)); expect(await mineLive()).toEqual([]); const first = await T.trackerImport(); expect(first.sessions).toBe(1);
    await T.trackerLive(true); expect((await T.trackerStatus()).live).toBe(true); await put(d3.slice(k)); const L = await mineLive(); expect(L).toHaveLength(1); expect(L[0].lat).toBeCloseTo(d3[d3.length - 1].lat, 4);
    const next = await T.trackerImport(); expect(first.runs + next.runs).toBe(analyze(d3, r).runs.length); expect((await st().store!.sessions()).length).toBe(n0 + 1); await settle();
    expect((await st().store!.runs()).filter((x) => x.start >= d3[0].t - 1000).every((x) => x.verified)).toBe(true);
    await put([{ ...d3[d3.length - 1], t: Date.now() - 1000, lat: 52.4, lon: 17 }]); expect(await mineLive()).toEqual([]);
    await put([{ ...d3[d3.length - 1], t: Date.now() - 500 }]); expect(await mineLive()).toHaveLength(1); await be().stopSharing(); await put([{ ...d3[d3.length - 1], t: Date.now() }]); expect(await mineLive()).toEqual([]);
    // zjazd z zegarka wpisany na serwerze zastępuje ten z GPS i zostaje także po dosłaniu kolejnych pomiarów
    const s3 = (await st().store!.runs()).filter((x) => x.start >= d3[0].t - 1000), x0 = s3[0], uid = be().userId, w = [new Date(x0.start + 5000).toISOString(), new Date(x0.end - 5000).toISOString()], sid = crypto.randomUUID();
    await s.db.query('delete from public.runs where id=$1', [x0.id]); await s.db.query("insert into public.tracking_sessions(id,user_id,resort_id,started_at,ended_at,totals,segments,rev,finalized_at) values($1,$2,'bialka',$3,$4,'{}','[]',1,now())", [sid, uid, ...w]);
    await s.db.query("insert into public.runs(id,user_id,session_id,resort_id,started_at,ended_at,manual,distance_m,max_speed_ms,avg_speed_ms,drop_m,verified,flags,verified_at) values(gen_random_uuid(),$1,$2,'bialka',$3,$4,true,759,14.8,11,153,true,'{added,watch}',now())", [uid, sid, ...w]);
    const local = async () => (await st().store!.runs()).filter((x) => x.start < x0.end && x.end > x0.start).map((x) => [x.distance, x.flags]), server = async () => (await s.db.query('select distance_m::int d from public.runs where user_id=$1 and started_at<$3 and ended_at>$2', [uid, ...w])).rows;
    await app.refreshHistory(true); await vi.waitFor(async () => expect(await local()).toEqual([[759, ['added', 'watch']]]), 10000);
    await settle(); await put([{ ...d3[d3.length - 1], t: Date.now() }]); expect((await T.trackerImport(true)).sessions).toBe(1); await settle(); expect(await local()).toEqual([[759, ['added', 'watch']]]); expect(await server()).toEqual([{ d: 759 }]);
    expect((await st().store!.runs()).filter((x) => x.start >= d3[0].t - 1000)).toHaveLength(s3.length);
    await T.trackerOff(); expect((await send(day.slice(0, 5))).ok).toBe(false);
  });
  it('przyjazd w inne góry: nagrywanie z wybraną Białką zapisuje zjazdy na Chopoku także przy zamrożonej wysokości', async () => {
    if (st().phase !== 'ready') await register('Goral'); await app.setResort('bialka'); const R = await import('../../src/tracking/recorder'), { resortById } = await import('../../src/services/resorts'), { frozenAltitude } = await import('../core/helpers');
    const c = resortById('chopok')!, raw = simulateDay(c, Date.now() - 20 * 3600_000, 3, { seed: 1, skill: 0.6 }).points, day = frozenAltitude(raw.slice(0, 4000)); let on: (p: any) => void = () => {};
    const nav = { geolocation: { watchPosition: (f: any) => { on = f; return 1; }, clearWatch() {}, getCurrentPosition: (f: any) => f({}) } };
    vi.stubGlobal('navigator', nav); vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
    try {
      expect(await R.start()).toBe('ok'); for (const q of day) on({ timestamp: q.t, coords: { latitude: q.lat, longitude: q.lon, altitude: q.alt, accuracy: q.acc, speed: q.spd, heading: q.hdg } });
      const id = (await R.finish())!, runs = (await st().store!.runs()).filter((x) => x.sessionId === id); expect((await st().store!.session(id))!.resortId).toBe('chopok');
      expect(st().resortId).toBe('chopok'); expect(runs.length).toBe(analyze(raw.slice(0, 4000), c).runs.length); expect(runs.length).toBeGreaterThan(1); expect(runs.every((x) => x.resortId === 'chopok' && x.distance > 200)).toBe(true);
      // ręcznie wybrany ośrodek zostaje, dopóki ktoś znów nie zmieni gór
      await app.setResort('szczyrk'); await app.followResort(day[0]); expect(st().resortId).toBe('szczyrk'); await app.followResort({ lat: 52.4, lon: 17 }); expect(st().resortId).toBe('szczyrk'); await app.followResort({ lat: 49.385, lon: 20.085 }); expect(st().resortId).toBe('bialka');
      await R.removeSession(id); // ślad sprzed 20 h w jeździe zaczętej „teraz” nie nadaje się do wysłania
    } finally { vi.unstubAllGlobals(); }
  }, 60000);
  it('Overland włączony całą dobę: Białka jednego dnia i Chopok następnego to osobne jazdy, także po naprawie starej, sklejonej', async () => {
    if (st().phase !== 'ready') await register('Doba'); const T = await import('../../src/services/tracker'), R = await import('../../src/tracking/recorder'), { resortById } = await import('../../src/services/resorts');
    const at = (d: number, h: number) => parseDay(dayKey(Date.now() - d * 86400_000)).getTime() + h * 3600_000, b = resortById('bialka')!, c = resortById('chopok')!;
    const d1 = simulateDay(b, at(5, 15), 3, { seed: 21, skill: 0.6 }).points, d2 = simulateDay(c, at(4, 10), 3, { seed: 1, skill: 0.6 }).points, e1 = d1[d1.length - 1], between: any[] = [];
    // noc w pensjonacie z pojedynczymi zerami zamiast wysokości, potem dwie godziny drogi
    for (let t = e1.t + 120_000, i = 0; t < d2[0].t - 60_000; t += 120_000, i++) { const k = (d2[0].t - t) / 7200_000, road = k < 1; between.push({ ...e1, t, spd: road ? 20 : 0, alt: i % 9 ? e1.alt : 0, lat: road ? c.lat + (b.lat - c.lat) * k : e1.lat, lon: road ? c.lon + (b.lon - c.lon) * k : e1.lon }); }
    const all = [...d1, ...between, ...d2], cfg = await T.trackerOn(), want = [analyze(d1, b).runs.length, analyze(d2, c).runs.length];
    for (let i = 0; i < all.length; i += 1000) await fetch(cfg.endpoint.replace(/\?.*/, ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locations: all.slice(i, i + 1000).map((q) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [q.lon, q.lat] }, properties: { timestamp: new Date(q.t).toISOString(), altitude: q.alt, speed: q.spd ?? -1, horizontal_accuracy: q.acc, course: -1, device_id: cfg.code } })) }) });
    // środkowa jazda to poranek w pensjonacie, od 4 rano do wyjazdu
    const check = async () => { const ss = (await st().store!.sessions()).filter((x) => x.startedAt >= d1[0].t - 1000 && x.startedAt <= d2[d2.length - 1].t).reverse(), runs = await st().store!.runs(); expect(ss.map((x) => x.resortId)).toEqual(['bialka', 'bialka', 'chopok']); expect(ss.map((x) => runs.filter((r) => r.sessionId === x.id).length)).toEqual([want[0], 0, want[1]]); return ss; };
    const settle = () => vi.waitFor(async () => { await app.sync(true); expect((await st().store!.queue(9e15)).map((x) => [x.kind, x.error])).toEqual([]); }, 20000), server = async () => (await s.db.query('select r.resort_id o,count(*)::int n from public.runs r where user_id=$1 and verified and started_at between $2 and $3 group by 1 order by 1', [be().userId, new Date(d1[0].t), new Date(d2[d2.length - 1].t)])).rows;
    await T.trackerImport(true); const ss = await check(); await settle(); const good = [{ o: 'bialka', n: want[0] }, { o: 'chopok', n: want[1] }]; expect(await server()).toEqual(good);
    // tak zapisywała poprzednia wersja: jedna jazda przez całą dobę
    for (const x of ss) await R.removeSession(x.id); const id = crypto.randomUUID(), near = all.filter((q) => Math.abs(q.lat - b.lat) < 0.06 || Math.abs(q.lat - c.lat) < 0.06), q = near[near.length - 1];
    await st().store!.saveSession({ id, resortId: 'bialka', tripId: null, startedAt: near[0].t, endedAt: q.t, status: 'finished', pauses: [], totals: null, overrides: [], synced: false }); await st().store!.addPoints(id, near); await st().store!.set('analysis:v5', null);
    await R.reanalyzeSaved(); await check(); expect(await st().store!.session(id)).toBeNull(); await settle(); expect(await server()).toEqual(good);
  }, 90000);
});
