import type { GpsPoint } from './types';
/** Dzieli ślad z całego dnia na jazdy: przerwa dłuższa niż `gapMs` albo doba kończy jazdę. */
export function chunks(p: readonly GpsPoint[], gapMs = 30 * 60_000, maxMs = 20 * 3600_000): GpsPoint[][] {
  const out: GpsPoint[][] = []; let c: GpsPoint[] = [];
  for (const q of p) { if (c.length && (q.t - c[c.length - 1].t > gapMs || q.t - c[0].t > maxMs)) { out.push(c); c = []; } c.push(q); }
  if (c.length) out.push(c); return out;
}
/** Czy nagrywanie przerwano tak dawno, że o wznowienie trzeba zapytać (10 min bez pomiaru, licząc też start i wznowienia po pauzie). */
export const isAbandoned = (lastPoint: number | null, s: { startedAt: number; pauses: [number, number | null][] }, now: number) =>
  now - Math.max(lastPoint ?? 0, s.startedAt, ...s.pauses.map(([, b]) => b ?? 0)) > 10 * 60_000;
