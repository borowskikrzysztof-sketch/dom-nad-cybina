import type { GpsPoint } from './types';
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function toGpx(name: string, tracks: { name: string; points: readonly GpsPoint[] }[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="SkiSquad" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v2">\n<metadata><name>${esc(name)}</name></metadata>\n` +
    tracks.map((t) => `<trk><name>${esc(t.name)}</name><trkseg>\n${t.points.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${p.alt != null ? `<ele>${p.alt.toFixed(1)}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time>${p.spd != null ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:speed>${p.spd.toFixed(2)}</gpxtpx:speed></gpxtpx:TrackPointExtension></extensions>` : ''}</trkpt>`).join('\n')}\n</trkseg></trk>\n`).join('') + '</gpx>\n';
}

/** Ślad z dowolnej aplikacji nagrywającej GPX (np. w tle na iPhonie). Punkty bez czasu są bezużyteczne i je pomijamy. */
export function fromGpx(xml: string): GpsPoint[] {
  const out = new Map<number, GpsPoint>(), num = (s: string | undefined) => { const n = Number(s); return s != null && s.trim() !== '' && Number.isFinite(n) ? n : null; };
  for (const m of xml.matchAll(/<(?:\w+:)?trkpt\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trkpt>/g)) {
    const at = (k: string) => num(new RegExp(`\\b${k}\\s*=\\s*["']([^"']+)["']`).exec(m[1])?.[1]), el = (k: string) => new RegExp(`<(?:\\w+:)?${k}>\\s*([^<]+?)\\s*</`, 'i').exec(m[2])?.[1];
    const lat = at('lat'), lon = at('lon'), t = Date.parse(el('time') ?? ''); if (lat == null || lon == null || !Number.isFinite(t) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const spd = num(el('speed')), hd = num(el('hdop')), acc = num(el('hacc')) ?? num(el('accuracy'));
    out.set(t, { t, lat, lon, alt: num(el('ele')), acc: acc ?? (hd != null ? Math.min(40, Math.max(3, hd * 4)) : 8), spd: spd != null && spd >= 0 ? spd : null, hdg: null, baro: null });
  }
  return [...out.values()].sort((a, b) => a.t - b.t);
}
