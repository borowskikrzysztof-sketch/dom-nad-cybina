import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DemoBackend, ME } from '../../src/data/demoBackend';
import { hasOverlap, pullServer } from '../../src/data/added';
import { backoff, syncAll } from '../../src/data/sync';
import { MemoryStore, SqlStore, type LocalStore, type Sql } from '../../src/data/store';
import type { Backend } from '../../src/data/backend';
import { analyze, TrackEngine } from '../../src/core/engine';
import { filterPoints } from '../../src/core/filter';
import { simulateDay } from '../../src/core/simulator';
import type { Run, Session } from '../../src/core/types';
import { bialka, resorts, T0 } from './helpers';

const sqlite = (path = ':memory:') => { const d = new DatabaseSync(path); const s: Sql = { exec: async (q) => { d.exec(q); }, run: async (q, p = []) => { d.prepare(q).run(...(p as any[])); }, all: async (q, p = []) => d.prepare(q).all(...(p as any[])) as any[], tx: async (f) => { d.exec('begin'); try { await f(); d.exec('commit'); } catch (e) { d.exec('rollback'); throw e; } } }; return { s, d }; };
const day = filterPoints(simulateDay(bialka, T0, 3, { seed: 2 }).points), an = analyze(day, bialka);
const sess = (id: string): Session => ({ id, resortId: 'bialka', tripId: null, startedAt: day[0].t, endedAt: day[day.length - 1].t, status: 'finished', pauses: [], totals: an.totals, overrides: [], synced: false });
const runs = (id: string): Run[] => an.runs.map((r, i) => ({ ...r, id: `${id}-${i}`, sessionId: id, resortId: 'bialka', verified: null, flags: [] }));
const fill = async (s: LocalStore, id = 's1') => { await s.addPoints(id, day); await s.saveSession(sess(id)); await s.replaceRuns(id, runs(id)); await s.enqueue('session', id, {}); };
const ctx = () => bialka;
const api = (f: Partial<Backend>) => f as Backend;

describe.each([['SQLite', async () => SqlStore.open(sqlite().s)], ['pamięć', async () => new MemoryStore()]])('magazyn lokalny: %s', (_n, mk: () => Promise<LocalStore>) => {
  it('punkty bez duplikatów, zakres, sesje, zjazdy', async () => {
    const s = await mk(); await fill(s); await s.addPoints('s1', day.slice(0, 50));
    expect(await s.points('s1')).toEqual(day.map((p) => expect.objectContaining({ t: p.t, lat: p.lat, spd: p.spd })));
    expect((await s.points('s1', day[10].t, day[19].t)).length).toBe(10);
    expect((await s.runs()).length).toBe(3); expect((await s.sessions())[0].id).toBe('s1');
    await s.deleteSession('s1'); expect(await s.points('s1')).toHaveLength(0); expect(await s.runs()).toHaveLength(0); expect(await s.queueSize()).toBe(0);
  });
  it('kolejka: brak sieci → odroczenie, powrót sieci → wysyłka i wynik weryfikacji', async () => {
    const s = await mk(); await fill(s); let online = false, calls = 0;
    const b = api({ syncSession: async (_s, p, r) => { calls++; if (!online) throw new Error('Network request failed'); expect(p.length).toBeGreaterThan(200); return r.map((x, i) => ({ id: x.id, verified: i !== 1, flags: i === 1 ? ['too_flat'] : [] })); } });
    expect(await syncAll(s, b, ctx)).toEqual({ sent: 0, failed: 1, left: 1 }); expect((await s.queue(9e15))[0].error).toContain('Network');
    expect((await syncAll(s, b, ctx)).sent).toBe(0); expect(calls).toBe(1); // odczekuje odstęp
    online = true; expect(await syncAll(s, b, ctx, true)).toEqual({ sent: 1, failed: 0, left: 0 });
    expect((await s.session('s1'))!.synced).toBe(true); expect((await s.runs()).reverse().map((r) => r.verified)).toEqual([true, false, true]);
  });
  it('zmiana w trakcie wysyłki nie ginie', async () => {
    const s = await mk(); await fill(s);
    await syncAll(s, api({ syncSession: async () => { await s.enqueue('session', 's1', { v: 2 }); return []; } }), ctx);
    expect(await s.queueSize()).toBe(1);
  });
  it('równoległe wywołania synchronizacji nie dublują wysyłki', async () => {
    const s = await mk(); await fill(s); let n = 0; const b = api({ syncSession: async () => { n++; await new Promise((r) => setTimeout(r, 20)); return []; } });
    await Promise.all([syncAll(s, b, ctx), syncAll(s, b, ctx), syncAll(s, b, ctx)]); expect(n).toBe(1);
  });
});
it('awaria aplikacji: sesja odtwarza się z punktów zapisanych na dysku', async () => {
  const path = `/tmp/skisquad-${process.pid}-${Date.now()}.db`, a = sqlite(path), s = await SqlStore.open(a.s), half = day.length >> 1;
  for (let i = 0; i < half; i += 7) await s.addPoints('x', day.slice(i, Math.min(half, i + 7)));
  // proces ginie bez zamknięcia bazy; nowy proces otwiera ten sam plik
  const s2 = await SqlStore.open(sqlite(path).s), e = new TrackEngine(bialka); e.add(await s2.points('x')); e.add(day.slice(half));
  expect(e.points.length).toBe(day.length); expect(e.finish().runs).toHaveLength(3);
});
it('odstępy ponowień rosną do 30 min', () => { expect(backoff(1)).toBe(30000); expect(backoff(20)).toBe(1_800_000); });
it('tryb demo: spójne dane, dwa rankingi, żadnych prawdziwych identyfikatorów', async () => {
  const st = new MemoryStore(), d = await DemoBackend.open(st, resorts), g = (await d.groups())[0].id;
  for (const scope of ['day', 'season', 'all'] as const) { const r = await d.ranking(g, { scope }); expect(r.speed).toHaveLength(4); expect(r.distance.map((x) => x.value)).toEqual([...r.distance.map((x) => x.value)].sort((a, b) => b - a)); expect(r.speed[0].value).toBeLessThan(110); }
  const tr = (await d.trips(g))[0]; expect((await d.ranking(g, { scope: 'trip', tripId: tr.id })).distance).toHaveLength(4);
  expect((await d.live(g)).length).toBe(3); expect((await d.members(g)).every((m) => m.userId.startsWith('demo-'))).toBe(true);
  await d.setSharing(g, false); await d.publishLocation({ lat: 1, lon: 1 }); expect((await d.live(g)).some((l) => l.userId === ME)).toBe(false);
});
describe('zjazdy dopisane na serwerze, gdy aplikacja jest otwarta', () => {
  const T = Date.now() - 3600_000, watch = (km: number): Run[] => an.runs.map((r, i) => ({ ...r, id: `w${i}`, sessionId: 'w', start: T + i * 600_000, end: T + i * 600_000 + 60_000, distance: km, resortId: 'bialka', verified: true, flags: ['added', 'watch'] }));
  const gps = watch(1).map((r, i) => ({ ...r, id: `g${i}`, sessionId: 's1', verified: null, flags: [] as string[] })), W = { ...sess('w'), synced: true };
  it('odrzucone jako duplikat z GPS ustępują zjazdom z zegarka, a poprawki na serwerze dochodzą', async () => {
    const s = new MemoryStore(); await fill(s); await s.replaceRuns('s1', gps); let km = 500, asked: string[] = [];
    const b = api({ syncSession: async (_s, _p, r) => r.map((x) => ({ id: x.id, verified: false, flags: ['overlap'] })) as any, pullHistory: async (k) => { asked = k; return k.includes('w') ? [] : [{ session: W, runs: watch(km), points: [] }]; } });
    await syncAll(s, b, ctx); expect(await hasOverlap(s)).toBe(true);
    expect(await pullServer(b, s)).toBe(true); expect((await s.runs()).map((r) => r.id).sort()).toEqual(['w0', 'w1', 'w2']); expect(await hasOverlap(s)).toBe(false); expect((await s.points('s1')).length).toBe(day.length);
    expect(await pullServer(b, s)).toBe(false); expect(asked).toEqual(['s1']); km = 700; expect(await pullServer(b, s)).toBe(true); expect((await s.runs()).every((r) => r.distance === 700)).toBe(true);
  });
  it('jazda usunięta w telefonie bez sieci nie wraca', async () => {
    const s = new MemoryStore(); await s.enqueue('session-delete', 'w', {}); expect(await pullServer(api({ pullHistory: async () => [{ session: W, runs: watch(1), points: [] }] }), s)).toBe(false); expect(await s.sessions()).toHaveLength(0);
  });
});
