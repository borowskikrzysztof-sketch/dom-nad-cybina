import { expect, test } from 'vitest';
import { verifiedMaxSpeed } from '../../src/core/filter';
// 20 m/s po mapie i 5 m/s w dół
const ride = (alt: (i: number) => number | null) => Array.from({ length: 40 }, (_, i) => ({ t: 1_800_000_000_000 + i * 1000, lat: 49.4 + (i * 20) / 111195, lon: 20, alt: alt(i), acc: 5, spd: 20 }));
test('prędkość maksymalna jest liczona wzdłuż stoku', () => {
  expect(verifiedMaxSpeed(ride((i) => 900 - i * 5))).toBeCloseTo(Math.hypot(20, 5), 1);
  for (const f of [() => 900, () => null, () => 0, (i: number) => 900 + i * 5]) expect(verifiedMaxSpeed(ride(f))).toBeCloseTo(20, 5);
  expect(verifiedMaxSpeed(ride((i) => 9000 - i * 90))).toBeLessThan(22.5); // skok wysokości nie robi rekordu
});
