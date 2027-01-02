import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { date, dur, km, num, speed, time } from '@/core/format';
import { filterPoints, pointSpeeds, repairAltitude, smoothAltitude } from '@/core/filter';
import { slice } from '@/core/stats';
import type { GpsPoint, Run } from '@/core/types';
import { useApp } from '@/state/app';
import { CanvasMap, trackInPanorama } from '@/map/CanvasMap';
import { LiveMap } from '@/map/LiveMap';
import { SPEED_SCALE, type TrackPoint } from '@/map/types';
import { resortById, resortName, RESORTS } from '@/services/resorts';
import { AreaChart } from '@/ui/charts';
import { Icon } from '@/ui/icons';
import { Button, Card, Empty, Loading, RoundButton, Screen, Segmented, Stat, T } from '@/ui/kit';
import { shareGpx } from '@/ui/share';
import { useTheme } from '@/ui/theme';
const FLAG: Record<string, string> = { overlap: 'nakłada się na inną zapisaną jazdę', mock_location: 'lokalizacja z aplikacji podszywającej się pod GPS', too_fast: 'nieprawdopodobna prędkość', too_few_points: 'za mało pomiarów', too_short: 'za krótki odcinek', no_descent: 'brak zjazdu w dół', too_flat: 'zbyt płaski odcinek', signal_gaps: 'zbyt duże luki w sygnale GPS', manual_vehicle_suspect: 'wygląda na jazdę pojazdem', future: 'zła data w telefonie' };
export default function Zjazd() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme(), store = useApp((s) => s.store), rev = useApp((s) => s.rev), [d, setD] = useState<{ r: Run; p: GpsPoint[] } | null>(), [cur, setCur] = useState<number | null>(null), [play, setPlay] = useState(false), [view, setView] = useState<'3d' | 'map'>('3d'), tm = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => { let on = true; (async () => { const r = (await store!.runs()).find((x) => x.id === id); const x = r ? { r, p: slice(repairAltitude(filterPoints(await store!.points(r.sessionId), true), resortById(r.resortId)), r.start, r.end) as GpsPoint[] } : null; if (on) setD(x); })(); return () => { on = false; }; }, [id, store, rev]);
  const g = useMemo(() => { if (!d) return null; const v = pointSpeeds(d.p), al = smoothAltitude(d.p), t0 = d.r.start; return { tr: d.p.map((p, i): TrackPoint => ({ lat: p.lat, lon: p.lon, alt: al[i], v: v[i] })), sp: d.p.map((p, i) => [(p.t - t0) / 1000, v[i] * 3.6] as [number, number]), al: d.p.flatMap((p, i) => (al[i] == null ? [] : [[(p.t - t0) / 1000, al[i]!] as [number, number]])) }; }, [d]);
  useEffect(() => { if (!play || !g || g.sp.length < 2) return; const end = g.sp[g.sp.length - 1][0], step = Math.max(0.4, end / 220); setCur((c) => (c == null || c >= end ? 0 : c)); tm.current = setInterval(() => setCur((c) => { const n = (c ?? 0) + step; if (n >= end) { setPlay(false); return end; } return n; }), 60); return () => { if (tm.current) clearInterval(tm.current); }; }, [play, g]);
  if (d === undefined) return <Screen title="Zjazd"><Loading /></Screen>; if (!d || !g) return <Screen title="Zjazd"><Empty icon="help" title="Nie ma takiego zjazdu" text="Mógł zostać przeliczony po poprawce sesji." /></Screen>;
  const { r } = d, rs = resortById(r.resortId) ?? RESORTS[0], k = cur == null ? -1 : g.sp.findIndex((q) => q[0] >= cur), c = k >= 0 ? g.tr[k] : null, added = !d.p.length, pano = !added && trackInPanorama(rs, g.tr);
  return <Screen title={`Zjazd, ${time(r.start)}`} right={added ? undefined : <RoundButton size={40} icon="download" label="Eksportuj GPX" onPress={() => shareGpx(`Zjazd ${date(r.start)} ${time(r.start)}`, [{ name: `Zjazd ${time(r.start)}`, points: d.p }])} />}>
    <T color="#fff" style={{ textShadowColor: 'rgba(8,28,56,.6)', textShadowRadius: 6 }}>{date(r.start)} · {resortName(r.resortId)}</T>
    {pano ? <Segmented items={[['3d', 'Panorama 3D'], ['map', 'Mapa']]} value={view} onChange={setView} /> : null}
    {added ? null : <><Card pad={0}><View style={{ height: 320, borderRadius: 19, overflow: 'hidden' }}>{pano && view === '3d' ? <CanvasMap resort={rs} view="panorama" track={g.tr} cursor={c} compact /> : <LiveMap resort={rs} track={g.tr} cursor={c} compact />}<View style={{ position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', backgroundColor: 'rgba(8,28,56,0.72)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, gap: 8 }}>{SPEED_SCALE.map(([m, col], i) => <View key={m} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><View style={{ width: 11, height: 5, borderRadius: 3, backgroundColor: col }} /><T style={{ color: '#fff', fontSize: 10.5 }}>{i === 4 ? '60+' : `<${m}`}</T></View>)}</View></View></Card>
    <Button kind="glass" icon={play ? 'pause' : 'play'} title={play ? 'Zatrzymaj' : 'Odtwórz przejazd'} onPress={() => setPlay(!play)} /></>}
    <View style={{ flexDirection: 'row', gap: 9 }}><Stat icon="distance" value={km(r.distance, 2)} unit="km" label="Dystans" size={21} /><Stat icon="timer" value={dur(r.duration).replace(' min', '′').replace(' s', '″')} label="Czas" size={21} /><Stat icon="drop" value={num(r.drop, 0)} unit="m" label="Przewyższenie" size={21} /></View>
    <View style={{ flexDirection: 'row', gap: 9 }}><Stat icon="gauge" value={r.maxSpeed ? speed(r.maxSpeed) : '–'} unit="km/h" label="Maksymalna" size={21} /><Stat icon="route" value={speed(r.avgSpeed)} unit="km/h" label="Średnia" size={21} /><Stat icon="height" value={r.altStart != null ? num(r.altStart, 0) : '–'} unit="m" label={`meta ${r.altEnd != null ? num(r.altEnd, 0) : '–'} m`} size={21} /></View>
    {added ? null : <><Card pad={11}><T v="h3" style={{ marginBottom: 6 }}>Prędkość</T><AreaChart label="Prędkość" data={g.sp} min={0} unit="km/h" height={140} cursor={cur} onScrub={setCur} /></Card><Card pad={11}><T v="h3" style={{ marginBottom: 6 }}>Wysokość</T><AreaChart label="Wysokość" data={g.al} unit="m" color={t.accent} height={140} cursor={cur} onScrub={setCur} /></Card></>}
    <Card><View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Icon name={r.verified === false ? 'warn' : r.verified ? 'check' : 'clock'} color={r.verified === false ? t.amber : r.verified ? t.green : t.soft} /><T v="small" style={{ flex: 1, lineHeight: 19 }}>{r.verified === false ? `Poza rankingiem: ${r.flags.map((f) => FLAG[f] ?? f).join(', ') || 'nie przeszedł weryfikacji'}.` : r.verified ? (r.flags.includes('watch') ? 'Z treningu Apple Watch. Liczy się w rankingach.' : r.flags.includes('added') ? 'Dopisany bez śladu GPS, więc dystans jest przybliżony. Liczy się w rankingach.' : r.flags.includes('approx') ? 'Liczy się w rankingach. Telefon podawał tu niedokładną pozycję: zjazd rozpoznaliśmy po wysokości, więc trasa i dystans są przybliżone.' : 'Zweryfikowany – liczy się w rankingach.') : 'Czeka na synchronizację i weryfikację.'}</T></View></Card>
    <Button kind="ghost" icon="route" title={added ? 'Pokaż całą sesję' : 'Cała sesja i poprawki'} onPress={() => router.push(`/sesja/${r.sessionId}`)} /></Screen>;
}
