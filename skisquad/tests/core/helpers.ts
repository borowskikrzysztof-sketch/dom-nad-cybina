import { readFileSync } from 'node:fs';
import type { GpsPoint, LonLatAlt, Resort } from '../../src/core/types';
export const resorts: Resort[] = JSON.parse(readFileSync(new URL('../../assets/data/resorts.json', import.meta.url), 'utf8'));
export const bialka = resorts[0];
export const T0 = Date.UTC(2026, 0, 17, 8, 0, 0);
/** droga: długa łamana o łagodnych, naprzemiennych nachyleniach */
export function road(from: LonLatAlt, km: number, grade = 0.03, bend = 0.5): LonLatAlt[] {
  const c: LonLatAlt[] = [from]; let h = 0.4;
  for (let i = 0; i < km * 10; i++) { h += Math.sin(i * bend) * 0.35; const p = c[c.length - 1]; c.push([p[0] + (Math.sin(h) * 100) / 72000, p[1] + (Math.cos(h) * 100) / 111195, p[2] + Math.sin(i / 6) * grade * 100]); }
  return c;
}
/** iPhone bez GPS: co ~7 s pozycja z Wi-Fi (błąd 100–300 m, bez prędkości), wysokość z mapy terenu; GPS tylko co kilka minut przez 15 s. */
export function degrade(p: readonly GpsPoint[], seed = 1): GpsPoint[] {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, out: GpsPoint[] = [];
  for (const q of p) {
    const sec = Math.round((q.t - p[0].t) / 1000); if (sec % 210 < 15) { out.push({ ...q, baro: null }); continue; }
    if (sec % 7) continue; const acc = 100 + rnd() * 200;
    out.push({ ...q, baro: null, spd: null, hdg: null, acc, lat: q.lat + ((rnd() - 0.5) * acc) / 111195, lon: q.lon + ((rnd() - 0.5) * acc) / 72000, alt: q.alt == null ? null : q.alt + (rnd() - 0.5) * 24 });
  }
  return out;
}
/** Redmi: co kilka minut przez 40 s zamiast wysokości wraca jedna i ta sama stara wartość. */
export const stuckAltitude = (p: readonly GpsPoint[], h = 640.4): GpsPoint[] => p.map((q) => ((q.t - p[0].t) / 1000 % 190 < 40 ? { ...q, alt: h } : q));
/** Android: wysokość stoi w miejscu przez cały zjazd i część wjazdu, a zmienia się tylko skokiem co kilka minut. */
export const frozenAltitude = (p: readonly GpsPoint[], everyS = 420): GpsPoint[] => { let h = p[0].alt, k = -1; return p.map((q) => { const n = Math.floor((q.t - p[0].t) / 1000 / everyS); if (n !== k) { k = n; h = q.alt; } return { ...q, alt: h, baro: null }; }); };
