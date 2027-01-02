import { expect, test } from 'vitest';
import { analyze } from '../../src/core/engine';
import { topSpeed } from '../../src/core/format';
import { descents, isCoarse, recentPoor } from '../../src/core/coarse';
import { simulateDay } from '../../src/core/simulator';
import type { GpsPoint } from '../../src/core/types';
import { bialka, degrade, T0 } from './helpers';
test.each([3, 7, 21])('ślad zgrubny: zjazdy rozpoznane po wysokości, bez fałszywych (ziarno %i)', (seed) => {
  const day = simulateDay(bialka, T0, 6, { seed, skill: 0.5 }), all = day.truth.filter((x) => x.type === 'run'), p = degrade(day.points, seed); expect(isCoarse(p)).toBe(true); expect(isCoarse(day.points)).toBe(false);
  const drop = (a: number, b: number) => { const h = day.points.filter((q) => q.t >= a && q.t <= b && q.alt != null).map((q) => q.alt!); return Math.max(...h) - Math.min(...h); };
  const truth = all.filter((x) => drop(x.start, x.end) >= 90), runs = analyze(p, bialka).runs, full = analyze(day.points, bialka).runs;
  const hit = truth.filter((x) => runs.some((r) => r.start < x.end && r.end > x.start)).length;
  expect(hit).toBeGreaterThanOrEqual(truth.length - 1); expect(runs.length).toBeLessThanOrEqual(all.length);
  // ostrożnie: dystans i prędkość nie przekraczają tego, co wyszłoby z pełnego GPS
  expect(runs.reduce((a, r) => a + r.distance, 0)).toBeLessThan(full.reduce((a, r) => a + r.distance, 0) * 1.1);
  expect(Math.max(...runs.map((r) => r.maxSpeed))).toBeLessThanOrEqual(Math.max(...full.map((r) => r.maxSpeed)) + 1);
});
test('leżący telefon ze skaczącą pozycją i wysokością nie tworzy zjazdów', () => {
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const p = Array.from({ length: 900 }, (_, i): GpsPoint => { const acc = i % 9 ? 60 + rnd() * 400 : 8; return { t: T0 + i * 7000, lat: 49.3897 + ((rnd() - 0.5) * acc) / 111195, lon: 20.0982 + ((rnd() - 0.5) * acc) / 72000, alt: i % 50 === 7 ? 0 : i % 70 === 9 ? 860 : 705 + rnd() * 12, acc, spd: i % 9 ? null : 0, hdg: null, baro: null }; });
  expect(descents(p)).toEqual([]); expect(analyze(p, bialka).runs).toEqual([]);
});
test('noc w domu z dobrą pozycją nie ukrywa kiepskiego GPS na stoku', () => {
  const p = degrade(simulateDay(bialka, T0, 5, { seed: 7, skill: 0.5 }).points, 7), f = { ...p[0], acc: 6, spd: 0 };
  const night = Array.from({ length: 20000 }, (_, i): GpsPoint => ({ ...f, t: T0 - 3600_000 - (20000 - i) * 1000 }));
  expect(isCoarse([...night, ...p])).toBe(true); expect(analyze([...night, ...p], bialka).runs.length).toBe(analyze(p, bialka).runs.length);
});
test('ostrzeżenie o Overland bez GPS: pojawia się od razu i znika po poprawie ustawień', () => {
  const at = (n: number, acc: number) => Array.from({ length: n }, (_, i) => ({ t: T0 + i * 6000, lat: 49.38, lon: 20.08, alt: 800, acc, spd: null, hdg: null, baro: null }));
  expect(recentPoor(at(5, 300))).toBe(null); expect(recentPoor(at(12, 300))).toBe(true); expect(recentPoor([...at(100, 300), ...at(20, 5)])).toBe(false);
  expect(topSpeed(0, 2)).toBe('–'); expect(topSpeed(0, 0)).toBe('0,0'); expect(topSpeed(10, 2)).toBe('36,0');
});
const profil = (h: number[]) => h.map((alt, i): GpsPoint => ({ t: T0 + i * 15_000, lat: 49.385 + i * 1e-5, lon: 20.083, alt, acc: 90, spd: null, hdg: null, baro: null }));
const wjazd = Array.from({ length: 24 }, (_, i) => 746 + i * 5);
test('zjazd z powtórzoną lub skaczącą wysokością nadal jest rozpoznany, a jego początek to szczyt, nie skok w trakcie', () => {
  for (const h of [[848, 819, 818, 819, 800, 780, 758, 746, 746, 746], [854, 854, 834, 812, 770, 831, 831, 746, 746, 746]]) {
    const p = profil([...wjazd, 865, ...h]), d = descents(p); expect(d).toHaveLength(1); expect((d[0][0] - T0) / 15_000).toBeGreaterThanOrEqual(23); expect((d[0][0] - T0) / 15_000).toBeLessThanOrEqual(26);
  }
});
test('wysokość 0 na początku śladu to brak odczytu, a nie zjazd na poziom morza', () => {
  const p = profil([696, 697, 0, 0, 0, 700, 700, 701, 702, 703]).map((q, i) => ({ ...q, acc: i % 3 ? 40 : 58, lat: 49.3909 - i * 2e-4 })); expect(analyze(p, bialka).runs).toEqual([]);
});
