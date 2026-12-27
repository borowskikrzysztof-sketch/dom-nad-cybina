import type { ExpoConfig } from 'expo/config';
import { withAndroidManifest } from 'expo/config-plugins';

/** Identyfikatory zmień na własne przed pierwszą wysyłką do sklepów (raz użytego ID nie da się zmienić). */
const BUNDLE = process.env.APP_BUNDLE_ID || 'app.skisquad.mobile';
const LOC = 'SkiSquad używa dokładnej lokalizacji do zapisywania Twoich zjazdów, także przy zablokowanym ekranie w trakcie rozpoczętej jazdy.';

/** APP_FREE=1: bez funkcji wymagających płatnego konta Apple (logowanie Apple, push, Live Activity). */
const FREE = process.env.APP_FREE === '1';

/**
 * Android 14+ losowo (ok. 1% uruchomień) włącza w aplikacjach próbkowanie pamięci GWP-ASan. Zbierając ślad stosu wychodzi ono
 * poza stos włókien silnika Hermes i ubija aplikację przy starcie (SIGSEGV w android_unsafe_frame_pointer_chase).
 */
const withoutGwpAsan = (c: ExpoConfig) => withAndroidManifest(c, (m) => { (m.modResults.manifest.application![0].$ as Record<string, string>)['android:gwpAsanMode'] = 'never'; return m; });

const config: ExpoConfig = {
  name: 'SkiSquad', slug: 'skisquad', scheme: 'skisquad', version: '1.0.0', orientation: 'portrait', userInterfaceStyle: 'automatic', icon: './assets/icon/icon.png',
  // zmiana kodu natywnego = nowa wersja środowiska aktualizacji OTA
  runtimeVersion: { policy: 'fingerprint' },
  ...(process.env.EAS_PROJECT_ID ? { updates: { url: `https://u.expo.dev/${process.env.EAS_PROJECT_ID}` } } : {}),
  ios: {
    bundleIdentifier: BUNDLE, supportsTablet: false, usesAppleSignIn: !FREE,
    config: { usesNonExemptEncryption: false },
    infoPlist: { CFBundleDevelopmentRegion: 'pl', CFBundleLocalizations: ['pl'], UIRequiresFullScreen: true, NSLocationTemporaryUsageDescriptionDictionary: { ExpoLocationFullAccuracy: LOC } },
    privacyManifests: {
      NSPrivacyTracking: false, NSPrivacyTrackingDomains: [],
      NSPrivacyAccessedAPITypes: [{ NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] }, { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] }, { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] }, { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] }],
    },
  },
  android: {
    package: BUNDLE, adaptiveIcon: { foregroundImage: './assets/icon/adaptive.png', monochromeImage: './assets/icon/mono.png', backgroundColor: '#0A5BD8' }, allowBackup: false,
    // „Zawsze" nie jest potrzebne: jazdę zaczyna użytkownik na ekranie, a dalej działa usługa pierwszoplanowa
    blockedPermissions: ['android.permission.ACCESS_BACKGROUND_LOCATION', 'android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
    ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/icon/favicon.png' },
  plugins: [
    'expo-router', ...(FREE ? [] : ['expo-apple-authentication']), 'expo-sqlite', 'expo-font', 'expo-image', 'expo-sharing', 'expo-web-browser', 'expo-asset', '@maplibre/maplibre-react-native',
    ['expo-secure-store', { faceIDPermission: false }],
    ['expo-splash-screen', { image: './assets/icon/splash.png', imageWidth: 190, backgroundColor: '#164E75' }],
    ['expo-location', { locationWhenInUsePermission: LOC, locationAlwaysAndWhenInUsePermission: false, locationAlwaysPermission: false, isIosBackgroundLocationEnabled: true, isAndroidBackgroundLocationEnabled: false, isAndroidForegroundServiceEnabled: true }],
    ['expo-notifications', { icon: './assets/icon/notification.png', color: '#0066FF', defaultChannel: 'squad' }],
    ['expo-camera', { cameraPermission: 'Aparat służy do skanowania kodu QR ekipy i robienia zdjęć.', microphonePermission: false, recordAudioAndroid: false }],
    ['expo-image-picker', { photosPermission: 'Wybierz zdjęcie profilowe lub zdjęcie z wyjazdu.', cameraPermission: 'Aparat służy do skanowania kodu QR ekipy i robienia zdjęć.', microphonePermission: false }],
    ['expo-sensors', { motionPermission: 'Barometr poprawia dokładność wysokości i rozpoznawania wyciągów.' }],
    ...(FREE ? [] : [['expo-widgets', { bundleIdentifier: `${BUNDLE}.widgets`, groupIdentifier: `group.${BUNDLE}`, enablePushNotifications: false, frequentUpdates: true, widgets: [] }] as [string, any]]),
    ['expo-build-properties', { android: { minSdkVersion: 26, useLegacyPackaging: true } }],
    withoutGwpAsan as any,
  ],
  experiments: { typedRoutes: false, reactCompiler: false, ...(process.env.WEB_BASE ? { baseUrl: process.env.WEB_BASE } : {}) },
  extra: { free: FREE, eas: { projectId: process.env.EAS_PROJECT_ID } },
};
export default config;
