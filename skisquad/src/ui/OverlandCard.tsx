import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { runsWord, time } from '../core/format';
import { trackerPoor, trackerRefresh, useTracker } from '../services/tracker';
import { useApp } from '../state/app';
import { useRide } from '../tracking/recorder';
import { useNow, useToday } from './hooks';
import { Icon } from './icons';
import { Button, Card, Press, T, toast } from './kit';
import { useTheme } from './theme';
/** Zjazdy z Overland: osobna droga niż „Rozpocznij jazdę”. Wczytują się same, a guzik robi to od razu. Tylko wersja internetowa. */
export function OverlandCard() {
  const t = useTheme(), live = useApp((s) => s.backend?.mode === 'live'), idle = useRide((s) => s.status === 'idle'), { st, at, busy, err } = useTracker(), day = useToday(), now = useNow(30_000), [poor, setPoor] = useState(false);
  useEffect(() => { let on = true; if (Platform.OS === 'web' && live) trackerPoor().then((x) => { if (on) setPoor(x); }).catch(() => {}); return () => { on = false; }; }, [at, busy, live]);
  if (Platform.OS !== 'web' || !live || !idle || !st) return null;
  if (!st.on) return <Button kind="glass" icon="lock" title="Nagrywaj po zablokowaniu" onPress={() => router.push('/nagrywanie')} />;
  const load = async () => {
    try { const r = await trackerRefresh(true), n = await todayRuns(); toast(r.runs ? `Dodano zjazdy: ${r.runs}. Dzisiaj razem: ${n}` : n ? `Wszystko wczytane. Dzisiaj razem: ${n}` : 'Overland nie przysłał dziś żadnego zjazdu'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const fresh = st.lastAt && now - st.lastAt < 86400_000, sig = st.lastAt ? `Ostatni sygnał z telefonu: ${fresh ? time(st.lastAt) : 'ponad dobę temu'}` : 'Czekam na pierwszy sygnał z telefonu';
  // Overland wysyła co kilka minut także na postoju; dłuższa cisza tego samego dnia znaczy, że przestał nagrywać
  const quiet = !!st.lastAt && now - st.lastAt > 20 * 60_000 && new Date(st.lastAt).toDateString() === new Date(now).toDateString();
  return <Card pad={13}><View style={{ gap: 9 }}>
    <Press onPress={() => router.push('/nagrywanie')} accessibilityLabel="Ustawienia Overland"><View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><Icon name="lock" color={t.text} size={20} /><T v="h3" style={{ flex: 1 }}>Zjazdy z Overland</T><T v="small" color={t.soft}>dziś {day.runs} {runsWord(day.runs)}</T><Icon name="right" color={t.soft} size={19} /></View></Press>
    <T v="small" color={err || quiet || poor ? t.amber : t.soft} style={{ lineHeight: 19 }}>{err || (quiet ? `Overland milczy od ${time(st.lastAt!)} i zjazdy mogą się nie zapisywać. Jeśli jeszcze jeździsz, otwórz Overland i sprawdź, czy nagrywa.` : poor ? 'Overland nie używa GPS, więc brakuje prędkości i części dystansu. W Overland otwórz Settings, przesuń profil „Default” w lewo, wybierz edycję i ustaw Desired Accuracy na „Best”.' : `Wczytują się same, gdy SkiSquad jest otwarty${at ? ` (ostatnio ${time(at)})` : ''}. ${sig}.`)}</T>
    <Button kind="glass" icon="download" title="Wczytaj zjazdy z całego dnia" busy={busy} onPress={load} /></View></Card>;
}
async function todayRuns() { const d = new Date(); d.setHours(0, 0, 0, 0); return ((await useApp.getState().store?.runs(d.getTime(), Date.now())) ?? []).filter((r) => !r.hidden).length; }
