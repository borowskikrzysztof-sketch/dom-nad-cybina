import type { Meeting } from '../data/backend';
import type { Resort } from '../core/types';
export type MapPerson = { id: string; name: string; avatar: string | null; lat: number; lon: number; alt?: number | null; stale?: boolean; me?: boolean; label?: string };
export type TrackPoint = { lat: number; lon: number; alt: number | null; v: number };
export type MapProps = {
  resort: Resort; people?: MapPerson[]; me?: { lat: number; lon: number; alt?: number | null } | null; meetings?: Meeting[]; track?: TrackPoint[]; cursor?: TrackPoint | null;
  interactive?: boolean; onPerson?: (id: string) => void; onLongPress?: (lat: number, lon: number) => void; onPress?: () => void;
  /** margines zasłonięty przez panele [góra, dół] */
  inset?: [number, number]; compact?: boolean;
};
export type MapHandle = { focus: (lat: number, lon: number, alt?: number | null) => void; reset: () => void; zoom: (dir: 1 | -1) => void };
/** Kolor zależny od prędkości: chłodna skala bez czerwieni „rekordowej". */
export const speedColor = (kmh: number) => (kmh < 15 ? '#8FD3F4' : kmh < 30 ? '#30A9DF' : kmh < 45 ? '#0066FF' : kmh < 60 ? '#3D3BD6' : '#7A1FD1');
export const SPEED_SCALE = [[15, '#8FD3F4'], [30, '#30A9DF'], [45, '#0066FF'], [60, '#3D3BD6'], [999, '#7A1FD1']] as const;
export function speedRuns(tr: TrackPoint[], step = 1) { const out: { color: string; pts: TrackPoint[] }[] = []; for (let i = 0; i < tr.length; i += step) { const c = speedColor(tr[i].v * 3.6), l = out[out.length - 1]; if (l && l.color === c) l.pts.push(tr[i]); else { if (l) l.pts.push(tr[i]); out.push({ color: c, pts: [tr[i]] }); } } return out.filter((x) => x.pts.length > 1); }
