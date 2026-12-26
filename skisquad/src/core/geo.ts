import type { GpsPoint, LonLatAlt } from './types';
export const EARTH_R = 6371008.8;
const rad = Math.PI / 180;

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}
export const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => haversine(a.lat, a.lon, b.lat, b.lon);

export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** Długość kroku kotwicy: poniżej tej odległości ruch jest nieodróżnialny od szumu GPS. */
export const ANCHOR_STEP = 8;
/** Najdłuższa przerwa w sygnale, przez którą nadal liczymy dystans po linii prostej. */
export const MAX_GAP_S = 60;
/** Bezwzględny limit wiarygodnej prędkości: 180 km/h. */
export const MAX_PLAUSIBLE = 50;

/**
 * Dystans po „kotwicach": odcinek doliczamy dopiero po oddaleniu się o ANCHOR_STEP od ostatniej kotwicy.
 * Dzięki temu drgania GPS na postoju nie nabijają metrów. Ten sam algorytm działa w SQL (verify_run).
 */
export function pathDistance(p: readonly GpsPoint[]): number {
  if (p.length < 2) return 0;
  let sum = 0, a = p[0], last = p[0];
  for (let i = 1; i < p.length; i++) {
    const q = p[i];
    const dt = (q.t - last.t) / 1000;
    if (dt > MAX_GAP_S) { a = q; last = q; continue; }
    const d = dist(a, q);
    if (d >= ANCHOR_STEP) {
      if (d / Math.max((q.t - a.t) / 1000, 0.5) <= MAX_PLAUSIBLE) sum += d;
      a = q;
    }
    last = q;
  }
  const tail = dist(a, last);
  return tail < ANCHOR_STEP && sum > 0 ? sum + tail : sum;
}

/** Odległość punktu od łamanej [m] w przybliżeniu płaskim (wystarczające < kilku km). */
export function distToLine(lat: number, lon: number, line: readonly LonLatAlt[] | readonly [number, number][]): number {
  const kx = EARTH_R * rad * Math.cos(lat * rad), ky = EARTH_R * rad;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][0] - lon) * kx, ay = (line[i - 1][1] - lat) * ky;
    const bx = (line[i][0] - lon) * kx, by = (line[i][1] - lat) * ky;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const u = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const d = Math.hypot(ax + u * dx, ay + u * dy);
    if (d < best) best = d;
  }
  return best;
}
export const lineLength = (c: readonly LonLatAlt[]) => c.reduce((s, p, i) => (i ? s + haversine(c[i - 1][1], c[i - 1][0], p[1], p[0]) : 0), 0);

export const median = (a: number[]): number => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const pressureToAltitude = (hPa: number) => 44330 * (1 - (hPa / 1013.25) ** (1 / 5.255));
