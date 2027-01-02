import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Inter_800ExtraBold_Italic } from '@expo-google-fonts/inter/800ExtraBold_Italic';
import { SourceSerif4_700Bold } from '@expo-google-fonts/source-serif-4/700Bold';
import * as Network from 'expo-network';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@/services/push';
import { boot, refreshHistory, sync, useApp } from '@/state/app';
import { trackerRefresh } from '@/services/tracker';
import { reanalyzeSaved, restore } from '@/tracking/recorder';
import { NewYear } from '@/ui/NewYear';
import { RecoverSheet } from '@/ui/RecoverSheet';
import { toast, ToastHost } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
export const unstable_settings = { initialRouteName: '(tabs)' };
export default function Root() {
  const [fonts, err] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold, Inter_800ExtraBold_Italic, SourceSerif4_700Bold });
  const phase = useApp((s) => s.phase), t = useTheme(), ready = (fonts || !!err) && phase !== 'boot';
  useEffect(() => { boot(); }, []);
  useEffect(() => { if (ready) SplashScreen.hideAsync().catch(() => {}); }, [ready]);
  useEffect(() => { if (phase === 'ready') restore().catch(() => {}).then(reanalyzeSaved).catch(() => {}); }, [phase]);
  useEffect(() => {
    // ślad nagrany w tle przez Overland: dołączamy po otwarciu i po powrocie do strony
    if (Platform.OS !== 'web' || phase !== 'ready') return; const f = () => { if (document.visibilityState === 'visible') trackerRefresh().then((r) => { if (r.runs) toast(`Dodano zjazdy: ${r.runs}`); }).catch(() => {}); };
    f(); const i = setInterval(f, 60_000); document.addEventListener('visibilitychange', f); addEventListener('online', f); return () => { clearInterval(i); removeEventListener('online', f); document.removeEventListener('visibilitychange', f); };
  }, [phase]);
  useEffect(() => {
    // synchronizacja: po powrocie sieci, po powrocie do aplikacji i co minutę na pierwszym planie
    const a = AppState.addEventListener('change', (s) => { if (s === 'active') { sync().catch(() => {}); refreshHistory().catch(() => {}); } }), n = Network.addNetworkStateListener((e) => { if (e.isInternetReachable) sync(true).catch(() => {}); }), i = setInterval(() => { if (useApp.getState().sync.left) sync().catch(() => {}); }, 60_000);
    const go = (d: any) => { const u = d?.url ?? (d?.trip_id ? `/wyjazd/${d.trip_id}` : d?.lat ? '/mapa' : d?.group_id ? `/ekipa/${d.group_id}` : null); if (u) router.push(u); };
    const r = Platform.OS === 'web' ? null : Notifications.addNotificationResponseReceivedListener((e) => go(e.notification.request.content.data));
    return () => { a.remove(); n.remove(); clearInterval(i); r?.remove(); };
  }, []);
  useEffect(() => { if (Platform.OS === 'web') document.body.style.backgroundColor = document.documentElement.style.backgroundColor = ready ? t.bg : '#164E75'; }, [ready, t.bg]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: '#164E75' }} />;
  return <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}><SafeAreaProvider><StatusBar style="light" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Protected guard={phase === 'ready'}>
        <Stack.Screen name="(tabs)" />
        {['powiadomienia', 'osrodek', 'pogoda', 'historia', 'sesja/[id]', 'zjazd/[id]', 'ekipy', 'ekipa/[id]', 'wyjazdy', 'wyjazd/[id]', 'uczestnik/[id]', 'osiagniecia', 'ustawienia', 'profil-edycja', 'skipassy', 'symulator', 'nagrywanie'].map((n) => <Stack.Screen key={n} name={n} />)}
        <Stack.Screen name="podsumowanie" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={phase === 'auth'}><Stack.Screen name="logowanie" options={{ animation: 'fade' }} /></Stack.Protected>
      <Stack.Screen name="dolacz/[code]" /><Stack.Screen name="+not-found" />
    </Stack>
    {phase === 'ready' ? <><RecoverSheet /><NewYear /></> : null}<ToastHost /></SafeAreaProvider></GestureHandlerRootView>;
}
