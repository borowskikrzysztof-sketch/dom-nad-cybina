import { dist, MAX_PLAUSIBLE } from './geo';
import { terrain } from './terrain';
import type { GpsPoint, Resort } from './types';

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
 * Przy rzadkim zapisie (Overland co 5 s) wystarczą dwa kolejne odczyty z prędkością z GPS, bo same obejmują kilka sekund.
 * Lustrzana implementacja: verify_run() w migracji SQL.
 */
export function verifiedMaxSpeed(p: readonly GpsPoint[]): number {
  const s = pointSpeeds(p);
  let best = 0, at = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], dt = (b.t - a.t) / 1000;
    if (dt < 3 || dt > 8 || Math.max(a.acc, b.acc) > 20 || a.spd == null || b.spd == null || a.spd < 0 || b.spd < 0) continue;
    const v = Math.min(a.spd, b.spd, ((dist(a, b) + 0.5 * Math.min(a.acc + b.acc, 16)) / dt) * 1.15);
    if (v > best && v <= MAX_PLAUSIBLE) { best = v; at = b.t; }
  }
  for (let i = 2; i < p.length; i++) {
    const a = p[i - 2], b = p[i], dt = (b.t - a.t) / 1000;
    if (dt < 1.9 || dt > 8 || Math.max(a.acc, p[i - 1].acc, b.acc) > 20) continue;
    const sustained = Math.min(s[i - 2], s[i - 1], s[i]);
    const positional = (dist(a, b) + 0.5 * Math.min(a.acc + b.acc, 16)) / dt;
    const v = Math.min(sustained, positional * 1.15);
    if (v > best && v <= MAX_PLAUSIBLE) { best = v; at = p[i - 1].t; }
  }
  return best ? Math.min(MAX_PLAUSIBLE, Math.hypot(best, Math.min(sinkRate(p, at), best / 2))) : 0;
}
/** Tempo zjeżdżania w dół (m/s) wokół chwili `t`. Pozycja mówi tylko, ile przejechano „po mapie”; prędkość wzdłuż stoku jest większa. */
function sinkRate(p: readonly GpsPoint[], t: number): number {
  const q = p.filter((x) => Math.abs(x.t - t) <= 6000 && x.acc >= 0 && x.acc <= 20 && !!x.alt); if (q.length < 3 || q[q.length - 1].t - q[0].t < 6000) return 0;
  const mt = q.reduce((a, x) => a + (x.t - t) / 1000, 0) / q.length, mh = q.reduce((a, x) => a + x.alt!, 0) / q.length; let n = 0, d = 0;
  for (const x of q) { const k = (x.t - t) / 1000 - mt; n += k * (x.alt! - mh); d += k * k; }
  return Math.max(0, -n / d);
}

/** Wygładzona wysokość: barometr (skalibrowany do GPS) lub mediana+średnia z GPS. */
export function smoothAltitude(p: readonly GpsPoint[], halfS = 6): (number | null)[] {
  const baro = p.filter((q) => q.baro != null && q.alt != null);
  const d = baro.map((q) => q.alt! - q.baro!).sort((a, b) => a - b), offset = d[d.length >> 1] ?? 0;
  // sprawny barometr idzie za GPS (różnica niemal stała, poza dryfem pogody); zacięty nie widzi zjazdów, więc go pomijamy
  const spread = (s: number[]) => s[Math.floor((s.length - 1) * 0.9)] - s[Math.floor((s.length - 1) * 0.1)];
  const useBaro = baro.length > p.length * 0.7 && spread(d) < Math.max(25, 0.5 * spread(baro.map((q) => q.alt!).sort((a, b) => a - b)));
  const raw = p.map((q) => (useBaro && q.baro != null ? q.baro + offset : q.alt || null)); // dokładne zero to brak odczytu, nie poziom morza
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

/** Wartości „zawieszone”: dokładnie ta sama wysokość wraca wiele razy, a wejście lub wyjście z niej to niemożliwy skok w pionie. */
function stuckValues(p: readonly GpsPoint[]): Set<number> {
  // przy pozycjach z Wi-Fi powtarzająca się wysokość to mapa terenu, a nie zawieszony czujnik
  if (p.filter((q) => q.acc > MAX_ACC).length > p.length * 0.05) return new Set();
  const n = new Map<number, number>(), jump = new Set<number>(); let l: GpsPoint | null = null;
  for (const q of p) {
    if (q.alt == null) continue; n.set(q.alt, (n.get(q.alt) ?? 0) + 1);
    if (l && Math.abs(q.alt - l.alt!) >= 25 && Math.abs(q.alt - l.alt!) / Math.max((q.t - l.t) / 1000, 0.5) > 12) { jump.add(q.alt); jump.add(l.alt!); } l = q;
  }
  return new Set([...jump].filter((h) => n.get(h)! >= 4));
}
type Ctx = Pick<Resort, 'pistes' | 'lifts' | 'bbox'> | null;
/** Teren, na którym telefon musiałby zmienić wysokość co najmniej o tyle, a podaje wciąż tę samą. */
const FROZEN_M = 20;
/** Android potrafi drgać o centymetry wokół zamrożonej wartości, więc „ta sama” znaczy: w granicach 1,5 m. */
const SAME_M = 1.5;
/**
 * Wysokość zamrożona albo zerowa: telefon jedzie (GPS i prędkość są dobre), a wysokość stoi w miejscu, choć mapa tras mówi o wyraźnym spadku lub wjeździe.
 * Takiej nie da się odgadnąć z sąsiednich pomiarów, bo potrafi trwać cały zjazd.
 */
function frozen(p: readonly GpsPoint[], ctx: Ctx): boolean {
  if (!ctx) return false; const g = terrain(ctx); let v: number | null = null, lo = 0, hi = 0, n = 0, zlo = 0, zhi = 0, z = 0;
  for (const q of p) {
    if (q.alt == null || q.acc > MAX_ACC) continue; const h = g.at(q); if (h == null) continue;
    // zero to brak odczytu: pojedyncze pomijamy, a cała jazda na zerach to zepsuta wysokość
    if (q.alt === 0 && h > 100) { zlo = z ? Math.min(zlo, h) : h; zhi = z ? Math.max(zhi, h) : h; if (++z >= 5 && zhi - zlo >= FROZEN_M) return true; continue; } z = 0;
    if (v == null || Math.abs(q.alt - v) > SAME_M) { v = q.alt; lo = hi = h; n = 1; continue; }
    lo = Math.min(lo, h); hi = Math.max(hi, h); if (++n >= 5 && hi - lo >= FROZEN_M) return true;
  }
  return false;
}
export const hasStuckAltitude = (p: readonly GpsPoint[], ctx: Ctx = null) => stuckValues(p).size > 0 || frozen(p, ctx);
/** Cały ślad na wysokościach z mapy: mieszanie ich z odczytami telefonu dawałoby sztuczne uskoki. Poza trasami prosta między znanymi punktami. */
function fromTerrain(p: readonly GpsPoint[], ctx: NonNullable<Ctx>): GpsPoint[] {
  const g = terrain(ctx), out = p.map((q) => ({ ...q, alt: q.acc <= MAX_ACC ? g.at(q) : null, baro: null })); let a = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i].alt == null) continue;
    if (a >= 0 && out[i].t - out[a].t <= 600_000) for (let k = a + 1; k < i; k++) out[k].alt = out[a].alt! + ((out[i].alt! - out[a].alt!) * (p[k].t - p[a].t)) / (p[i].t - p[a].t);
    a = i;
  }
  for (const q of out) if (q.alt != null) q.alt = Math.round(q.alt * 10) / 10;
  return out;
}
/** Część telefonów z Androidem (np. Redmi) wplata między dobre odczyty starą wysokość. Zastępujemy ją prostą między dobrymi pomiarami. */
export function repairAltitude(p: readonly GpsPoint[], ctx: Ctx = null): readonly GpsPoint[] {
  if (frozen(p, ctx)) return fromTerrain(p, ctx!);
  const bad = stuckValues(p); if (!bad.size) return p;
  const out = p.map((q) => (q.alt != null && bad.has(q.alt) ? { ...q, alt: null as number | null } : q)); let a = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i].alt == null) continue;
    if (a >= 0 && out[i].t - out[a].t <= 600_000) for (let k = a + 1; k < i; k++) if (p[k].alt != null) out[k] = { ...out[k], alt: Math.round((out[a].alt! + ((out[i].alt! - out[a].alt!) * (p[k].t - p[a].t)) / (p[i].t - p[a].t)) * 10) / 10 };
    a = i;
  }
  return out;
}
