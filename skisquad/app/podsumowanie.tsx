import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { aggregate } from '@/core/achievements';
import { addDays, date, dateRange, dayKey, km, num, parseDay, runsWord, seasonLabel, seasonOf, seasonRange, topSpeed } from '@/core/format';
import { bboxOf, linePath, makeFlatProjector } from '@/core/projection';
import { useLocal, useQuery } from '@/data/query';
import { resortName } from '@/services/resorts';
import { useApp } from '@/state/app';
import { speedRuns } from '@/map/types';
import { Logo } from '@/ui/icons';
import { Button, Empty, Loading, Screen, Segmented, T, tatryEkipa, toast, Toggle, Row } from '@/ui/kit';
import { F, useTheme } from '@/ui/theme';
type Tab = 'day' | 'trip' | 'season';
/** Podsumowania z grafiką 9:16 (1080×1920) na Instagram Stories. */
export default function Podsumowanie() {
  const q = useLocalSearchParams<{ sesja?: string; dzien?: string; wyjazd?: string }>(), t = useTheme(), { width } = useWindowDimensions(), demo = useApp((s) => s.backend?.mode === 'demo'), name = useApp((s) => s.profile?.name), [tab, setTab] = useState<Tab>(q.wyjazd ? 'trip' : 'day'), [showSpeed, setShow] = useState(true), ref = useRef<any>(null);
  const all = useLocal((s) => s.runs(), []), ss = useLocal((s) => s.sessions(), []), trips = useQuery('trips-all', (b) => b.trips()), today = dayKey(Date.now()), trip = trips.data?.find((x) => x.id === q.wyjazd) ?? trips.data?.find((x) => x.startsOn <= today);
  const sess = ss?.find((s) => s.id === q.sesja), day = q.dzien ?? (sess ? dayKey(sess.startedAt) : ss?.[0] ? dayKey(ss[0].startedAt) : today), [a, b] = tab === 'day' ? [parseDay(day).getTime(), parseDay(addDays(day, 1)).getTime()] : tab === 'trip' && trip ? [parseDay(trip.startsOn).getTime(), parseDay(addDays(trip.endsOn, 1)).getTime()] : tab === 'season' ? seasonRange(seasonOf()) : [0, 0];
  const runs = useMemo(() => (all ?? []).filter((r) => r.start >= a && r.start < b), [all, a, b]), s = aggregate(runs), sid = runs[0]?.sessionId, track = useLocal(async (st) => { if (!sid) return null; const p = await st.points(sid), n = Math.max(1, Math.floor(p.length / 700)), on = runs.filter((r) => r.sessionId === sid); return p.filter((x, i) => i % n === 0 && on.some((r) => x.t >= r.start && x.t <= r.end)).map((x) => ({ lat: x.lat, lon: x.lon, alt: x.alt, v: x.spd ?? 0 })); }, [sid, runs.length]);
  const W = Math.min(width - 64, 330), H = (W * 16) / 9, u = W / 330, P = track && track.length > 5 ? makeFlatProjector(bboxOf(track), W - 40 * u, 185 * u, 10) : null, title = tab === 'day' ? 'Mój dzień na stoku' : tab === 'trip' ? trip?.name ?? 'Wyjazd' : `Sezon ${seasonLabel(seasonOf())}`, sub = tab === 'day' ? date(day) : tab === 'trip' && trip ? dateRange(trip.startsOn, trip.endsOn) : `${s.days} ${s.days === 1 ? 'dzień' : 'dni'} na stoku`;
  const share = async () => { if (!ref.current) return; const uri = await captureRef(ref, { format: 'png', quality: 1, width: 1080, height: 1920, result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile' }); if (Platform.OS === 'web') { const x = document.createElement('a'); x.href = uri; x.download = 'skisquad-story.png'; x.click(); toast('Grafika pobrana'); } else await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' }); };
  const big = (v: string, un: string, l: string) => <View style={{ flex: 1 }}><T style={{ color: '#fff', fontFamily: F.black, fontSize: 35 * u, letterSpacing: -1.2 * u }}>{v}<T style={{ color: '#D8EEFF', fontFamily: F.semi, fontSize: 14 * u }}> {un}</T></T><T style={{ color: '#CBE6F7', fontSize: 12.5 * u }}>{l}</T></View>;
  return <Screen title="Podsumowanie"><Segmented<Tab> items={[['day', 'Dzień'], ['trip', 'Wyjazd'], ['season', 'Sezon']]} value={tab} onChange={setTab} />{!all || !ss ? <Loading /> : !runs.length ? <Empty icon="skier" title={q.sesja && tab === 'day' ? 'Jazda zapisana, ale bez zjazdu' : 'Brak zjazdów w tym okresie'} text={q.sesja && tab === 'day' ? 'Ślad jest w historii. Zjazd liczymy od kilkunastu metrów spadku.' : 'Podsumowanie pojawi się po pierwszym zapisanym zjeździe.'} /> : <>
    <View style={{ alignSelf: 'center', borderRadius: 26, overflow: 'hidden' }}><View ref={ref} collapsable={false} style={{ width: W, height: H, backgroundColor: '#0B3A60' }}><Image source={tatryEkipa} style={{ position: 'absolute', width: W, height: H }} contentFit="cover" contentPosition={{ top: '50%', left: '55%' }} /><LinearGradient colors={['rgba(8,45,84,0.6)', 'rgba(8,45,84,0.1)', 'rgba(8,45,84,0.12)', 'rgba(6,30,58,0.9)']} locations={[0, 0.34, 0.56, 0.8]} style={{ position: 'absolute', width: W, height: H }} />
      <View style={{ flex: 1, padding: 22 * u, paddingTop: 40 * u, paddingBottom: 34 * u }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 * u }}><Logo size={17 * u} /><T style={{ color: '#fff', fontFamily: F.italic, fontSize: 19 * u }}>SkiSquad</T>{demo ? <T style={{ color: '#3A2A00', backgroundColor: '#FFC933', fontFamily: F.black, fontSize: 9 * u, paddingHorizontal: 6 * u, paddingVertical: 2 * u, borderRadius: 8 * u, overflow: 'hidden' }}>DEMO</T> : null}</View>
        <T numberOfLines={2} style={{ color: '#fff', fontFamily: F.serif, fontSize: 31 * u, lineHeight: 36 * u, marginTop: 16 * u }}>{title}</T><T style={{ color: '#E2F3FD', fontFamily: F.semi, fontSize: 13.5 * u, marginTop: 4 * u }}>{sub} · {resortName(runs[0].resortId)}</T>
        <View style={{ flex: 1, justifyContent: 'center' }}>{P ? <Svg width={W - 40 * u} height={185 * u}>{speedRuns(track!).map((r, i) => <Path key={i} d={linePath(r.pts.map((p) => P.project(p.lat, p.lon)))} stroke="#fff" strokeOpacity={0.9} strokeWidth={3.2 * u} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</Svg> : null}</View>
        <View style={{ gap: 14 * u }}><View style={{ flexDirection: 'row' }}>{big(km(s.distance), 'km', 'dystans')}{big(String(s.runs), '', runsWord(s.runs))}</View><View style={{ flexDirection: 'row' }}>{big(num(s.drop, 0), 'm', 'w dół')}{showSpeed ? big(topSpeed(s.maxSpeed, s.runs), 'km/h', 'maks. prędkość') : big(String(s.days), '', s.days === 1 ? 'dzień' : 'dni')}</View><T style={{ color: '#CBE6F7', fontSize: 12.5 * u }}>{name}</T></View></View></View></View>
    <Row title="Pokaż prędkość" right={<Toggle label="Pokaż prędkość" on={showSpeed} onChange={setShow} />} /><Button title="Udostępnij grafikę" icon="share" onPress={share} /><T v="tiny" color={t.soft} style={{ textAlign: 'center' }}>Format Stories 1080 × 1920. Grafika nie zawiera współrzędnych; kształt trasy nie ma podkładu mapy.</T></>}</Screen>;
}
