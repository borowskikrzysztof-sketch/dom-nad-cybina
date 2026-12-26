import { median, pathDistance } from './geo';
import { pointSpeeds, smoothAltitude, verifiedMaxSpeed } from './filter';
import type { GpsPoint, RunStats, Segment, SessionTotals } from './types';

export const slice = (p: readonly GpsPoint[], a: number, b: number) => {
  let lo = 0, hi = p.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (p[m].t < a) lo = m + 1; else hi = m; }
  let e = lo; while (e < p.length && p[e].t <= b) e++;
  return p.slice(lo, e);
};

export function runStats(points: readonly GpsPoint[], start: number, end: number): RunStats {
  const p = slice(points, start, end), alt = smoothAltitude(p), s = pointSpeeds(p);
  let moving = 0, drop = 0, ref: number | null = null;
  for (let i = 0; i < p.length; i++) {
    if (i) { const dt = (p[i].t - p[i - 1].t) / 1000; if (dt <= 25 && (s[i] + s[i - 1]) / 2 > 0.7) moving += dt; }
    // suma przewyższeń w dół z histerezą 4 m (odporna na falowanie wysokości)
    const a = alt[i];
    if (a != null) { if (ref == null || a > ref + 4) ref = a; else if (a < ref - 4) { drop += ref - a; ref = a; } }
  }
  const h = alt.filter((x): x is number => x != null);
  const distance = pathDistance(p);
  return {
    start, end, distance, duration: (end - start) / 1000, movingTime: moving,
    maxSpeed: verifiedMaxSpeed(p), avgSpeed: moving > 0 ? distance / moving : 0,
    altStart: h.length ? median(h.slice(0, 5)) : null, altEnd: h.length ? median(h.slice(-5)) : null, drop,
  };
}

export function sessionTotals(segs: readonly Segment[], runs: readonly RunStats[], pausedMs = 0): SessionTotals {
  const T = (t: string[]) => segs.filter((s) => t.includes(s.type)).reduce((a, s) => a + (s.end - s.start) / 1000, 0);
  const d = runs.reduce((a, r) => a + r.distance, 0), mv = runs.reduce((a, r) => a + r.movingTime, 0);
  const span = segs.length ? (segs[segs.length - 1].end - segs[0].start) / 1000 : 0;
  return {
    runs: runs.length, runDistance: d, maxSpeed: runs.reduce((a, r) => Math.max(a, r.maxSpeed), 0), avgSpeed: mv ? d / mv : 0,
    drop: runs.reduce((a, r) => a + r.drop, 0), runTime: T(['run']), liftTime: T(['lift']), restTime: T(['rest']),
    otherTime: T(['walk', 'car', 'unknown']), totalTime: Math.max(0, span - pausedMs / 1000),
  };
}

/** Rozrzedza punkty do wysyłki: zjazdy w pełnej rozdzielczości, reszta oszczędnie. */
export function thinForUpload(p: readonly GpsPoint[], segs: readonly Segment[]): GpsPoint[] {
  const gap: Record<string, number> = { run: 0, lift: 5000, car: 10000, walk: 5000, rest: 30000, unknown: 3000 };
  const out: GpsPoint[] = []; let j = 0, last = -Infinity;
  for (const q of p) {
    while (j < segs.length - 1 && q.t > segs[j].end) j++;
    const g = gap[segs[j]?.type ?? 'unknown'];
    const edge = segs[j] && (Math.abs(q.t - segs[j].start) < 3000 || Math.abs(q.t - segs[j].end) < 3000);
    if (q.t - last >= g || edge) { out.push(q); last = q.t; }
  }
  return out;
}
export const kmh = (ms: number) => ms * 3.6;
