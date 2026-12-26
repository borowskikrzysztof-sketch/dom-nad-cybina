import type { GpsPoint } from './types';
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function toGpx(name: string, tracks: { name: string; points: readonly GpsPoint[] }[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="SkiSquad" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v2">\n<metadata><name>${esc(name)}</name></metadata>\n` +
    tracks.map((t) => `<trk><name>${esc(t.name)}</name><trkseg>\n${t.points.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${p.alt != null ? `<ele>${p.alt.toFixed(1)}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time>${p.spd != null ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:speed>${p.spd.toFixed(2)}</gpxtpx:speed></gpxtpx:TrackPointExtension></extensions>` : ''}</trkpt>`).join('\n')}\n</trkseg></trk>\n`).join('') + '</gpx>\n';
}
