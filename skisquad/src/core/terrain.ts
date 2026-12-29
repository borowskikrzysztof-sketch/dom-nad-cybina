import { EARTH_R } from './geo';
import type { GpsPoint, LonLatAlt, Resort } from './types';

type Ctx = Pick<Resort, 'pistes' | 'lifts' | 'bbox'>;
const rad = Math.PI / 180, DX = 0.0015, DY = 0.001, MAX_M = 60;
type Seg = readonly [LonLatAlt, LonLatAlt];

/** Wysokość terenu z wbudowanej mapy tras i wyciągów (działa offline). Poza nimi nieznana. */
class Terrain {
  private cells = new Map<string, Seg[]>();
  private memo = new WeakMap<GpsPoint, number>();
  constructor(ctx: Ctx) {
    for (const { c } of [...ctx.pistes, ...ctx.lifts]) for (let i = 1; i < c.length; i++) {
      const s: Seg = [c[i - 1], c[i]], [a, b] = s, seen = new Set<string>(), n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) / DX, (b[1] - a[1]) / DY) * 2));
      for (let k = 0; k <= n; k++) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const key = `${Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / DX) + dx},${Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / DY) + dy}`;
        if (seen.has(key)) continue; seen.add(key); const l = this.cells.get(key); if (l) l.push(s); else this.cells.set(key, [s]);
      }
    }
  }
  at(q: GpsPoint): number | null {
    let h = this.memo.get(q); if (h === undefined) { h = this.find(q.lat, q.lon); this.memo.set(q, h); } return Number.isNaN(h) ? null : h;
  }
  private find(lat: number, lon: number): number {
    const kx = EARTH_R * rad * Math.cos(lat * rad), ky = EARTH_R * rad; let best = MAX_M, h = NaN;
    for (const [a, b] of this.cells.get(`${Math.floor(lon / DX)},${Math.floor(lat / DY)}`) ?? []) {
      const ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky, l2 = dx * dx + dy * dy;
      const u = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + u * dx, ay + u * dy);
      if (d < best) { best = d; h = a[2] + u * (b[2] - a[2]); }
    }
    return h;
  }
}
const cache = new WeakMap<object, Terrain>();
export function terrain(ctx: Ctx): Terrain { let t = cache.get(ctx); if (!t) { t = new Terrain(ctx); cache.set(ctx, t); } return t; }
