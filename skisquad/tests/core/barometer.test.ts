import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { analyze } from '../../src/core/engine';
import { simulateDay } from '../../src/core/simulator';
import type { GpsPoint } from '../../src/core/types';
import { resortById } from '../../src/services/resorts';
const r = resortById('bialka')!;
it('zacięty barometr nie kasuje zjazdu – liczy się wysokość z GPS', () => {
  const raw = JSON.parse(readFileSync(new URL('../android/trasa.json', import.meta.url), 'utf8')) as number[][];
  for (const lost of [0, 0.1, 0.25]) { // część pomiarów (po zabiciu procesu) może nie mieć ciśnienia
    const p: GpsPoint[] = raw.map((q, i) => ({ t: 1.8e12 + q[0] * 1000, lat: q[1], lon: q[2], alt: q[3], acc: 5, spd: q[4], hdg: null, baro: i < raw.length * (1 - lost) ? 0 : null }));
    expect(analyze(p, r).runs).toHaveLength(1);
  }
});
it('zacięty barometr przez cały dzień: te same zjazdy; sprawny z dryfem pogody nadal pomaga', () => {
  const day = simulateDay(r, Date.UTC(2026, 11, 20, 8), 5, { seed: 7, skill: 0.6, baro: true }), real = day.truth.filter((x) => x.type === 'run').length, t0 = day.points[0].t;
  expect(analyze(day.points.map((q) => ({ ...q, baro: 12 })), r).runs).toHaveLength(real);
  expect(analyze(day.points.map((q) => ({ ...q, baro: q.baro! + ((q.t - t0) / 3600_000) * 15 })), r).runs).toHaveLength(real);
});
