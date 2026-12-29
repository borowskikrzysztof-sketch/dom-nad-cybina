import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clock, km, num, runsWord } from '@/core/format';
import { ACTIVITY_LABEL, finish, isSim, pause, resume, signalGaps, start, useRide } from '@/tracking/recorder';
import { PERMISSION_TEXT } from '@/tracking/permissions';
import { ACT_ICON, Icon } from '@/ui/icons';
import { OverlandCard } from '@/ui/OverlandCard';
import { Pocket } from '@/ui/Pocket';
import { AreaChart, Speedometer } from '@/ui/charts';
import { useApp } from '@/state/app';
import { useGps, useNotices, useNow, useToday, useTone } from '@/ui/hooks';
import { Backdrop, Brand, Button, Card, confirm, HoldButton, Press, Pulse, T, toast } from '@/ui/kit';
import { F, useTheme } from '@/ui/theme';

export default function Jazda() {
  const t = useTheme(), i = useSafeAreaInsets(), { width, height } = useWindowDimensions(), r = useRide(), gps = useGps(), tone = useTone(), n = useNotices(), day = useToday(), now = useNow(1000);
  const s = r.session, L = r.live, on = r.status !== 'idle', wall = r.simulated && L?.lastFix ? Math.max(L.lastFix, s?.startedAt ?? 0) : now, paused = s ? s.pauses.reduce((a, [x, y]) => a + ((y ?? wall) - x), 0) : 0, el = s ? (wall - s.startedAt - paused) / 1000 : 0;
  const stale = !r.simulated && L?.lastFix ? now - L.lastFix > 8000 : false, v = r.status === 'recording' && !stale && !(L?.activity === 'rest' && (L.speed ?? 0) < 1) ? (L?.speed ?? 0) * 3.6 : 0, act = r.status === 'paused' ? 'Pauza' : L ? ACTIVITY_LABEL[L.activity] : 'Gotowe do startu';
  const trace = useMemo(() => (L?.speedTrace ?? []).map(([a, b]) => [a, b * 3.6] as [number, number]), [L?.speedTrace]);
  const go = async () => { const p = await start(); if (p !== 'ok') { toast(PERMISSION_TEXT[p][0], 'error'); if (p !== 'denied' && Platform.OS !== 'web') Linking.openSettings(); } };
  const end = async () => { const id = await finish(); if (!id) return toast('Za mało pomiarów – jazda nie została zapisana', 'error');
    const st = useApp.getState().store, rs = ((await st?.runs()) ?? []).filter((x) => x.sessionId === id), gaps = Platform.OS === 'android' ? signalGaps((await st?.points(id)) ?? []) : 0;
    toast(rs.length ? `Jazda zapisana: ${rs.length} ${runsWord(rs.length)}, ${km(rs.reduce((a, x) => a + x.distance, 0))} km` : 'Jazda zapisana, ale nie było w niej zjazdu'); router.push({ pathname: '/podsumowanie', params: { sesja: id } });
    if (gaps && (await confirm('Telefon przerywał nagrywanie', 'Przez kilka minut nie było pozycji GPS, więc mogło zabraknąć zjazdu. Najczęściej winne jest oszczędzanie baterii. W ustawieniach SkiSquad wybierz Bateria → Bez ograniczeń.', 'Ustawienia', false))) Linking.openSettings(); };
  const [pocket, setPocket] = useState(false), webLive = Platform.OS === 'web' && !isSim();
  useEffect(() => {
    if (!webLive || r.status !== 'recording') return; let hid = 0;
    const f = () => { if (document.visibilityState === 'hidden') hid = Date.now(); else if (hid && Date.now() - hid > 5000) { toast(`Przerwa w nagrywaniu: ${Math.round((Date.now() - hid) / 1000)} s. Nie blokuj ekranu.`, 'error'); hid = 0; } };
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f);
  }, [webLive, r.status]);
  const size = Math.min(width - 60, 340, (height - i.top - (on && Platform.OS === 'web' ? 545 : 440)) / 0.7 + 60);
  const cell = (ic: 'timer' | 'distance' | 'mountain', val: string, unit: string, l: string) => <View style={{ flex: 1, alignItems: 'center', gap: 3 }} accessible accessibilityLabel={`${l}: ${val} ${unit}`}><Icon name={ic} color={t.text} size={22} stroke={1.9} /><T numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.black, fontSize: width < 350 ? 17 : 21, letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{val}{unit ? <T style={{ fontSize: 14.5, fontFamily: F.semi }}> {unit}</T> : null}</T><T v="tiny">{l}</T></View>;
  return <View style={{ flex: 1 }}><Backdrop height={i.top + 360} /><View style={{ paddingTop: i.top }}><Brand unread={n.unread} /></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 11, paddingBottom: 14, flexGrow: 1, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
      <Speedometer kmh={v} size={size} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: -4 }}>
        <Card pad={0} radius={99}><View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 15, height: 38 }}>{r.status === 'recording' ? <Pulse color={t.red} size={9} /> : null}<Icon name={r.status === 'paused' ? 'pause' : L ? ACT_ICON[L.activity] : 'skier'} color={t.text} size={18} /><T style={{ fontFamily: F.semi, fontSize: 14.5 }}>{act}</T></View></Card>
        <Card pad={0} radius={99}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, height: 38 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone[gps.tone] }} /><T v="small">{r.simulated ? 'Symulator GPS' : on && gps.level ? `±${num(L?.accuracy ?? 0, 0)} m` : gps.text}</T></View></Card></View>
      <Card pad={11}><View style={{ flexDirection: 'row' }}>{cell('timer', clock(el), '', 'Czas jazdy')}<View style={{ width: 1, backgroundColor: t.hair }} />{cell('distance', km(L?.totals.runDistance ?? 0), 'km', 'Dystans')}<View style={{ width: 1, backgroundColor: t.hair }} />{cell('mountain', String(L?.totals.runs ?? 0), '', runsWord(L?.totals.runs ?? 0))}</View></Card>
      {on && Platform.OS === 'web' && r.status === 'recording' ? <Button kind="glass" icon="lock" title="Schowaj do kieszeni" onPress={() => setPocket(true)} /> : null}<OverlandCard />
      <Card pad={10}><AreaChart live label="Wykres prędkości" data={trace} min={0} top={40} unit="km/h" height={Math.max(118, Math.min(150, height - 700))} /></Card>
      {on ? <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8 }}>{([['Wysokość', L?.altitude != null ? `${num(L.altitude, 0)} m` : '–'], ['W dół', `${num(L?.totals.drop ?? 0, 0)} m`], ['Śr. zjazdu', `${num((L?.totals.avgSpeed ?? 0) * 3.6, 0)} km/h`]] as const).map(([a, b]) => <View key={a} style={{ alignItems: 'center' }}><T style={{ fontFamily: F.bold }}>{b}</T><T v="tiny" color={t.soft}>{a}</T></View>)}</View> : null}{on || !day.runs ? null : <Press onPress={() => router.push('/historia')} accessibilityLabel="Zapisane dzisiaj"><Card pad={12}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Icon name="check" color={t.green} size={20} /><T v="small" style={{ flex: 1 }}>Zapisane dzisiaj: {day.runs} {runsWord(day.runs)}, {km(day.distance)} km</T><Icon name="right" color={t.soft} size={18} /></View></Card></Press>}{on ? null : <T v="small" color={t.soft} style={{ textAlign: 'center', paddingHorizontal: 20, lineHeight: 20 }}>{webLive ? 'Rozpocznij jazdę służy do nagrywania samą aplikacją SkiSquad: naciśnij, a potem „Schowaj do kieszeni”. Przy Overland nie trzeba go naciskać.' : 'Naciśnij raz i schowaj telefon. Zjazdy, wyciągi i postoje rozpoznamy automatycznie – także przy zablokowanym ekranie i bez internetu.'}</T>}
    </ScrollView>
    <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 14, width: '100%', maxWidth: 620, alignSelf: 'center' }}>{on ? <><Button big kind="glass" style={{ flex: 1 }} title={r.status === 'paused' ? 'Wznów' : 'Pauza'} iconNode={<Icon name={r.status === 'paused' ? 'play' : 'pause'} color={t.text} fill={t.text} size={22} />} onPress={r.status === 'paused' ? resume : pause} /><HoldButton style={{ flex: 1.12 }} title="Zakończ" onDone={end} icon={<View style={{ width: 27, height: 27, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 13, height: 13, borderRadius: 2.5, backgroundColor: '#F01823' }} /></View>} /></> : <Button big style={{ flex: 1 }} title="Rozpocznij jazdę" busy={r.busy} onPress={go} iconNode={<View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 15, height: 15, borderRadius: 8, backgroundColor: '#F01823' }} /></View>} />}</View>
    <Pocket open={pocket && r.status === 'recording'} onClose={() => setPocket(false)} time={clock(el)} distance={`${km(L?.totals.runDistance ?? 0)} km`} />
  </View>;
}
