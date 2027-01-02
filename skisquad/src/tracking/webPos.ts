import { create } from 'zustand';
type Fix = { coords: { latitude: number; longitude: number; altitude: number | null; accuracy: number | null } };
/**
 * Położenie w przeglądarce od otwarcia aplikacji, na wszystkich ekranach. Zostaje w telefonie (udostępnianie ekipie to osobna zgoda).
 * Safari na pytanie o zgodę odpowiada „zapytaj” także wtedy, gdy zgoda jest – dlatego wierzymy tylko temu, co mówi sam nasłuch.
 */
export const useWebPos = create<{ denied: boolean; fix: Fix | null }>(() => ({ denied: false, fix: null }));
let id: number | null = null, hooked = false;
const watch = () => { if (id != null) navigator.geolocation.clearWatch(id); id = navigator.geolocation.watchPosition((p) => useWebPos.setState({ denied: false, fix: p }), (e) => { if (e.code === e.PERMISSION_DENIED) { useWebPos.setState({ denied: true, fix: null }); if (id != null) navigator.geolocation.clearWatch(id); id = null; } }, { enableHighAccuracy: true, maximumAge: 5000 }); };
/** Start nasłuchu; przeglądarka sama pokaże pytanie o zgodę. Po odmowie nie pytamy w kółko, dopiero po dotknięciu. */
export function startWebPos(again = false) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return; if (id == null && (again || !useWebPos.getState().denied)) watch();
  // po odblokowaniu telefonu Safari nie zawsze wznawia nasłuch
  if (!hooked) { hooked = true; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && id != null) watch(); }); }
}
/** Pyta o zgodę i czeka na odpowiedź. Brak sygnału to nie brak zgody. */
export const askWebPos = () => new Promise<boolean>((ok) => {
  if (!navigator.geolocation) return ok(false); if (useWebPos.getState().fix) return ok(true);
  navigator.geolocation.getCurrentPosition((p) => { useWebPos.setState({ denied: false, fix: p }); startWebPos(true); ok(true); }, (e) => { const no = e.code === e.PERMISSION_DENIED; useWebPos.setState({ denied: no }); if (!no) startWebPos(true); ok(!no); }, { enableHighAccuracy: true, maximumAge: 60_000, timeout: 8000 });
});
