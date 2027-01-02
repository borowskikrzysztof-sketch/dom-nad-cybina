import type { LonLatAlt } from './types';
export type PanoramaCamera = { lat0: number; lon0: number; kx: number; ky: number; exaggeration: number; z0: number; camera: { pos: number[]; bearing: number; pitch: number; fov: number; cyf: number }; width: number; height: number; bbox: number[]; grid: number; elev: number[] };
export type XY = { x: number; y: number };
/** Rzutuje współrzędne geograficzne na wyrenderowaną panoramę 3D (ta sama kamera co tools/terrain/render.py). */
export function makeProjector(c: PanoramaCamera) {
  const r = Math.PI / 180, b = c.camera.bearing * r, p = c.camera.pitch * r, [px, py, pz] = c.camera.pos;
  const f = [Math.sin(b) * Math.cos(p), Math.cos(b) * Math.cos(p), Math.sin(p)], rt = [Math.cos(b), -Math.sin(b), 0];
  const up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]];
  const F = c.width / 2 / Math.tan((c.camera.fov * r) / 2);
  const elevation = (lat: number, lon: number) => {
    const G = c.grid, x = Math.max(0, Math.min(G - 1.001, ((lon - c.bbox[0]) / (c.bbox[2] - c.bbox[0])) * (G - 1))), y = Math.max(0, Math.min(G - 1.001, ((lat - c.bbox[1]) / (c.bbox[3] - c.bbox[1])) * (G - 1)));
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, e = c.elev;
    return (e[j * G + i] * (1 - u) + e[j * G + i + 1] * u) * (1 - v) + (e[(j + 1) * G + i] * (1 - u) + e[(j + 1) * G + i + 1] * u) * v;
  };
  const project = (lat: number, lon: number, alt?: number): (XY & { depth: number }) | null => {
    const h = alt ?? elevation(lat, lon), d = [(lon - c.lon0) * c.kx - px, (lat - c.lat0) * c.ky - py, (h - c.z0) * c.exaggeration + c.z0 + 3 - pz];
    const w = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (w < 50) return null;
    return { x: c.width / 2 + (F * (d[0] * rt[0] + d[1] * rt[1] + d[2] * rt[2])) / w, y: c.height * c.camera.cyf - (F * (d[0] * up[0] + d[1] * up[1] + d[2] * up[2])) / w, depth: w };
  };
  const contains = (lat: number, lon: number) => lon >= c.bbox[0] && lon <= c.bbox[2] && lat >= c.bbox[1] && lat <= c.bbox[3];
  return { project, elevation, contains, width: c.width, height: c.height };
}
/** Prosta mapa 2D (Merkator lokalny) dopasowana do ramki. */
export function makeFlatProjector(bbox: [number, number, number, number], width: number, height: number, pad = 16) {
  const k = Math.cos(((bbox[1] + bbox[3]) / 2) * (Math.PI / 180)), w = Math.max((bbox[2] - bbox[0]) * k, 1e-5), h = Math.max(bbox[3] - bbox[1], 1e-5);
  const s = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h), ox = (width - w * s) / 2, oy = (height - h * s) / 2;
  return { project: (lat: number, lon: number): XY => ({ x: ox + (lon - bbox[0]) * k * s, y: oy + (bbox[3] - lat) * s }), scale: s };
}
export const bboxOf = (p: readonly { lat: number; lon: number }[]): [number, number, number, number] => p.reduce<[number, number, number, number]>((b, q) => [Math.min(b[0], q.lon), Math.min(b[1], q.lat), Math.max(b[2], q.lon), Math.max(b[3], q.lat)], [180, 90, -180, -90]);
export const linePath = (pts: (XY | null)[]) => { let d = '', pen = false; for (const p of pts) { if (!p) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`; pen = true; } return d; };
export const toLatLon = (c: LonLatAlt) => ({ lon: c[0], lat: c[1] });
