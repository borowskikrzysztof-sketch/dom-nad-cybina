import type { GpsPoint } from '../core/types';
/** GPS w przeglądarce. Strona działa tylko na wierzchu, dlatego prosimy system o niewygaszanie ekranu. */
export function watchWeb(on: (p: GpsPoint) => void) {
  let lock: { release(): Promise<void> } | null = null, live = true, last = 0;
  const wake = async () => { try { if (live && document.visibilityState === 'visible') lock = await (navigator as any).wakeLock?.request('screen'); if (!live) lock?.release(); } catch { lock = null; } };
  const watch = () => navigator.geolocation.watchPosition(({ coords: c, timestamp }) => {
    // Safari potrafi oddać tę samą próbkę dwa razy
    const t = Math.round(timestamp); if (!live || t <= last) return; last = t;
    on({ t, lat: c.latitude, lon: c.longitude, alt: c.altitude ?? null, acc: c.accuracy ?? 99, spd: c.speed != null && c.speed >= 0 ? c.speed : null, hdg: c.heading != null && c.heading >= 0 ? c.heading : null, baro: null });
  }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 });
  let id = watch(); wake();
  // po odblokowaniu telefonu Safari nie zawsze wznawia nasłuch
  const back = () => { if (document.visibilityState !== 'visible') return; navigator.geolocation.clearWatch(id); id = watch(); wake(); };
  document.addEventListener('visibilitychange', back);
  return { stop() { live = false; navigator.geolocation.clearWatch(id); document.removeEventListener('visibilitychange', back); lock?.release().catch(() => {}); lock = null; } };
}
