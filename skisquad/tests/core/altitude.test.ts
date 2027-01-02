import { expect, test } from 'vitest';
import { analyze, TrackEngine } from '../../src/core/engine';
import { hasStuckAltitude, repairAltitude } from '../../src/core/filter';
import { simulateDay } from '../../src/core/simulator';
import { bialka, frozenAltitude, stuckAltitude, T0 } from './helpers';
import { resorts } from './helpers';
test.each([3, 7, 21])('zawieszona wysokość (Android) nie dzieli zjazdów i nie robi ich z wyciągu (ziarno %i)', (seed) => {
  const good = simulateDay(bialka, T0, 6, { seed, skill: 0.5 }).points.map((q) => ({ ...q, baro: null })), bad = stuckAltitude(good);
  expect(hasStuckAltitude(good)).toBe(false); expect(repairAltitude(good)).toBe(good); expect(hasStuckAltitude(bad)).toBe(true);
  const a = analyze(good, bialka).runs, b = analyze(bad, bialka).runs; expect(b.length).toBe(a.length);
  b.forEach((r, i) => { expect(Math.abs(r.start - a[i].start)).toBeLessThan(45_000); expect(Math.abs(r.distance - a[i].distance)).toBeLessThan(a[i].distance * 0.15 + 30); });
  const e = new TrackEngine(bialka, true); for (let i = 0; i < bad.length; i += 10) e.add(bad.slice(i, i + 10)); expect(e.finish().runs.length).toBe(a.length);
});
test('postój na stałej wysokości to nie zawieszony czujnik', () => {
  const p = simulateDay(bialka, T0, 1, { seed: 3 }).points.slice(0, 200).map((q) => ({ ...q, alt: 700 })); expect(hasStuckAltitude(p)).toBe(false);
});
test.each([3, 7, 21])('wysokość zamrożona na całe zjazdy: liczymy z mapy tras (ziarno %i)', (seed) => {
  const good = simulateDay(bialka, T0, 6, { seed, skill: 0.5 }).points.map((q) => ({ ...q, baro: null })), bad = frozenAltitude(good), a = analyze(good, bialka).runs;
  expect(hasStuckAltitude(good, bialka)).toBe(false); expect(repairAltitude(good, bialka)).toBe(good); expect(hasStuckAltitude(bad, bialka)).toBe(true);
  const b = analyze(bad, bialka).runs, e = new TrackEngine(bialka, true); for (let i = 0; i < bad.length; i += 10) e.add(bad.slice(i, i + 10));
  expect(b.length).toBe(a.length); expect(e.finish().runs.length).toBe(a.length); expect(e.live().runs.length).toBe(a.length);
  b.forEach((r, i) => { expect(Math.abs(r.distance - a[i].distance)).toBeLessThan(a[i].distance * 0.15 + 40); expect(Math.abs(r.drop - a[i].drop)).toBeLessThan(a[i].drop * 0.25 + 15); });
});
test('jeden krótki zjazd z zamrożoną albo zerową wysokością też się liczy', () => {
  const d = simulateDay(bialka, T0, 1, { seed: 3 }), r = d.truth.find((x) => x.type === 'run')!, p = d.points.filter((q) => q.t >= r.start - 20_000 && q.t <= r.end + 20_000);
  for (const alt of [734, 0]) expect(analyze(p.map((q) => ({ ...q, alt, baro: null })), bialka).runs).toHaveLength(1);
});
test('zamrożona wysokość drgająca o centymetry (tak podaje ją Android) też jest rozpoznawana', () => {
  const d = simulateDay(bialka, T0, 1, { seed: 3 }), r = d.truth.find((x) => x.type === 'run')!, p = d.points.filter((q) => q.t >= r.start - 20_000 && q.t <= r.end + 20_000).map((q, i) => ({ ...q, alt: 915.3 + Math.sin(i) * 0.4 + i * 0.004, baro: null }));
  expect(hasStuckAltitude(p, bialka)).toBe(true); expect(analyze(p, bialka).runs).toHaveLength(1);
});
test('sprawna wysokość w innych ośrodkach nie jest uznawana za zamrożoną', () => { for (const r of resorts) { let p; try { p = simulateDay(r, T0, 2, { seed: 5 }).points; } catch { continue; } expect(hasStuckAltitude(p, r), r.id).toBe(false); } });
test('pojedyncze zera zamiast wysokości nie unieważniają dobrego śladu, a jazda na samych zerach idzie z mapy', () => {
  const p = simulateDay(bialka, T0, 2, { seed: 3, skill: 0.6 }).points.map((q) => ({ ...q, baro: null })), some = p.map((q, i) => (i % 40 ? q : { ...q, alt: 0 }));
  const fixed = repairAltitude(some, bialka); expect(fixed.every((q, i) => i % 40 === 0 || q.alt === p[i].alt)).toBe(true); expect(analyze(some, bialka).runs.length).toBe(analyze(p, bialka).runs.length); expect(analyze(p.map((q) => ({ ...q, alt: 0 })), bialka).runs.length).toBe(2);
});
