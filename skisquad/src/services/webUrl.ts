import Constants from 'expo-constants';
import { Platform } from 'react-native';
/** Publiczny adres wersji internetowej (bez ukośnika na końcu) albo null. */
export const webUrl = (): string | null => process.env.EXPO_PUBLIC_WEB_URL || (Platform.OS === 'web' && /^https:/.test(location.origin) ? location.origin + ((Constants.expoConfig?.experiments as { baseUrl?: string } | undefined)?.baseUrl ?? '') : null);
