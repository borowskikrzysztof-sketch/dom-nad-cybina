import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '../data/supabase';
Notifications.setNotificationHandler({ handleNotification: async (n) => { const quiet = n.request.identifier === 'ride-status'; return { shouldShowBanner: !quiet, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }; } });
/** Rejestruje token tylko po zgodzie użytkownika; wymaga projektu EAS (projectId). */
export async function registerPush(userId: string): Promise<'ok' | 'denied' | 'unavailable'> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unavailable';
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('squad', { name: 'Ekipa i wyjazdy', importance: Notifications.AndroidImportance.DEFAULT });
  const p = await Notifications.requestPermissionsAsync(); if (!p.granted) return 'denied';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId; if (!projectId) return 'unavailable';
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const { error } = await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() }); if (error) throw error; return 'ok';
}
