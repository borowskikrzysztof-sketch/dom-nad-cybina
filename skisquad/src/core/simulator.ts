import { haversine, lineLength } from './geo';
import type { Activity, GpsPoint, LonLatAlt, Resort } from './types';

/** Deterministyczny generator (mulberry32) – te same dane demo na każdym telefonie. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export type SimOptions = {
  seed?: number;
  /** 0..1 – styl jazdy, wpływa na prędkość */
  skill?: number;
  /** szum poziomy [m] */
  noise?: number;
  spikes?: boolean;
  dropouts?: boolean;
  doppler?: boolean;
  baro?: boolean;
  interval?: number;
  /** dzień zaczyna się dojazdem samochodem na parking */
  car?: boolean;
  /** ogranicza pętle do fragmentu ośrodka [zach., płd., wsch., płn.] */
  area?: [number, number, number, number];
};
export type SimResult = { points: GpsPoint[]; truth: { type: Activity; start: number; end: number; distance: number }[] };

export class GpsSimulator {
  points: GpsPoint[] = [];
  truth: SimResult['truth'] = [];
  private r: () => number;
  private ex = 0; private ey = 0; private ez = 0;
  t: number; private pos: LonLatAlt;
  constructor(start: number, pos: LonLatAlt, private o: SimOptions = {}) { this.t = start; this.pos = pos; this.r = rng(o.seed ?? 1); }
  private g() { return Math.sqrt(-2 * Math.log(1 - this.r())) * Math.cos(6.28318 * this.r()); }
  private emit(speed: number, hdg: number) {
    const n = this.o.noise ?? 3.2;
    // błąd GPS jest skorelowany w czasie (powolny dryf), a nie biały
    this.ex = this.ex * 0.96 + this.g() * n * 0.28; this.ey = this.ey * 0.96 + this.g() * n * 0.28; this.ez = this.ez * 0.97 + this.g() * n * 0.36;
    const [lon, lat, alt] = this.pos, ky = 111195, kx = ky * Math.cos((lat * Math.PI) / 180);
    if (this.o.dropouts && this.r() < 0.004) { this.t += 15000 + this.r() * 40000; return; }
    let sx = 0, sy = 0, sv = 0;
    if (this.o.spikes && this.r() < 0.004) { sx = this.g() * 400; sy = this.g() * 400; sv = this.r() * 60; }
    this.points.push({
      t: Math.round(this.t), lat: lat + (this.ey + sy) / ky, lon: lon + (this.ex + sx) / kx, alt: alt + this.ez,
      acc: Math.max(3, 4 + Math.abs(this.g()) * 2), spd: this.o.doppler === false ? null : Math.max(0, speed + this.g() * 0.25 + sv),
      hdg, baro: this.o.baro ? alt - 37 + this.g() * 0.25 : null,
    });
  }
  private along(type: Activity, line: LonLatAlt[], speedAt: (grade: number, s: number, L: number) => number, wiggle = 0) {
    const L = lineLength(line), start = this.t, dt = (this.o.interval ?? 1000) / 1000, cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversine(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]));
    let s = 0, v = 1, i = 1, phase = this.r() * 6, travelled = 0;
    while (s < L) {
      while (i < line.length - 1 && cum[i] < s) i++;
      const a = line[i - 1], b = line[i], seg = Math.max(cum[i] - cum[i - 1], 0.01), u = Math.min(1, (s - cum[i - 1]) / seg);
      const target = speedAt((a[2] - b[2]) / seg, s, L);
      v += Math.max(-2.5, Math.min(1.6, target - v)) * dt;
      v = Math.max(0.6, v);
      // skręty: droga narty jest dłuższa niż oś trasy
      const amp = wiggle * Math.min(1, s / 40, (L - s) / 40), w = (2 * Math.PI) / 55, lat0 = Math.sin(s * w + phase) * amp, slope = Math.cos(s * w + phase) * amp * w;
      const ky = 111195, kx = ky * Math.cos((a[1] * Math.PI) / 180), dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, m = Math.hypot(dx, dy) || 1;
      this.pos = [a[0] + (b[0] - a[0]) * u - ((dy / m) * lat0) / kx, a[1] + (b[1] - a[1]) * u + ((dx / m) * lat0) / ky, a[2] + (b[2] - a[2]) * u];
      this.emit(v, ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360);
      travelled += v * dt; s += (v * dt) / Math.sqrt(1 + slope * slope); this.t += dt * 1000;
    }
    this.pos = line[line.length - 1];
    this.truth.push({ type, start, end: this.t, distance: travelled });
  }
  lift(line: LonLatAlt[], speed = 4.5) { this.along('lift', line, () => speed); return this; }
  run(line: LonLatAlt[]) {
    const k = 0.45 + (this.o.skill ?? 0.6) * 0.75;
    let mood = 1;
    this.along('run', line, (g, s, L) => { mood += (0.8 + this.r() * 0.5 - mood) * 0.08; return Math.min(26, Math.max(3, (4 + Math.max(0, g) * 62) * k * mood)) * (L - s < 40 ? Math.max(0.2, (L - s) / 40) : 1); }, 9);
    return this;
  }
  rest(seconds: number, type: Activity = 'rest') {
    const start = this.t, e = start + seconds * 1000;
    while (this.t < e) { this.emit(Math.max(0, this.g() * 0.12), 0); this.t += this.o.interval ?? 1000; }
    this.truth.push({ type, start, end: this.t, distance: 0 });
    return this;
  }
  walk(line: LonLatAlt[]) { this.along('walk', line, () => 1.2 + this.g() * 0.15); return this; }
  car(line: LonLatAlt[], speed = 15) { let m = 1; this.along('car', line, () => { m += (0.6 + this.r() * 0.8 - m) * 0.03; return speed * m; }); return this; }
  goto(p: LonLatAlt) { this.pos = p; return this; }
  result(): SimResult { return { points: this.points, truth: this.truth }; }
}

/** Łączy trasę z wyciągiem: zwraca zjazdy zaczynające się blisko górnej i kończące w pobliżu dolnej stacji. */
export function loops(resort: Resort) {
  const out: { lift: LonLatAlt[]; run: LonLatAlt[]; name: string }[] = [];
  for (const l of resort.lifts) {
    const L = lineLength(l.c); if (L < 350) continue;
    const top = l.c[l.c.length - 1], bot = l.c[0];
    for (const p of resort.pistes) {
      if (lineLength(p.c) < 350 || p.c[0][2] - p.c[p.c.length - 1][2] < 40) continue;
      const a = haversine(top[1], top[0], p.c[0][1], p.c[0][0]), b = haversine(bot[1], bot[0], p.c[p.c.length - 1][1], p.c[p.c.length - 1][0]);
      if (a < 160 && b < 260) out.push({ lift: l.c, run: [top, ...p.c, bot], name: p.n });
    }
  }
  return out;
}

export function simulateDay(resort: Resort, start: number, runs: number, o: SimOptions = {}): SimResult {
  const all = loops(resort), a = o.area, inside = a ? all.filter((l) => [...l.run, ...l.lift].every((p) => p[0] > a[0] && p[1] > a[1] && p[0] < a[2] && p[1] < a[3])) : all, L = inside.length ? inside : all, r = rng((o.seed ?? 1) * 7919);
  if (!L.length) throw new Error(`Brak pętli wyciąg–trasa dla ${resort.name}`);
  const s = new GpsSimulator(start, L[0].lift[0], o);
  if (o.car) {
    const [x, y, z] = L[0].lift[0]; // kręta droga dolinna ok. 6 km ze zmiennym spadkiem
    s.car(Array.from({ length: 61 }, (_, i): LonLatAlt => { const k = 60 - i; return [x + k * 0.0011, y + 0.004 + k * 0.0006 + Math.sin(k / 4) * 0.0012, z + Math.sin(k / 7) * 22 + k * 0.6]; }), 15).rest(240);
  }
  let at: LonLatAlt | null = null;
  for (let i = 0; i < runs; i++) {
    const from: LonLatAlt | null = at, d = (x: LonLatAlt): number => (from ? haversine(from[1], from[0], x[1], x[0]) : 0);
    // kolejna pętla musi zaczynać się w zasięgu spaceru – bez „teleportacji" między wyciągami
    const near: typeof L = L.filter((x) => d(x.lift[0]) < 180), pool = near.length ? near : L;
    const l: (typeof L)[number] = pool[Math.floor(r() * pool.length)];
    if (from && d(l.lift[0]) > 12) s.walk([from, l.lift[0]]);
    s.goto(l.lift[0]).rest(45 + r() * 120).lift(l.lift, 4 + r() * 1.5).rest(20 + r() * 40).run(l.run);
    at = l.run[l.run.length - 1];
    if (i === Math.floor(runs / 2)) s.rest(900 + r() * 900);
  }
  return s.result();
}
