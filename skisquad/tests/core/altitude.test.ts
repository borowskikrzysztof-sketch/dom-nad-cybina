import { expect, test } from 'vitest';
import { analyze, TrackEngine } from '../../src/core/engine';
import { hasStuckAltitude, repairAltitude } from '../../src/core/filter';
import { simulateDay } from '../../src/core/simulator';
import { bialka, stuckAltitude, T0 } from './helpers';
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
