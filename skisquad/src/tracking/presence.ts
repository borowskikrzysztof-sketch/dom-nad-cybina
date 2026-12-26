import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Presence } from './presence.types';
/** Android: ciche, stałe powiadomienie ze statystykami obok powiadomienia usługi pierwszoplanowej. */
const ID = 'ride-status'; let ready = false;
export async function showPresence(p: Presence) {
  if (Platform.OS !== 'android') return;
  try {
    if (!ready) { await Notifications.setNotificationChannelAsync('ride', { name: 'Trwająca jazda', importance: Notifications.AndroidImportance.LOW, sound: null, vibrationPattern: null }); ready = true; }
    await Notifications.scheduleNotificationAsync({ identifier: ID, content: { title: `${p.status} · ${p.distance} km`, body: `Zjazdy: ${p.runs}${p.paused ? ' · pauza' : ''}`, sticky: true, autoDismiss: false, data: { url: '/jazda' } }, trigger: { channelId: 'ride' } });
  } catch {}
}
export async function hidePresence() { if (Platform.OS === 'android') await Notifications.dismissNotificationAsync(ID).catch(() => {}); }
