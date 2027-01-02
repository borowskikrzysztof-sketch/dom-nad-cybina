import { dayKey } from './format';
import type { GpsPoint } from './types';
export type Place = { resort: string; points: GpsPoint[] };
const NIGHT = 4 * 3600_000;
/** Dzień narciarski zaczyna się o 4 rano. Krótkiej jazdy w środku nocy nie dzielimy. */
export const newDay = (start: number, t: number) => t - start > NIGHT && dayKey(t - NIGHT) !== dayKey(start - NIGHT);
/**
 * Overland potrafi nagrywać całą dobę, więc jeden nieprzerwany ślad obejmuje kilka dni i różne góry. Każdy dzień i każdy ośrodek to osobna jazda,
 * bo jazda ma jedną mapę tras. Punkty z dala od ośrodków (dom, dojazd) odpadają. `near` dostaje też bieżący ośrodek, żeby sąsiednie się nie przeplatały.
 */
export function places(p: readonly GpsPoint[], near: (q: GpsPoint, cur: string | null) => string | null, gapMs = 30 * 60_000): Place[] {
  const out: Place[] = []; let c: Place | null = null;
  for (const q of p) {
    const id = near(q, c?.resort ?? null); if (!id) continue;
    if (!c || id !== c.resort || q.t - c.points[c.points.length - 1].t > gapMs || newDay(c.points[0].t, q.t)) out.push((c = { resort: id, points: [] }));
    c.points.push(q);
  }
  // ośrodek mijany po drodze: mniej niż pół godziny i zaraz inne góry
  return out.filter((x, i) => !out[i + 1] || out[i + 1].resort === x.resort || x.points[x.points.length - 1].t - x.points[0].t >= 30 * 60_000);
}
