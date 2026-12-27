import { dist, MAX_PLAUSIBLE } from './geo';
import type { GpsPoint } from './types';

export type RejectReason = 'order' | 'accuracy' | 'invalid' | 'jump' | 'mock';
export const MAX_ACC = 40;

/**
 * Filtr strumieniowy surowych odczytów. Odrzuca pomiary niedokładne, cofnięte w czasie i „teleporty".
 * Po kilku kolejnych, spójnych ze sobą odrzuceniach (np. po wyjściu z tunelu) akceptuje nowe położenie.
 */
export class GpsFilter {
  last: GpsPoint | null = null;
  private pending: GpsPoint[] = [];
  rejected: Record<RejectReason, number> = { order: 0, accuracy: 0, invalid: 0, jump: 0, mock: 0 };
  constructor(private allowMock = false) {}

  check(p: GpsPoint): RejectReason | null {
    const r = this.test(p);
    if (r) this.rejected[r]++;
    return r;
  }
  private test(p: GpsPoint): RejectReason | null {
    if (![p.t, p.lat, p.lon, p.acc].every(Number.isFinite) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180 || (p.lat === 0 && p.lon === 0)) return 'invalid';
    if (p.mock && !this.allowMock) return 'mock';
    if (p.acc < 0 || p.acc > MAX_ACC) return 'accuracy';
    const l = this.last;
    if (!l) { this.last = p; return null; }
    if (p.t <= l.t) return 'order';
    if (this.plausible(l, p)) { this.last = p; this.pending = []; return null; }
    const prev = this.pending[this.pending.length - 1];
    if (prev && !this.plausible(prev, p)) this.pending = [];
    this.pending.push(p);
    if (this.pending.length >= 5) { this.pending = []; this.last = p; return null; }
    return 'jump';
  }
  private plausible(a: GpsPoint, b: GpsPoint): boolean {
    const dt = (b.t - a.t) / 1000, d = Math.max(0, dist(a, b) - (a.acc + b.acc) * 0.5);
    const v = d / Math.max(dt, 0.2);
    if (v > MAX_PLAUSIBLE) return false;
    // skok nagle niezgodny z prędkością Dopplera obu odczytów
    if (dt <= 5 && a.spd != null && b.spd != null) {
      const ref = Math.max(a.spd, b.spd, 0);
      if (v > ref * 2 + 12) return false;
    }
    return true;
  }
}
export function filterPoints(points: readonly GpsPoint[], allowMock = false): GpsPoint[] {
  const f = new GpsFilter(allowMock);
  return points.filter((p) => f.check(p) === null);
}

/** Prędkość chwilowa: Doppler, a bez niego – przemieszczenie w oknie ~3 s. */
export function pointSpeeds(p: readonly GpsPoint[]): number[] {
  return p.map((q, i) => {
    if (q.spd != null && q.spd >= 0) return q.spd;
    let a = i, b = i;
    while (a > 0 && q.t - p[a].t < 2000 && q.t - p[a - 1].t < 10000) a--;
    while (b < p.length - 1 && p[b].t - q.t < 2000 && p[b + 1].t - q.t < 10000) b++;
    return a === b ? 0 : dist(p[a], p[b]) / ((p[b].t - p[a].t) / 1000);
  });
}

/**
 * Maksymalna WIARYGODNA prędkość: musi utrzymać się w 3 kolejnych odczytach (≥2 s, ≤8 s),
 * być potwierdzona przemieszczeniem pozycji i mieć dobrą dokładność. Pojedynczy skok nie przechodzi.
 * Lustrzana implementacja: verify_run() w migracji SQL.
 */
export function verifiedMaxSpeed(p: readonly GpsPoint[]): number {
  const s = pointSpeeds(p);
  let best = 0;
  for (let i = 2; i < p.length; i++) {
    const a = p[i - 2], b = p[i], dt = (b.t - a.t) / 1000;
    if (dt < 1.9 || dt > 8 || Math.max(a.acc, p[i - 1].acc, b.acc) > 20) continue;
    const sustained = Math.min(s[i - 2], s[i - 1], s[i]);
    const positional = (dist(a, b) + 0.5 * Math.min(a.acc + b.acc, 16)) / dt;
    const v = Math.min(sustained, positional * 1.15);
    if (v > best && v <= MAX_PLAUSIBLE) best = v;
  }
  return best;
}

/** Wygładzona wysokość: barometr (skalibrowany do GPS) lub mediana+średnia z GPS. */
export function smoothAltitude(p: readonly GpsPoint[], halfS = 6): (number | null)[] {
  const baro = p.filter((q) => q.baro != null && q.alt != null);
  const d = baro.map((q) => q.alt! - q.baro!).sort((a, b) => a - b), offset = d[d.length >> 1] ?? 0;
  // sprawny barometr idzie za GPS (różnica niemal stała, poza dryfem pogody); zacięty nie widzi zjazdów, więc go pomijamy
  const spread = (s: number[]) => s[Math.floor((s.length - 1) * 0.9)] - s[Math.floor((s.length - 1) * 0.1)];
  const useBaro = baro.length > p.length * 0.7 && spread(d) < Math.max(25, 0.5 * spread(baro.map((q) => q.alt!).sort((a, b) => a - b)));
  const raw = p.map((q) => (useBaro && q.baro != null ? q.baro + offset : q.alt));
  const half = (useBaro ? 2 : halfS) * 1000;
  let lo = 0, hi = 0;
  return p.map((q) => {
    while (q.t - p[lo].t > half) lo++;
    while (hi < p.length - 1 && p[hi + 1].t - q.t <= half) hi++;
    const w: number[] = [];
    for (let k = lo; k <= hi; k++) if (raw[k] != null) w.push(raw[k]!);
    if (!w.length) return null;
    w.sort((x, y) => x - y);
    const c = Math.floor(w.length / 4), mid = w.slice(c, w.length - c);
    return mid.reduce((x, y) => x + y, 0) / mid.length;
  });
}
