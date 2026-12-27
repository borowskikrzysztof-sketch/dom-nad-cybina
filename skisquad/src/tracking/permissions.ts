import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { askWebPos, useWebPos } from './webPos';
export type GpsPermission = 'ok' | 'approximate' | 'denied' | 'blocked' | 'services-off';
/**
 * Wystarcza zgoda „Podczas używania aplikacji": nagrywanie zaczyna użytkownik na pierwszym planie,
 * a iOS (tryb location + niebieski wskaźnik) i Android (foreground service) pozwalają je kontynuować po zablokowaniu ekranu.
 */
const read = (p: Location.LocationPermissionResponse): GpsPermission => (!p.granted ? (p.canAskAgain ? 'denied' : 'blocked') : (p as any).ios?.accuracy === 'reduced' || (p as any).android?.accuracy === 'coarse' ? 'approximate' : 'ok');
export async function checkGps(): Promise<GpsPermission> {
  if (Platform.OS === 'web') return !navigator.geolocation ? 'services-off' : useWebPos.getState().fix ? 'ok' : 'denied';
  if (!(await Location.hasServicesEnabledAsync())) return 'services-off'; return read(await Location.getForegroundPermissionsAsync()); }
export async function requestGps(): Promise<GpsPermission> {
  if (Platform.OS === 'web') return !navigator.geolocation ? 'services-off' : (await askWebPos()) ? 'ok' : 'denied';
  if (!(await Location.hasServicesEnabledAsync())) return 'services-off';
  const p = read(await Location.requestForegroundPermissionsAsync());
  // Android 13+: bez zgody na powiadomienia usługa działa, ale użytkownik jej nie widzi
  if (p === 'ok' && Platform.OS === 'android') await Notifications.requestPermissionsAsync().catch(() => {});
  return p;
}
export const PERMISSION_TEXT: Record<Exclude<GpsPermission, 'ok'>, [string, string]> = {
  denied: ['Potrzebna zgoda na lokalizację', Platform.OS === 'web' ? 'Zamknij i otwórz SkiSquad, a w pytaniu o lokalizację wybierz „Pozwalaj”. Jeśli pytania nie ma: Ustawienia telefonu → Prywatność i ochrona → Usługi lokalizacji → Witryny Safari → „Podczas używania”.' : 'Bez niej SkiSquad nie zarejestruje zjazdów. Wybierz „Podczas używania aplikacji".'],
  blocked: ['Lokalizacja jest zablokowana', 'Włącz ją w ustawieniach telefonu: Aplikacje → SkiSquad → Lokalizacja.'],
  approximate: ['Włącz dokładną lokalizację', 'Przybliżona pozycja (kilka km) nie pozwala mierzyć zjazdów. Włącz „Dokładna lokalizacja" w ustawieniach.'],
  'services-off': ['Usługi lokalizacji są wyłączone', 'Włącz GPS w ustawieniach telefonu i spróbuj ponownie.'],
};
