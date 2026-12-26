import type { LocalStore } from '../data/store';
import type { Resort } from '../core/types';
/** Open-Meteo: bez klucza, darmowe do użytku niekomercyjnego. Dane CC BY 4.0. */
export type Weather = { at: number; elevation: number; now: { temp: number; feels: number; wind: number; gust: number; code: number; snowfall: number }; snowDepth: number | null; hours: { t: number; temp: number; wind: number; snow: number; code: number }[]; days: { day: string; min: number; max: number; snow: number; wind: number; code: number }[] };
export const WMO = (c: number): { label: string; icon: 'sun' | 'cloud-sun' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm' } =>
  c === 0 ? { label: 'Bezchmurnie', icon: 'sun' } : c <= 2 ? { label: 'Częściowe zachmurzenie', icon: 'cloud-sun' } : c === 3 ? { label: 'Pochmurno', icon: 'cloud' } : c <= 48 ? { label: 'Mgła', icon: 'fog' } : c <= 67 ? { label: c >= 56 && c <= 57 || c >= 66 ? 'Marznący deszcz' : 'Deszcz', icon: 'rain' } : c <= 77 ? { label: 'Śnieg', icon: 'snow' } : c <= 82 ? { label: 'Przelotny deszcz', icon: 'rain' } : c <= 86 ? { label: 'Przelotny śnieg', icon: 'snow' } : { label: 'Burza', icon: 'storm' };
export async function getWeather(r: Resort, store: LocalStore | null, demo: boolean): Promise<Weather & { stale?: boolean }> {
  if (demo) return demoWeather(r);
  const key = `weather:${r.id}`, c = await store?.get<Weather>(key); if (c && Date.now() - c.at < 20 * 60_000) return c;
  try {
    const el = Math.round((r.top + r.bottom) / 2), u = `https://api.open-meteo.com/v1/forecast?latitude=${r.lat.toFixed(3)}&longitude=${r.lon.toFixed(3)}&elevation=${el}&timezone=auto&timeformat=unixtime&forecast_days=5&wind_speed_unit=kmh&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,weather_code,snowfall&hourly=temperature_2m,wind_speed_10m,snowfall,weather_code,snow_depth&daily=temperature_2m_min,temperature_2m_max,snowfall_sum,wind_speed_10m_max,weather_code`;
    const res = await fetch(u); if (!res.ok) throw new Error(`Pogoda: ${res.status}`); const j = await res.json(), h = j.hourly, i0 = Math.max(0, h.time.findIndex((t: number) => t * 1000 > Date.now() - 3600_000));
    const w: Weather = { at: Date.now(), elevation: el, now: { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, wind: j.current.wind_speed_10m, gust: j.current.wind_gusts_10m, code: j.current.weather_code, snowfall: j.current.snowfall }, snowDepth: h.snow_depth?.[i0] ?? null,
      hours: h.time.slice(i0, i0 + 12).map((t: number, k: number) => ({ t: t * 1000, temp: h.temperature_2m[i0 + k], wind: h.wind_speed_10m[i0 + k], snow: h.snowfall[i0 + k], code: h.weather_code[i0 + k] })),
      days: j.daily.time.map((t: number, k: number) => ({ day: new Date((t + 43200) * 1000).toISOString().slice(0, 10), min: j.daily.temperature_2m_min[k], max: j.daily.temperature_2m_max[k], snow: j.daily.snowfall_sum[k], wind: j.daily.wind_speed_10m_max[k], code: j.daily.weather_code[k] })) };
    await store?.set(key, w); return w;
  } catch (e) { if (c) return { ...c, stale: true }; throw e; }
}
function demoWeather(r: Resort): Weather {
  const n = Date.now(), b = -4 - (r.top - 900) / 200;
  return { at: n, elevation: Math.round((r.top + r.bottom) / 2), now: { temp: b, feels: b - 4, wind: 12, gust: 24, code: 2, snowfall: 0 }, snowDepth: 0.62,
    hours: Array.from({ length: 12 }, (_, i) => ({ t: n + i * 3600_000, temp: b + Math.sin(i / 3) * 2, wind: 10 + i, snow: i > 6 ? 0.4 : 0, code: i > 6 ? 73 : i > 3 ? 3 : 2 })),
    days: Array.from({ length: 5 }, (_, i) => ({ day: new Date(n + i * 86400_000).toISOString().slice(0, 10), min: b - 4 - i, max: b + 1 - i * 0.5, snow: [0, 6, 14, 3, 0][i], wind: 14 + i * 4, code: [2, 73, 75, 71, 0][i] })) };
}
