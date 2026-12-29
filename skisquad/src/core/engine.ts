import { applyOverrides, classify, type MapContext } from './classify';
import { coarseHours, coarseStats, finePoints, mergeCoarse } from './coarse';
import { GpsFilter, repairAltitude } from './filter';
import { runStats, sessionTotals, slice } from './stats';
import type { Activity, GpsPoint, Override, RunStats, Segment, SessionTotals } from './types';

export type LiveState = {
  activity: Activity;
  speed: number;
  altitude: number | null;
  accuracy: number | null;
  lastFix: number | null;
  totals: SessionTotals;
  segments: Segment[];
  runs: RunStats[];
  /** próbki prędkości do wykresu na żywo [t, m/s] */
  speedTrace: [number, number][];
  rejected: number;
};
const TRACE_MS = 15 * 60_000;

/**
 * Silnik sesji: przyjmuje punkty strumieniowo, utrzymuje zamknięte odcinki i przelicza tylko „ogon".
 * Wynik końcowy (finish) liczony jest raz jeszcze na całości, więc nie zależy od rytmu dostarczania punktów.
 */
export class TrackEngine {
  private filter: GpsFilter;
  points: GpsPoint[] = [];
  private committed: Segment[] = [];
  private committedRuns: RunStats[] = [];
  private tailFrom = 0;
  private lastCompute = 0;
  private tail: Segment[] = [];
  private tailRuns: RunStats[] = [];
  overrides: Override[] = [];
  pausedMs = 0;

  constructor(private ctx: MapContext = null, allowMock = false) { this.filter = new GpsFilter(allowMock); }

  /** Zwraca punkty, które przeszły filtr. */
  add(batch: readonly GpsPoint[]): GpsPoint[] {
    const ok = [...batch].sort((a, b) => a.t - b.t).filter((q) => this.filter.check(q) === null);
    this.points.push(...ok);
    const now = this.points[this.points.length - 1]?.t ?? 0;
    if (now - this.lastCompute >= 4000 || batch.length > 20) this.compute();
    return ok;
  }
  private compute() {
    if (!this.points.length) return;
    this.lastCompute = this.points[this.points.length - 1].t;
    const p = repairAltitude(this.points.slice(this.tailFrom), this.ctx);
    this.tail = classify(p, this.ctx);
    // odcinek jest „zamknięty", gdy po nim trwa już inny, dostatecznie długi (zjazd: dłużej niż okno scalania)
    const now = this.lastCompute;
    let k = 0;
    while (k < this.tail.length - 2 && now - this.tail[k].end > 420_000) k++;
    if (k > 0) {
      const done = this.tail.slice(0, k);
      this.committed.push(...done);
      this.committedRuns.push(...done.filter((s) => s.type === 'run').map((s) => runStats(p, s.start, s.end)));
      const cut = done[done.length - 1].end;
      let i = this.tailFrom; while (i < this.points.length && this.points[i].t < cut) i++;
      this.tailFrom = i; this.tail = this.tail.slice(k);
    }
    this.tailRuns = this.tail.filter((s) => s.type === 'run').map((s) => runStats(p, s.start, s.end));
  }
  live(): LiveState {
    const segs = [...this.committed, ...this.tail], runs = [...this.committedRuns, ...this.tailRuns];
    const l = this.points[this.points.length - 1], from = (l?.t ?? 0) - TRACE_MS, tr: [number, number][] = [];
    for (let i = this.points.length - 1, last = Infinity; i >= 0 && this.points[i].t >= from; i--) if (last - this.points[i].t >= 5000) { tr.push([this.points[i].t, this.points[i].spd ?? 0]); last = this.points[i].t; }
    const recent = this.points.slice(-3).map((q) => q.spd ?? 0).sort((a, b) => a - b);
    return {
      activity: this.tail[this.tail.length - 1]?.type ?? 'unknown', speed: recent.length ? recent[recent.length >> 1] : 0,
      altitude: l?.alt ?? null, accuracy: l?.acc ?? null, lastFix: l?.t ?? null,
      totals: sessionTotals(segs, runs, this.pausedMs), segments: segs, runs, speedTrace: tr.reverse(),
      rejected: Object.values(this.filter.rejected).reduce((a, b) => a + b, 0),
    };
  }
  finish() { return analyze(this.points, this.ctx, this.overrides, this.pausedMs); }
}

export function analyze(raw: readonly GpsPoint[], ctx: MapContext, overrides: readonly Override[] = [], pausedMs = 0) {
  const points = repairAltitude(raw, ctx);
  // ślad z zewnątrz (Overland, GPX) nie przeszedł przez filtr na żywo: pozycje z Wi-Fi i nadajników udawałyby ruch
  const hours = coarseHours(points), coarse = hours.size > 0, good = coarse ? finePoints(points, hours) : points, fine = classify(good, ctx);
  const segments = applyOverrides(coarse ? mergeCoarse(fine, points, hours) : fine, overrides);
  const runs = segments.filter((s) => s.type === 'run').map((s) => {
    const r = runStats(good, s.start, s.end), all = coarse ? slice(points, s.start, s.end) : [];
    if (!all.length) return { ...r, manual: !!s.manual };
    const h = runStats(all.map((q) => (q.alt ? q : { ...q, alt: null })), s.start, s.end);
    return { ...coarseStats(all, r), altStart: r.altStart ?? h.altStart, altEnd: r.altEnd ?? h.altEnd, manual: !!s.manual };
  });
  return { segments, runs, totals: sessionTotals(segments, runs, pausedMs) };
}
