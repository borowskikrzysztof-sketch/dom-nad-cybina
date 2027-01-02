import { describe, expect, it } from 'vitest';
import { applyOverrides, classify } from '../../src/core/classify';
import { analyze, TrackEngine } from '../../src/core/engine';
import { filterPoints, GpsFilter, verifiedMaxSpeed } from '../../src/core/filter';
import { haversine, lineLength, pathDistance } from '../../src/core/geo';
import { GpsSimulator, loops, simulateDay } from '../../src/core/simulator';
import { thinForUpload } from '../../src/core/stats';
import type { GpsPoint, LonLatAlt } from '../../src/core/types';
import { bialka, resorts, road, T0 } from './helpers';

const pt = (i: number, m: number, spd: number | null, acc = 5): GpsPoint => ({ t: T0 + i * 1000, lat: 49.38 - m / 111195, lon: 20.08, alt: 900 - m * 0.2, acc, spd });
const types = (s: { type: string }[]) => s.map((x) => x.type);

describe('dystans i prędkość', () => {
  it('haversine: 1° szerokości ≈ 111,2 km', () => expect(haversine(49, 20, 50, 20)).toBeCloseTo(111195, -2));
  it('dystans prostego przejazdu z dokładnością 1%', () => expect(pathDistance(Array.from({ length: 101 }, (_, i) => pt(i, i * 10, 10)))).toBeCloseTo(1000, -1));
  it('drgania na postoju nie nabijają kilometrów', () => {
    const s = new GpsSimulator(T0, [20.08, 49.38, 900], { seed: 3 }).rest(1800).result();
    const real = pathDistance(filterPoints(s.points));
    const naive = s.points.reduce((a, p, i) => (i ? a + haversine(s.points[i - 1].lat, s.points[i - 1].lon, p.lat, p.lon) : 0), 0);
    expect(real).toBeLessThan(naive * 0.6);
    expect(analyze(filterPoints(s.points), bialka).totals.runDistance).toBe(0);
  });
  it('prędkość maksymalna przy zapisie co 5 sekund; pojedynczy skok nadal nie przechodzi', () => {
    const d = simulateDay(bialka, T0, 2, { seed: 4 }), full = analyze(filterPoints(d.points), bialka).runs, rare = analyze(filterPoints(d.points.filter((_, k) => k % 5 === 0)), bialka).runs;
    expect(rare).toHaveLength(full.length); rare.forEach((r, k) => { expect(r.maxSpeed).toBeGreaterThan(full[k].maxSpeed * 0.75); expect(r.maxSpeed).toBeLessThan(full[k].maxSpeed * 1.1); });
    const flat = Array.from({ length: 9 }, (_, k) => ({ t: T0 + k * 5000, lat: 49.38 + k * 0.0002, lon: 20.08, alt: 800, acc: 5, spd: k === 4 ? 40 : 4.4, hdg: null, baro: null })); expect(verifiedMaxSpeed(flat)).toBeLessThan(6);
  });
  it('pojedynczy skok prędkości nie staje się rekordem', () => {
    const p = Array.from({ length: 60 }, (_, i) => pt(i, i * 12, 12)), clean = verifiedMaxSpeed(p); p[30].spd = 45;
    expect(clean).toBeGreaterThan(12); expect(clean).toBeLessThan(12.5); expect(verifiedMaxSpeed(p)).toBeCloseTo(clean, 1);
  });
  it('fałszywy Doppler niepotwierdzony pozycją jest odrzucany', () => {
    const p = Array.from({ length: 60 }, (_, i) => pt(i, i * 10, i > 20 && i < 30 ? 40 : 10));
    expect(verifiedMaxSpeed(p)).toBeLessThan(18);
  });
  it('prawdziwy, utrzymany przyrost prędkości jest zaliczany', () => {
    let m = 0; const p = Array.from({ length: 60 }, (_, i) => { const v = i > 20 && i < 30 ? 19 : 12; m += v; return pt(i, m, v); });
    expect(verifiedMaxSpeed(p)).toBeCloseTo(19, 0);
  });
});

describe('filtr odczytów', () => {
  it('odrzuca słabą dokładność, cofnięty czas, teleport, atrapę i NaN', () => {
    const f = new GpsFilter(); expect(f.check(pt(0, 0, 5))).toBeNull();
    expect(f.check(pt(1, 5, 5, 90))).toBe('accuracy'); expect(f.check(pt(-3, 0, 5))).toBe('order');
    expect(f.check(pt(2, 2000, 5))).toBe('jump'); expect(f.check({ ...pt(3, 15, 5), mock: true })).toBe('mock');
    expect(f.check({ ...pt(4, 15, 5), lat: NaN })).toBe('invalid'); expect(f.check(pt(5, 25, 5))).toBeNull();
  });
  it('po trwałej zmianie położenia (tunel, prom) zaczyna ufać nowym odczytom', () => {
    const f = new GpsFilter(); f.check(pt(0, 0, 5));
    const r = Array.from({ length: 6 }, (_, i) => f.check(pt(i + 1, 5000 + i * 5, 5)));
    expect(r[4]).toBeNull(); expect(r[5]).toBeNull();
  });
});

const L = loops(bialka);
describe('rozpoznawanie aktywności', () => {
  it('Białka ma pętle wyciąg–trasa z danych OSM', () => expect(L.length).toBeGreaterThan(3));
  it.each([['z danymi o trasach', bialka], ['bez danych o trasach', null]])('wyciąg → postój → zjazd (%s)', (_n, ctx) => {
    for (let k = 0; k < L.length; k++) {
      const s = new GpsSimulator(T0, L[k].lift[0], { seed: k + 1 }).rest(60).lift(L[k].lift).rest(40).run(L[k].run).rest(60).result();
      const a = analyze(filterPoints(s.points), ctx);
      expect(a.runs, `pętla ${k}: ${types(a.segments)}`).toHaveLength(1);
      // bez mapy bardzo płaskie orczyki są nieodróżnialne od jazdy po równym – wtedy uczciwie „niepewny"
      const lc = L[k].lift, rise = lc[lc.length - 1][2] - lc[0][2];
      if (ctx || rise / lineLength(lc) > 0.09) expect(types(a.segments), `wyciąg ${k}`).toContain('lift');
      const tr = s.truth.find((x) => x.type === 'run')!;
      expect(Math.abs(a.runs[0].distance - tr.distance) / tr.distance).toBeLessThan(0.15);
    }
  });
  it('pełny dzień: liczba zjazdów i dystans dla wielu ziaren, ze skokami i zanikami GPS', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = simulateDay(bialka, T0, 10, { seed, skill: seed / 12, spikes: true, dropouts: seed % 3 === 0, baro: seed % 2 === 0, doppler: seed % 5 !== 0 });
      const a = analyze(filterPoints(s.points), bialka), tr = s.truth.filter((x) => x.type === 'run');
      expect(a.runs.length, `ziarno ${seed}: ${types(a.segments)}`).toBe(10);
      const d = tr.reduce((x, y) => x + y.distance, 0);
      expect(Math.abs(a.totals.runDistance - d) / d, `dystans, ziarno ${seed}`).toBeLessThan(seed % 3 ? 0.1 : 0.17);
      expect(a.totals.maxSpeed).toBeLessThan(27.5);
      const lift = s.truth.filter((x) => x.type === 'lift').reduce((x, y) => x + (y.end - y.start) / 1000, 0);
      expect(Math.abs(a.totals.liftTime - lift) / lift).toBeLessThan(0.2);
    }
  });
  it('działa we wszystkich ośrodkach, które mają dane pętli', () => {
    let n = 0;
    for (const r of resorts) {
      if (!loops(r).length) continue; n++;
      const s = simulateDay(r, T0, 6, { seed: 42 }); const a = analyze(filterPoints(s.points), r);
      expect(a.runs.length, `${r.name}: ${types(a.segments)}`).toBe(6);
    }
    expect(n).toBeGreaterThan(6);
  });
  it('samochód nie liczy się do zjazdów – z danymi i bez', () => {
    for (const ctx of [bialka, null]) for (let seed = 1; seed < 8; seed++) {
      const s = new GpsSimulator(T0, [20.2, 49.45, 700], { seed }).rest(60).car(road([20.2, 49.45, 700], 12, 0.05, 0.4 + seed / 10), 12 + seed).rest(90).result();
      const a = analyze(filterPoints(s.points), ctx);
      expect(a.runs, `ziarno ${seed}: ${types(a.segments)}`).toHaveLength(0);
      expect(types(a.segments)).toContain('car');
    }
  });
  it('samochód z postojami na światłach i zjazdem z przełęczy', () => {
    const r1 = road([20.2, 49.45, 900], 5), e = r1[r1.length - 1], down: LonLatAlt[] = [e];
    for (let i = 0; i < 40; i++) { const p = down[i]; down.push([p[0] + (Math.sin(i / 3) * 100) / 72000, p[1] + 60 / 111195, p[2] - 6]); }
    const s = new GpsSimulator(T0, r1[0], { seed: 5 }).car(r1, 16).rest(50).car(down, 14).rest(40).car(road(down[40], 4), 15).result();
    expect(analyze(filterPoints(s.points), bialka).runs).toHaveLength(0);
  });
  it('chodzenie i podejście z nartami nie są zjazdem ani wyciągiem', () => {
    const w: LonLatAlt[] = Array.from({ length: 12 }, (_, i) => [20.1 + i * 0.0006, 49.39 + Math.sin(i) * 0.0002, 700 + i * 2]);
    const a = analyze(filterPoints(new GpsSimulator(T0, w[0], { seed: 2 }).rest(60).walk(w).rest(60).result().points), null);
    expect(a.runs).toHaveLength(0); expect(types(a.segments)).toContain('walk'); expect(types(a.segments)).not.toContain('lift');
  });
  it('krótki postój na trasie nie dzieli zjazdu, a drugi wjazd – dzieli', () => {
    const l = L[0], m = l.run.length >> 1;
    const s = new GpsSimulator(T0, l.lift[0], { seed: 9 }).lift(l.lift).rest(30).run(l.run.slice(0, m + 1)).rest(70).run(l.run.slice(m)).rest(90).lift(l.lift).rest(30).run(l.run).rest(30).result();
    expect(analyze(filterPoints(s.points), bialka).runs).toHaveLength(2);
  });
  it('bez danych wysokości wynik nie jest zgadywany jako zjazd', () => {
    const s = new GpsSimulator(T0, L[0].run[0], { seed: 1 }).run(L[0].run).result();
    expect(classify(filterPoints(s.points.map((p) => ({ ...p, alt: null, baro: null }))), null).some((x) => x.type === 'run')).toBe(false);
  });
  it('ręczna korekta zmienia statystyki i jest oznaczona', () => {
    const s = simulateDay(bialka, T0, 2, { seed: 1 }), p = filterPoints(s.points), a = analyze(p, bialka), r = a.segments.find((x) => x.type === 'run')!;
    const b = analyze(p, bialka, [{ start: r.start, end: r.end, type: 'car', at: 1 }]);
    expect(b.runs).toHaveLength(1);
    expect(b.segments.find((x) => x.start === r.start)).toMatchObject({ type: 'car', manual: true, autoType: 'run' });
    expect(applyOverrides(b.segments, [{ start: r.start, end: r.end, type: 'run', at: 2 }]).find((x) => x.start === r.start)?.manual).toBe(false);
  });
});

describe('silnik na żywo', () => {
  it('strumień daje ten sam wynik co analiza całości', () => {
    const s = simulateDay(bialka, T0, 8, { seed: 4, spikes: true }), e = new TrackEngine(bialka);
    for (let i = 0; i < s.points.length; i += 3) e.add(s.points.slice(i, i + 3));
    expect(e.finish().runs).toHaveLength(8);
    expect(Math.abs(e.live().runs.length - 8)).toBeLessThanOrEqual(1);
    expect(e.live().totals.runDistance / e.finish().totals.runDistance).toBeCloseTo(1, 1);
  });
  it('8-godzinny dzień przelicza się szybko', () => {
    const s = simulateDay(bialka, T0, 40, { seed: 8 }), e = new TrackEngine(bialka), t = performance.now();
    for (let i = 0; i < s.points.length; i += 2) e.add(s.points.slice(i, i + 2));
    const per = (performance.now() - t) / (s.points.length / 2);
    expect(s.points.length).toBeGreaterThan(15000); expect(per).toBeLessThan(6);
  });
  it('rozrzedzanie do wysyłki zachowuje dystans zjazdów', () => {
    const s = simulateDay(bialka, T0, 5, { seed: 6 }), p = filterPoints(s.points), a = analyze(p, bialka), th = thinForUpload(p, a.segments);
    expect(th.length).toBeLessThan(p.length * 0.7);
    for (const r of a.runs) expect(pathDistance(th.filter((q) => q.t >= r.start && q.t <= r.end))).toBeCloseTo(r.distance, 0);
  });
});
