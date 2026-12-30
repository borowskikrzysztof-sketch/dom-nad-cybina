import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyze } from '../../src/core/engine';
import { filterPoints, repairAltitude } from '../../src/core/filter';
import { GpsSimulator, simulateDay } from '../../src/core/simulator';
import { thinForUpload } from '../../src/core/stats';
import type { GpsPoint } from '../../src/core/types';
import { degrade, bialka, road, frozenAltitude } from '../core/helpers';

const url = process.env.TEST_DATABASE_URL;
const root = new URL('../../supabase/migrations/', import.meta.url);
// zawsze 9:00 UTC: serwer liczy dni po polsku, więc jazda „o tej porze” psuła test między 23:00 a 24:00 UTC
const DAY = Math.floor(Date.now() / 86400_000 - 3) * 86400_000 + 9 * 3600_000;
let pool: pg.Pool, admin: pg.Client;

/** Wykonuje zapytania jako zalogowany użytkownik – dokładnie tak, jak robi to PostgREST. */
async function as<T>(uid: string | null, f: (q: (sql: string, a?: unknown[]) => Promise<any[]>) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin'); await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
    if (uid) await c.query("select set_config('request.jwt.claim.sub',$1,true)", [uid]);
    const r = await f(async (s, a) => (await c.query(s, a as any[])).rows); await c.query('commit'); return r;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const user = async (name: string) => (await admin.query("insert into auth.users(email,raw_user_meta_data) values ($1,$2) returning id", [`${name}-${randomUUID()}@test.pl`, { display_name: name }])).rows[0].id as string;
const iso = (t: number) => new Date(t).toISOString();
const arr = (p: GpsPoint) => [p.t, p.lat, p.lon, p.alt, p.acc, p.spd, p.hdg ?? null, p.mock ? 1 : 0];

async function sync(uid: string, pts: GpsPoint[], o: { id?: string; rev?: number; trip?: string; runs?: { start: number; end: number; manual?: boolean; id?: string }[]; repeat?: number } = {}) {
  const a = analyze(pts, bialka), id = o.id ?? randomUUID(), up = thinForUpload(pts, a.segments);
  const runs = (o.runs ?? a.runs).map((r) => ({ id: (r as any).id ?? randomUUID(), started_at: iso(r.start), ended_at: iso(r.end), manual: !!r.manual }));
  let res: any[] = [];
  for (let k = 0; k < (o.repeat ?? 1); k++) res = await as(uid, async (q) => {
    await q('select upsert_session($1)', [{ id, resort_id: 'bialka', trip_id: o.trip ?? '', started_at: iso(pts[0].t), ended_at: iso(pts[pts.length - 1].t), rev: o.rev ?? 1 }]);
    for (let i = 0; i < up.length; i += 2000) await q('select push_points($1,$2)', [id, JSON.stringify(up.slice(i, i + 2000).map(arr))]);
    return q('select * from finalize_session($1,$2)', [id, JSON.stringify(runs)]);
  });
  return { id, res, a };
}
const day = (seed: number, runs = 4, skill = 0.6, start = DAY) => filterPoints(simulateDay(bialka, start, runs, { seed, skill }).points);

describe.skipIf(!url)('backend (prawdziwy PostgreSQL)', () => {
  let K: string, P: string, M: string, X: string, G: string, trip: string;
  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url }); await admin.connect();
    await admin.query(readFileSync(new URL('./stub.sql', import.meta.url), 'utf8'));
    for (const f of readdirSync(root).sort()) await admin.query(readFileSync(new URL(f, root), 'utf8'));
    pool = new pg.Pool({ connectionString: url, max: 12 });
    [K, P, M, X] = await Promise.all(['Krzysztof', 'Patrycja', 'Michał', 'Obcy'].map(user));
    G = (await as(K, (q) => q("select create_group('Ekipa ICE') id")))[0].id;
    const code = (await as(K, (q) => q('select create_invitation($1) c', [G])))[0].c;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    await as(P, (q) => q('select join_group($1)', [code.toLowerCase()])); await as(M, (q) => q('select join_group($1)', [`${code.slice(0, 4)}-${code.slice(4)}`]));
    trip = randomUUID();
    await as(K, (q) => q('insert into trips(id,group_id,name,resort_id,starts_on,ends_on,created_by) values ($1,$2,$3,$4,$5,$6,$7)', [trip, G, 'Białka Tatrzańska 2026', 'bialka', iso(DAY).slice(0, 10), iso(DAY + 2 * 86400_000).slice(0, 10), K]));
    for (const u of [P, M]) await as(u, (q) => q('insert into trip_members(trip_id,user_id) values ($1,$2)', [trip, u]));
  });
  afterAll(async () => { await pool?.end(); await admin?.end(); });

  it('zjazdy z telefonu z zamrożoną wysokością przechodzą weryfikację na wysokościach z mapy', async () => {
    const u = await user('Zamrożony'), raw = frozenAltitude(day(77, 4)), n = analyze(day(77, 4), bialka).runs.length, r = await sync(u, [...repairAltitude(raw, bialka)]);
    expect(r.res).toHaveLength(n); expect(r.res.filter((x) => !x.verified)).toEqual([]);
  });
  it('ślad zgrubny: cztery pomiary na cały zjazd wystarczą, jeśli wysokość wyraźnie spada; bez spadku nie', async () => {
    const at = DAY - 60 * 86400_000, mk = (t0: number, alts: number[]): GpsPoint[] => alts.map((alt, i) => ({ t: t0 + i * 17_000, lat: 49.3834, lon: 20.0819, alt, acc: 429 + i * 400, spd: null, hdg: null, baro: null }));
    const one = async (t0: number, alts: number[]) => { const p = mk(t0, alts); return (await sync(await user('Kilka'), p, { runs: [{ start: p[0].t, end: p[p.length - 1].t }] })).res[0]; };
    const ok = await one(at, [907, 825, 788, 763]); expect(ok.verified).toBe(true); expect(ok.flags).toEqual(['approx']); expect(Number(ok.distance_m)).toBeGreaterThan(500);
    expect((await one(at, [800, 801, 800, 799])).verified).toBe(false); expect((await one(at, [907, 763])).verified).toBe(false);
  });
  it('ślad zgrubny: chwile z dobrym GPS w trakcie nie robią z narciarza rakiety', async () => {
    // trzy krótkie okna z sygnałem i długie przerwy między nimi: sama prędkość z sekund z sygnałem byłaby „za duża”
    const at = DAY - 61 * 86400_000, rows: [number, number, number, number][] = [[0, 0, 898, 245], [11, 30, 629, 94], [12, 40, 874, 7], [13, 45, 879, 9], [15, 60, 878, 14], [42, 250, 846, 220], [56, 400, 841, 15], [57, 420, 824, 12], [59, 440, 822, 18], [64, 470, 820, 61], [66, 480, 815, 67], [88, 600, 769, 462], [97, 760, 760, 103], [98, 775, 743, 33]];
    const p = rows.map(([s, m, alt, acc]): GpsPoint => ({ t: at + s * 1000, lat: 49.3847 + m / 111195, lon: 20.084, alt, acc, spd: acc < 20 ? 8 : null, hdg: null, baro: null }));
    const r = (await sync(await user('Rakieta'), p, { runs: [{ start: p[0].t, end: p[p.length - 1].t }] })).res[0]; expect(r.flags).toEqual(['approx']); expect(r.verified).toBe(true); expect(Number(r.distance_m) / 98).toBeLessThan(20);
  });
  it('Overland: ponowne połączenie nie zatyka kolejki punktami ze starym kodem, a wyłączony kod nie działa', async () => {
    const u = await user('Łączący'), create = () => as(u, async (q) => (await q('select tracker_create() c'))[0].c as string), t0 = Date.now() - 600_000; let n = 0;
    const loc = (code: string, t = t0 + ++n * 1000) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [20.09, 49.38] }, properties: { timestamp: iso(t), device_id: code, horizontal_accuracy: 5 } });
    const send = (l: object[]) => as(null, (q) => q('select tracker_ingest($1)', [JSON.stringify({ locations: l })])), st = async () => (await as(u, (q) => q('select tracker_status() s')))[0].s;
    const a = await create(); await send([loc(a)]); const b = await create();
    await send([loc(a), loc(a)]); expect((await st()).waiting).toBe(3); expect((await st()).last_at).toBe(null);
    await send([loc(a), loc(b)]); expect((await st()).waiting).toBe(5); expect((await st()).last_at).not.toBe(null);
    await expect(send([loc('zmyslony')])).rejects.toThrow('Nieznane');
    await as(u, (q) => q('select tracker_delete()')); expect((await st()).waiting).toBe(0); await expect(send([loc(b)])).rejects.toThrow('Nieznane');
    const c = await create(), later = Date.now() + 60_000; await expect(send([loc(a, later), loc(b, later)])).rejects.toThrow('Nieznane'); await send([loc(b, later), loc(c)]); expect((await st()).waiting).toBe(2);
  });
  it('zapis co 5 sekund: serwer liczy tę samą prędkość maksymalną co aplikacja', async () => {
    const p = day(4, 2, 0.6, DAY - 70 * 86400_000).filter((_, k) => k % 5 === 0), { res, a } = await sync(await user('Rzadki'), p); expect(res).toHaveLength(a.runs.length);
    res.forEach((r, i) => { expect(Number(r.max_speed_ms)).toBeGreaterThan(5); expect(Number(r.max_speed_ms)).toBeCloseTo(a.runs[i].maxSpeed, 0); });
  });
  it('ślad zgrubny: serwer uznaje zjazdy po spadku wysokości i liczy to samo co aplikacja', async () => {
    const u = await user('Zgrubny'), p = degrade(simulateDay(bialka, DAY - 40 * 86400_000, 5, { seed: 7, skill: 0.5 }).points, 7), { res, a } = await sync(u, p);
    const by = [...a.runs].sort((x, y) => x.start - y.start); expect(res.length).toBe(by.length); expect(res.length).toBeGreaterThanOrEqual(4);
    expect(res.some((r) => r.flags.includes('approx'))).toBe(true);
    res.forEach((r, i) => { expect(r.verified, `${r.flags}`).toBe(true); expect(Math.abs(r.distance_m - by[i].distance)).toBeLessThan(25); expect(Math.abs(r.max_speed_ms - by[i].maxSpeed)).toBeLessThan(0.5); });
    // telefon leżący w miejscu nadal nie dostanie zjazdu
    const still = p.slice(0, 200).map((q, i) => ({ ...q, t: DAY - 35 * 86400_000 + i * 7000, lat: 49.3897, lon: 20.0982, alt: 705 + (i % 5), acc: 120, spd: null }));
    const bad = await sync(u, still, { runs: [{ start: still[10].t, end: still[40].t }] }); expect(bad.res[0].verified).toBe(false);
  });

  it('konto tworzy profil z imieniem', async () => expect((await as(K, (q) => q('select display_name from profiles where id=$1', [K])))[0].display_name).toBe('Krzysztof'));

  it('serwer liczy to samo co telefon (parzystość TS ↔ SQL)', async () => {
    const { res, a } = await sync(K, day(11));
    expect(res).toHaveLength(a.runs.length);
    res.forEach((r, i) => {
      expect(r.verified, r.flags.join()).toBe(true);
      expect(r.distance_m / a.runs[i].distance).toBeCloseTo(1, 2);
      expect(Math.abs(r.max_speed_ms - a.runs[i].maxSpeed)).toBeLessThan(0.3);
      expect(Math.abs(r.avg_speed_ms - a.runs[i].avgSpeed)).toBeLessThan(0.6);
    });
  });
  it('ponowna wysyłka nie tworzy duplikatów', async () => {
    const pts = day(12, 3), { id } = await sync(P, pts, { repeat: 3 });
    expect((await as(P, (q) => q('select count(*)::int n from runs where session_id=$1', [id])))[0].n).toBe(3);
  });
  it('ten sam dzień z drugiego telefonu jest odrzucany jako nakładający się', async () => {
    const pts = day(12, 3), { res } = await sync(P, pts);
    expect(res.filter((r) => r.flags.includes('overlap')).length).toBe(3);
    expect(res.some((r) => r.verified)).toBe(false);
  });
  it('przeliczona jazda poprawia na serwerze wysokość punktu i nic poza nią', async () => {
    const u = await user('Redmi'), good = simulateDay(bialka, DAY - 45 * 86400_000, 2, { seed: 3, skill: 0.5 }).points.map((q) => ({ ...q, baro: null })), sid = randomUUID();
    const send = (p: any[]) => as(u, (q) => q('select push_points($1,$2) n', [sid, JSON.stringify(p)]));
    await admin.query('insert into tracking_sessions(id,user_id,resort_id,started_at,ended_at) values($1,$2,$3,to_timestamp($4),to_timestamp($5))', [sid, u, 'bialka', good[0].t / 1000, good[60].t / 1000]);
    const row = (alt: number | null, lat = 49.39) => [good[5].t, lat, 20.09, alt, 3, 5, 0, 0], read = async () => (await admin.query('select lat, alt from gps_points where session_id=$1', [sid])).rows;
    await send([row(640)]); await send([row(900, 49.4), row(900, 49.4)]); expect(await read()).toEqual([{ lat: 49.39, alt: 900 }]);
    await send([row(null)]); expect((await read())[0].alt).toBe(900);
    await expect(as(K, (q) => q('select push_points($1,$2)', [sid, JSON.stringify([row(1)])]))).rejects.toThrow('Brak dostępu');
  });

  it('starsza wersja sesji nie nadpisuje nowszej', async () => {
    const pts = day(31, 2, 0.4, DAY - 40 * 86400_000), { id } = await sync(M, pts, { rev: 5 });
    const v = await as(M, (q) => q('select upsert_session($1) v', [{ id, started_at: iso(pts[0].t), ended_at: iso(pts[0].t + 1000), rev: 2 }]));
    expect(v[0].v).toBe(5);
    expect(+new Date((await as(M, (q) => q('select ended_at from tracking_sessions where id=$1', [id])))[0].ended_at)).toBe(pts[pts.length - 1].t);
  });

  it('ranking: dwa niezależne zestawienia, malejąco, z wyłączeniem wyciągów', async () => {
    const m = await sync(M, day(13, 5, 0.9));
    const r = await as(P, (q) => q("select * from group_ranking($1,'trip',null,$2)", [G, trip]));
    const sp = r.filter((x) => x.metric === 'speed'), di = r.filter((x) => x.metric === 'distance');
    expect(sp.map((x) => x.name).sort()).toEqual(['Krzysztof', 'Michał', 'Patrycja']); expect(di).toHaveLength(3);
    for (const l of [sp, di]) { expect(l.map((x) => Number(x.place))).toEqual([1, 2, 3]); expect([...l].sort((a, b) => b.value - a.value)).toEqual(l); }
    expect(di.find((x) => x.user_id === M).value).toBeCloseTo(m.a.totals.runDistance, -2);
    expect(sp[0].value).toBeLessThan(100);
  });
  it('filtry: dzień, sezon, wszystkie sezony', async () => {
    const d = iso(DAY).slice(0, 10), empty = '2024-01-05';
    expect((await as(K, (q) => q("select * from group_ranking($1,'day',$2)", [G, d]))).length).toBe(6);
    expect((await as(K, (q) => q("select * from group_ranking($1,'day',$2)", [G, empty]))).length).toBe(0);
    const s = await as(K, (q) => q("select * from group_ranking($1,'season',null,null,2015)", [G])); expect(s).toHaveLength(0);
    expect((await as(K, (q) => q("select * from group_ranking($1,'all')", [G]))).length).toBe(6);
  });
  it('samochód zgłoszony jako zjazd nie trafia do rankingu', async () => {
    const pts = filterPoints(new GpsSimulator(DAY - 86400_000, [20.2, 49.45, 700], { seed: 2 }).car(road([20.2, 49.45, 700], 8, 0.02), 25).result().points);
    const { res } = await sync(P, pts, { runs: [{ start: pts[0].t, end: pts[pts.length - 1].t, manual: true }] });
    expect(res[0].verified).toBe(false); expect(res[0].flags.length).toBeGreaterThan(0);
  });
  it('atrapa GPS i zjazd bez punktów są odrzucane', async () => {
    const pts = day(14, 1, 0.5, DAY - 2 * 86400_000).map((p) => ({ ...p, mock: true }));
    expect((await sync(P, pts)).res[0].flags).toContain('mock_location');
    const t = DAY - 9 * 86400_000, r = await as(P, async (q) => { const id = randomUUID(); await q('select upsert_session($1)', [{ id, started_at: iso(t), ended_at: iso(t + 60000) }]); return q('select * from finalize_session($1,$2)', [id, JSON.stringify([{ id: randomUUID(), started_at: iso(t), ended_at: iso(t + 60000) }])]); });
    expect(r[0].verified).toBe(false);
  });
  it('użytkownik nie może wpisać sobie wyniku bezpośrednio', async () => {
    for (const sql of ["update runs set max_speed_ms=60, verified=true", "insert into runs(id,user_id,session_id,started_at,ended_at,verified) values (gen_random_uuid(),auth.uid(),gen_random_uuid(),now(),now()+interval '1 min',true)", "insert into user_achievements values (auth.uid(),'km-500-season')", "insert into gps_points(session_id,t,lat,lon,acc) values (gen_random_uuid(),now(),1,1,1)", "select private.verify_run(gen_random_uuid())", "select private.award(auth.uid())"])
      await expect(as(K, (q) => q(sql)), sql).rejects.toThrow(/permission denied/);
  });

  it('obcy nie widzi niczego: ekipy, profili, tras, pozycji, rankingu, wydatków', async () => {
    for (const t of ['groups', 'group_members', 'trips', 'trip_members', 'tracking_sessions', 'gps_points', 'runs', 'live_locations', 'expenses', 'photos', 'invitations', 'meeting_points', 'user_achievements'])
      expect(await as(X, (q) => q(`select * from ${t}`)), t).toHaveLength(0);
    expect((await as(X, (q) => q('select id from profiles'))).map((r) => r.id)).toEqual([X]);
    await expect(as(X, (q) => q("select * from group_ranking($1,'all')", [G]))).rejects.toThrow(/Brak dostępu/);
    await expect(as(X, (q) => q("select * from people_stats($1,'all')", [G]))).rejects.toThrow(/Brak dostępu/);
  });
  it('niezalogowany nie ma dostępu do żadnej tabeli ani RPC', async () => {
    const t = (await admin.query("select tablename from pg_tables where schemaname='public'")).rows; expect(t.length).toBeGreaterThan(17);
    for (const { tablename } of t) await expect(as(null, (q) => q(`select 1 from ${tablename}`)), tablename).rejects.toThrow(/permission denied/);
    await expect(as(null, (q) => q("select create_group('x')"))).rejects.toThrow(/permission denied/);
  });
  it('członek ekipy nie widzi cudzego śladu GPS ani zjazdów, tylko wynik w rankingu', async () => {
    expect((await as(P, (q) => q('select distinct user_id from runs'))).map((r) => r.user_id)).toEqual([P]);
    expect(await as(P, (q) => q('select 1 from tracking_sessions where user_id=$1', [K]))).toHaveLength(0);
    const s = (await as(K, (q) => q('select id from tracking_sessions limit 1')))[0].id;
    expect(await as(P, (q) => q('select * from gps_points where session_id=$1', [s]))).toHaveLength(0);
    await expect(as(P, (q) => q('select push_points($1,$2)', [s, '[]']))).rejects.toThrow(/Brak dostępu/);
    await expect(as(P, (q) => q('select finalize_session($1,$2)', [s, '[]']))).rejects.toThrow(/Brak dostępu/);
  });
  it('prywatne statystyki znikają z rankingu dla innych, ale nie dla właściciela', async () => {
    await as(M, (q) => q("update profiles set stats_visibility='private' where id=$1", [M]));
    expect((await as(K, (q) => q("select * from group_ranking($1,'all')", [G]))).some((r) => r.user_id === M)).toBe(false);
    expect((await as(M, (q) => q("select * from group_ranking($1,'all')", [G]))).some((r) => r.user_id === M)).toBe(true);
    await as(M, (q) => q("update profiles set stats_visibility='groups' where id=$1", [M]));
  });

  it('lokalizacja: bez zgody nic nie wychodzi, po wyłączeniu znika natychmiast', async () => {
    const pub = (u: string) => as(u, (q) => q('select publish_location($1) n', [{ lat: 49.38, lon: 20.08, speed: 11, activity: 'run' }])).then((r) => r[0].n);
    const seen = (u: string) => as(u, (q) => q('select user_id from live_locations where group_id=$1', [G])).then((r) => r.length);
    expect(await pub(K)).toBe(0); expect(await seen(P)).toBe(0);
    await as(K, (q) => q('update group_members set share_location=true where user_id=$1 and group_id=$2', [K, G]));
    expect(await pub(K)).toBe(1); expect(await seen(P)).toBe(1); expect(await seen(X)).toBe(0);
    await as(K, (q) => q("update group_members set share_until=now()-interval '1 second' where user_id=$1", [K])); expect(await seen(P)).toBe(0);
    await as(K, (q) => q('update group_members set share_until=null where user_id=$1', [K])); expect(await seen(P)).toBe(1);
    await as(K, (q) => q('select stop_sharing()')); expect(await seen(P)).toBe(0);
    expect((await admin.query('select 1 from live_locations')).rowCount).toBe(0);
  });
  it('administrator nie może włączyć cudzej lokalizacji, a członek nadać sobie roli', async () => {
    await expect(as(K, (q) => q('update group_members set share_location=true where user_id=$1', [P]))).rejects.toThrow(/Zgodę/);
    await expect(as(P, (q) => q("update group_members set role='admin' where user_id=$1", [P]))).rejects.toThrow(/administrator/);
    await expect(as(K, (q) => q("update group_members set role='member' where user_id=$1", [K]))).rejects.toThrow(/administratora/);
  });

  it('wydatki: suma musi się zgadzać, uczestnicy z ekipy, powtórka z kolejki bez duplikatu', async () => {
    const e = { id: randomUUID(), trip_id: trip, title: 'Skipassy', amount_cents: 30001, paid_by: K, participants: [{ user_id: K, share_cents: 10001 }, { user_id: P, share_cents: 10000 }, { user_id: M, share_cents: 10000 }] };
    for (let i = 0; i < 2; i++) await as(K, (q) => q('select add_expense($1)', [e]));
    expect(await as(P, (q) => q('select * from expenses'))).toHaveLength(1);
    await expect(as(K, (q) => q('select add_expense($1)', [{ ...e, id: randomUUID(), amount_cents: 5 }]))).rejects.toThrow(/Suma/);
    await expect(as(K, (q) => q('select add_expense($1)', [{ ...e, id: randomUUID(), participants: [{ user_id: X, share_cents: 30001 }] }]))).rejects.toThrow(/spoza/);
    await expect(as(X, (q) => q('select add_expense($1)', [{ ...e, id: randomUUID() }]))).rejects.toThrow(/Brak/);
    expect((await as(P, (q) => q('delete from expenses returning id')))).toHaveLength(0);
  });
  it('powiadomienia docierają do właściwych osób i nie są edytowalne', async () => {
    const n = await as(P, (q) => q('select type from notifications')); expect(n.map((x) => x.type)).toEqual(expect.arrayContaining(['trip_created', 'expense', 'achievement']));
    await as(P, (q) => q('update notifications set read_at=now()'));
    await expect(as(P, (q) => q("update notifications set title='x'"))).rejects.toThrow(/permission denied/);
  });
  it('osiągnięcia przyznaje serwer', async () => expect((await as(K, (q) => q('select achievement_id a from user_achievements where user_id=$1', [K]))).map((r) => r.a)).toContain('first-run'));
  it('pliki: tylko własny folder i własna ekipa', async () => {
    const ins = (u: string, b: string, n: string) => as(u, (q) => q('insert into storage.objects(bucket_id,name) values ($1,$2)', [b, n]));
    await ins(K, 'avatars', `${K}/a.jpg`); await ins(K, 'skipasses', `${K}/s.jpg`); await ins(P, 'trip-photos', `${trip}/${P}/f.jpg`);
    await expect(ins(P, 'avatars', `${K}/b.jpg`)).rejects.toThrow(/row-level/); await expect(ins(X, 'trip-photos', `${trip}/${X}/f.jpg`)).rejects.toThrow(/row-level/); await expect(ins(X, 'trip-photos', `zle/${X}/f.jpg`)).rejects.toThrow(/row-level/);
    expect((await as(P, (q) => q('select bucket_id b from storage.objects'))).map((r) => r.b).sort()).toEqual(['avatars', 'trip-photos']);
    expect(await as(X, (q) => q('select * from storage.objects'))).toHaveLength(0);
  });

  it('wiele osób naraz: 8 kont synchronizuje się równolegle, w tym podwójne wysyłki', async () => {
    const code = (await as(K, (q) => q('select create_invitation($1) c', [G])))[0].c;
    const us = await Promise.all(Array.from({ length: 8 }, (_, i) => user(`Osoba${i}`)));
    await Promise.all(us.map((u) => as(u, (q) => q('select join_group($1)', [code]))));
    await Promise.all(us.flatMap((u, i) => { const pts = day(50 + i, 3), id = randomUUID(), a = analyze(pts, bialka), runs = a.runs.map((r) => ({ ...r, id: randomUUID() })); return [sync(u, pts, { id, runs }), sync(u, pts, { id, runs })]; }));
    const n = await admin.query('select user_id, count(*)::int n, count(*) filter (where verified)::int v from runs where user_id = any($1) group by 1', [us]);
    expect(n.rows).toHaveLength(8); for (const r of n.rows) { expect(r.n).toBe(3); expect(r.v).toBe(3); }
    const rk = await as(us[0], (q) => q("select * from group_ranking($1,'all')", [G])); expect(rk.filter((r) => r.metric === 'distance')).toHaveLength(11);
    expect((await admin.query('select uses from invitations where code=$1', [code])).rows[0].uses).toBe(10);
  });
  it('RODO: eksport i usunięcie konta czyści wszystko, ekipa dostaje nowego administratora', async () => {
    const x = (await as(K, (q) => q('select export_my_data() d')))[0].d; expect(x.runs.length).toBeGreaterThan(0); expect(x.profile.display_name).toBe('Krzysztof');
    await as(K, (q) => q('select delete_my_account()'));
    for (const t of ['tracking_sessions', 'runs', 'group_members', 'notifications', 'user_achievements']) expect((await admin.query(`select 1 from ${t} where user_id=$1`, [K])).rowCount, t).toBe(0);
    expect((await admin.query("select user_id from group_members where group_id=$1 and role='admin'", [G])).rowCount).toBe(1);
    await expect(as(null, (q) => q('select delete_my_account()'))).rejects.toThrow();
  });
});
