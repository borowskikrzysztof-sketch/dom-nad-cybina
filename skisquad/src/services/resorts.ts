import data from '../../assets/data/resorts.json';
import { haversine } from '../core/geo';
import type { Difficulty, Resort } from '../core/types';
/** Trasy i wyciągi: © OpenStreetMap contributors (ODbL), przez Overture Maps. Wbudowane – działają bez internetu. */
export const RESORTS = data as unknown as Resort[];
const by = new Map(RESORTS.map((r) => [r.id, r]));
export const resortById = (id?: string | null): Resort | null => (id ? by.get(id) ?? null : null);
export const resortName = (id?: string | null) => resortById(id)?.name ?? 'Inny ośrodek';
export function nearestResort(lat: number, lon: number, maxKm = 8, among: readonly Resort[] = RESORTS): Resort | null {
  let best: Resort | null = null, d = maxKm * 1000;
  for (const r of among) { const x = haversine(lat, lon, Math.max(r.bbox[1], Math.min(r.bbox[3], lat)), Math.max(r.bbox[0], Math.min(r.bbox[2], lon))); if (x < d) { d = x; best = r; } }
  return best;
}
/** Ośrodek przy tym miejscu. Dopóki bieżący jest blisko, zostaje, choćby sąsiedni był bliżej. */
export function resortAt(q: { lat: number; lon: number }, cur: string | null = null): string | null {
  const c = resortById(cur); return c && nearestResort(q.lat, q.lon, 8, [c]) ? c.id : nearestResort(q.lat, q.lon)?.id ?? null;
}
export const DIFF: Record<Difficulty, { label: string; color: string }> = {
  novice: { label: 'Bardzo łatwa', color: '#12A150' }, easy: { label: 'Łatwa', color: '#1668F5' }, intermediate: { label: 'Średnia', color: '#E5322D' },
  advanced: { label: 'Trudna', color: '#14181F' }, freeride: { label: 'Freeride', color: '#F59E0B' }, unknown: { label: 'Nieoznaczona', color: '#5C7C94' },
};
