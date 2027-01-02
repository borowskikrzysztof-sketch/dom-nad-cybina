import { dayKey, seasonOf } from './format';
import type { Run } from './types';
export type Achievement = { id: string; title: string; description: string; metric: 'runs_total' | 'distance_total' | 'distance_season' | 'days_total' | 'resorts_total' | 'drop_total'; threshold: number };
/** Ten sam katalog jest w migracji SQL; o przyznaniu decyduje serwer, telefon liczy tylko postęp. */
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-run', title: 'Pierwszy zjazd', description: 'Zarejestruj swój pierwszy zjazd', metric: 'runs_total', threshold: 1 },
  { id: 'km-10', title: 'Pierwsze 10 km', description: 'Przejedź łącznie 10 km', metric: 'distance_total', threshold: 10000 },
  { id: 'km-100-season', title: '100 km w sezonie', description: 'Przejedź 100 km w jednym sezonie', metric: 'distance_season', threshold: 100000 },
  { id: 'km-500-season', title: '500 km w sezonie', description: 'Przejedź 500 km w jednym sezonie', metric: 'distance_season', threshold: 500000 },
  { id: 'runs-100', title: '100 zjazdów', description: 'Zalicz łącznie 100 zjazdów', metric: 'runs_total', threshold: 100 },
  { id: 'days-10', title: '10 dni na stoku', description: 'Spędź na stoku 10 dni', metric: 'days_total', threshold: 10 },
  { id: 'resorts-5', title: '5 ośrodków', description: 'Odwiedź 5 różnych ośrodków', metric: 'resorts_total', threshold: 5 },
  { id: 'everest', title: 'Everest w dół', description: 'Zjedź łącznie 8849 m przewyższenia', metric: 'drop_total', threshold: 8849 },
];
export type Aggregate = { runs: number; distance: number; drop: number; maxSpeed: number; avgSpeed: number; time: number; days: number; resorts: number };
export function aggregate(runs: readonly Run[]): Aggregate {
  const r = runs.filter((x) => !x.hidden && x.verified !== false), d = r.reduce((a, x) => a + x.distance, 0), t = r.reduce((a, x) => a + x.movingTime, 0);
  return { runs: r.length, distance: d, drop: r.reduce((a, x) => a + x.drop, 0), maxSpeed: r.reduce((a, x) => Math.max(a, x.maxSpeed), 0), avgSpeed: t ? d / t : 0, time: t, days: new Set(r.map((x) => dayKey(x.start))).size, resorts: new Set(r.map((x) => x.resortId).filter(Boolean)).size };
}
export function progress(runs: readonly Run[]) {
  const a = aggregate(runs), by = new Map<number, number>();
  for (const r of runs) if (!r.hidden && r.verified !== false) by.set(seasonOf(r.start), (by.get(seasonOf(r.start)) ?? 0) + r.distance);
  const m = { runs_total: a.runs, distance_total: a.distance, drop_total: a.drop, days_total: a.days, resorts_total: a.resorts, distance_season: Math.max(0, ...by.values()) };
  return ACHIEVEMENTS.map((x) => ({ ...x, value: m[x.metric], done: m[x.metric] >= x.threshold, ratio: Math.min(1, m[x.metric] / x.threshold) }));
}
