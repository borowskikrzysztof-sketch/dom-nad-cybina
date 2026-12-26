import { readFileSync } from 'node:fs';
import type { LonLatAlt, Resort } from '../../src/core/types';
export const resorts: Resort[] = JSON.parse(readFileSync(new URL('../../assets/data/resorts.json', import.meta.url), 'utf8'));
export const bialka = resorts[0];
export const T0 = Date.UTC(2026, 0, 17, 8, 0, 0);
/** droga: długa łamana o łagodnych, naprzemiennych nachyleniach */
export function road(from: LonLatAlt, km: number, grade = 0.03, bend = 0.5): LonLatAlt[] {
  const c: LonLatAlt[] = [from]; let h = 0.4;
  for (let i = 0; i < km * 10; i++) { h += Math.sin(i * bend) * 0.35; const p = c[c.length - 1]; c.push([p[0] + (Math.sin(h) * 100) / 72000, p[1] + (Math.cos(h) * 100) / 111195, p[2] + Math.sin(i / 6) * grade * 100]); }
  return c;
}
