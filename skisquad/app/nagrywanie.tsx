import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useApp } from '@/state/app';
import { trackerRefresh, trackerLive, trackerOff, trackerOn, trackerPoor, useTracker, trackerStatus, type TrackerStatus } from '@/services/tracker';
import { Button, Card, confirm, Empty, Loading, Row, Screen, T, Title, toast, Toggle } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? 'przed chwilą' : m < 60 ? `${m} min temu` : m < 1440 ? `${Math.round(m / 60)} godz. temu` : `${Math.round(m / 1440)} dni temu`; };
const APK = 'https://borowskikrzysztof-sketch.github.io/skisquad/SkiSquad.apk';
const onAndroid = Platform.OS === 'web' && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
/** Nagrywanie przy zablokowanym iPhonie w wersji internetowej. */
export default function Nagrywanie() {
  const t = useTheme(), b = useApp((s) => s.backend), g = useApp((s) => s.groupId), live = b?.mode === 'live', [st, setSt] = useState<TrackerStatus | null>(null), [cfg, setCfg] = useState<{ code: string; endpoint: string; link: string } | null>(null), [err, setErr] = useState(''), [poor, setPoor] = useState(false);
  const load = useCallback(async () => { if (!live) return; try { { const x = await trackerStatus(); setSt(x); useTracker.setState({ st: x }); } setPoor(await trackerPoor()); setErr(''); } catch (e: any) { setErr(e.message); } }, [live]);
  useEffect(() => { load(); const i = setInterval(load, 10_000); return () => clearInterval(i); }, [load]);
  const p = (x: string) => <T key={x} v="small" color={t.soft} style={{ lineHeight: 20 }}>{x}</T>;
  if (!live) return <Screen title="Zablokowany ekran"><Empty icon="lock" title="Potrzebne jest konto" text="W trybie demo nagrywanie w tle nie działa. Zaloguj się na swoje konto." /></Screen>;
  if (onAndroid) return <Screen title="Zablokowany ekran"><Card><View style={{ gap: 9 }}><T v="h3">Masz Androida? Zainstaluj aplikację</T>{p('Aplikacja SkiSquad na Androida sama nagrywa przy zablokowanym ekranie. Overland nie jest potrzebny. Zaloguj się w niej na to samo konto i naciśnij „Rozpocznij jazdę”.')}<Button icon="download" title="Pobierz SkiSquad na Androida" onPress={() => Linking.openURL(APK)} />{p('Po pobraniu dotknij pliku SkiSquad.apk i zezwól na instalację z tego źródła.')}</View></Card></Screen>;
  if (!st) return <Screen title="Zablokowany ekran">{err ? <Empty icon="offline" title={err} /> : <Loading />}</Screen>;
  return <Screen title="Zablokowany ekran" onRefresh={load}>
    <Card><View style={{ gap: 9 }}><T v="h3">{!st.on ? 'Nagrywaj z telefonem w kieszeni' : st.lastAt ? `Ostatni sygnał: ${ago(st.lastAt)}` : 'Czekam na pierwszy sygnał'}</T>
      {p(!st.on ? 'iPhone zatrzymuje strony internetowe po zablokowaniu ekranu. Dlatego trasę nagra darmowa aplikacja Overland, a SkiSquad sam zamieni ją w zjazdy.' : st.waiting ? `Pomiary do dodania: ${st.waiting}. Zjazdy dołączają same, gdy SkiSquad jest otwarty.` : 'Nic nie czeka na dodanie.')}
      {st.on ? <Button title="Wczytaj zjazdy z całego dnia" icon="check" disabled={!st.waiting} onPress={async () => { const r = await trackerRefresh(true); toast(r.sessions ? `Dodano zjazdy: ${r.runs}` : 'W tym śladzie nie ma jazdy w ośrodku'); await load(); }} /> : null}</View></Card>
    {st.on ? <Row icon={st.live ? 'eye' : 'eyeoff'} title="Pokazuj mnie ekipie na żywo" sub={st.live ? 'Ekipa widzi Cię na mapie, tylko przy ośrodkach' : 'Także przy zablokowanym telefonie'} right={<Toggle on={st.live} label="Pokazuj mnie ekipie na żywo" onChange={async (v) => { try {
      if (v) { if (!g) throw new Error('Najpierw dołącz do ekipy'); if (!(await confirm('Pokazać Cię na żywo?', 'Członkowie wybranej ekipy zobaczą Twoją pozycję zawsze, gdy Overland nagrywa w promieniu 8 km od ośrodka narciarskiego. Wyłączysz to tutaj lub na mapie w każdej chwili.', 'Zgadzam się', false))) return; await trackerLive(true); await b!.setSharing(g, true, null); }
      else await trackerLive(false); await load(); } catch (e: any) { toast(e.message, 'error'); } }} />} /> : null}
    {st.on && poor ? <Card><View style={{ gap: 8 }}><T v="h3">Overland zapisuje niedokładnie</T>{p('W ostatnim śladzie telefon często podawał pozycję z Wi‑Fi i nadajników zamiast z GPS. Zjazdy rozpoznajemy wtedy po wysokości, a prędkość i dystans są niepełne.')}{p('Popraw to: Overland → Settings → Desired Accuracy ustaw na „Best” (albo „10m”). W iPhonie: Ustawienia → Overland → Położenie → „Zawsze” i włączone „Dokładne położenie”. Wyłącz też tryb niskiego zużycia energii.')}</View></Card> : null}
    <Title>Ustawienie (raz)</Title>
    <Button kind="glass" icon="download" title="1. Pobierz Overland z App Store" onPress={() => Linking.openURL('https://apps.apple.com/app/id1292426766')} />
    <Button kind="glass" icon="lock" title={st.on && !cfg ? '2. Połącz ponownie' : '2. Utwórz połączenie'} onPress={async () => { if (st.on && !cfg && !(await confirm('Połączyć ponownie?', 'Potem koniecznie naciśnij „3. Otwórz i ustaw Overland”. Poprzedni kod wygaśnie po 12 godzinach.', 'Połącz'))) return; setCfg(await trackerOn()); await load(); }} />
    {cfg ? <><Button title="3. Otwórz i ustaw Overland" icon="check" onPress={() => Linking.openURL(cfg.link)} />
      <Card><View style={{ gap: 8 }}>{p('Jeśli przycisk nic nie ustawi, wklej w ustawieniach Overland:')}<Button kind="ghost" icon="copy" title="Kopiuj adres (Receiver Endpoint)" onPress={async () => { await Clipboard.setStringAsync(cfg.endpoint); toast('Skopiowano'); }} /><Button kind="ghost" icon="copy" title="Kopiuj kod (Device ID)" onPress={async () => { await Clipboard.setStringAsync(cfg.code); toast('Skopiowano'); }} />{p('Pole Access Token zostaw puste. Kod działa jak hasło do dopisywania trasy – nikomu go nie wysyłaj.')}</View></Card></> : null}
    <Card><View style={{ gap: 8 }}>{p('W Overland otwórz Settings, naciśnij Request Permission, a potem w ustawieniach iPhone’a zaznacz „Zawsze” i „Dokładne położenie”.')}{p('W Overland → Settings ustaw Desired Accuracy na „Best” (albo „10m”). Przy mniejszej dokładności giną zjazdy.')}{p('Na stoku: włącz „Tracking Enabled” (Overland → Settings) i zablokuj telefon. Przycisków Start i Stop nie używaj. Po nartach naciśnij Send Now, wyłącz „Tracking Enabled” i otwórz SkiSquad.')}{p('Nie zamykaj Overland przesunięciem w górę.')}</View></Card>
    <Title>Prywatność</Title>{p('Ślad trafia na serwer Waszej ekipy i widzisz go tylko Ty. Z drogi i z domu nic nie zapisujemy. Niewykorzystane pomiary znikają przy następnej wysyłce po 14 dniach. Na żywo widzą Cię tylko osoby z ekipy i tylko po włączeniu przełącznika.')}
    {st.on ? <Button kind="ghost" icon="trash" title="Wyłącz i usuń czekający ślad" onPress={async () => { if (!(await confirm('Wyłączyć nagrywanie w tle?', 'Połączenie przestanie działać, a niedodany ślad zniknie.', 'Wyłącz'))) return; await trackerOff(); setCfg(null); await load(); toast('Wyłączono. Wyłącz też śledzenie w Overland.'); }} /> : null}</Screen>;
}
