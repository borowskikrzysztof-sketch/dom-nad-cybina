import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { date, dur, km, num, speed, time } from '@/core/format';
import { dist } from '@/core/geo';
import { slice } from '@/core/stats';
import type { Activity, Segment } from '@/core/types';
import { CanvasMap, trackInPanorama } from '@/map/CanvasMap';
import { resortById, resortName, RESORTS } from '@/services/resorts';
import { useApp } from '@/state/app';
import { ACTIVITY_LABEL, loadSession, reclassify, removeSession } from '@/tracking/recorder';
import { ACT_ICON, Icon } from '@/ui/icons';
import { Button, Card, confirm, Empty, Loading, Press, Row, Screen, Sheet, Stat, T, Title, toast } from '@/ui/kit';
import { shareGpx } from '@/ui/share';
import { F, useTheme } from '@/ui/theme';
const COL: Record<Activity, string> = { run: '#0066FF', lift: '#30A9DF', rest: '#8FA6B8', walk: '#C97B47', car: '#6B5CA5', unknown: '#C2CFDA' };
export default function Sesja() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme(), rev = useApp((s) => s.rev), [d, setD] = useState<Awaited<ReturnType<typeof loadSession>>>(), [seg, setSeg] = useState<Segment | null>(null);
  useEffect(() => { let on = true; loadSession(id).then((x) => on && setD(x)); return () => { on = false; }; }, [id, rev]);
  if (d === undefined) return <Screen title="Sesja"><Loading /></Screen>; if (!d) return <Screen title="Sesja"><Empty icon="help" title="Nie ma takiej sesji" /></Screen>;
  const { session: s, points: p, segments } = d, added = !p.length, a = added && s.totals ? s.totals : d.totals, r = resortById(s.resortId) ?? RESORTS[0], span = (s.endedAt ?? s.startedAt + 1) - s.startedAt, st = Math.max(1, Math.floor(p.length / 1500));
  const len = (g: Segment) => { const q = slice(p, g.start, g.end); let m = 0; for (let i = 3; i < q.length; i += 3) m += dist(q[i - 3], q[i]); return m; };
  return <Screen title={resortName(s.resortId)}><T color="#fff" style={{ textShadowColor: 'rgba(8,28,56,.6)', textShadowRadius: 6 }}>{date(s.startedAt)}, {time(s.startedAt)}–{time(s.endedAt ?? s.startedAt)}</T>
    {added ? <Card><T v="small" color={t.soft} style={{ lineHeight: 19 }}>{d.watch ? 'Zjazdy z treningu Apple Watch. Dystans i prędkość pochodzą z zegarka, godziny są przybliżone.' : 'Zjazdy dopisane ręcznie, bez śladu GPS. Godziny i dystans są przybliżone.'}</T></Card> : <Card pad={0}><View style={{ height: 270, borderRadius: 19, overflow: 'hidden' }}><CanvasMap resort={r} view={trackInPanorama(r, p) ? 'panorama' : 'flat'} track={p.filter((_, i) => i % st === 0).map((q) => ({ lat: q.lat, lon: q.lon, alt: q.alt, v: q.spd ?? 0 }))} compact /></View></Card>}
    <View style={{ flexDirection: 'row', gap: 9 }}><Stat value={String(a.runs)} label="Zjazdy" size={24} /><Stat value={km(a.runDistance)} unit="km" label="Dystans" size={21} /><Stat value={a.maxSpeed ? speed(a.maxSpeed) : '–'} unit="km/h" label="Maks." size={21} /></View>
    {added ? null : <><Card><View style={{ gap: 11 }}><T v="h3">Czas</T><View style={{ flexDirection: 'row', height: 16, borderRadius: 8, overflow: 'hidden', backgroundColor: t.hair }}>{segments.map((g) => <View key={g.start} style={{ position: 'absolute', left: `${((g.start - s.startedAt) / span) * 100}%`, width: `${Math.max(0.4, ((g.end - g.start) / span) * 100)}%`, top: 0, bottom: 0, backgroundColor: COL[g.type] }} />)}</View>
      {([['run', 'Zjazdy', a.runTime], ['lift', 'Wyciągi', a.liftTime], ['rest', 'Postoje', a.restTime], ['walk', 'Inne', a.otherTime]] as const).map(([k, l, v]) => <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: COL[k] }} /><T v="small" style={{ flex: 1 }}>{l}</T><T style={{ fontFamily: F.bold }}>{dur(v)}</T></View>)}<T v="small" color={t.soft}>Średnia zjazdów: {speed(a.avgSpeed)} km/h · suma zjazdów w pionie: {num(a.drop, 0)} m</T></View></Card>
    <Title>Rozpoznane odcinki</Title><T v="small" color={t.soft} style={{ marginTop: -6 }}>Coś się nie zgadza? Dotknij odcinka i popraw. Ręczne zmiany są oznaczane w rankingu.</T>
    <Card pad={8}><View style={{ gap: 5 }}>{segments.map((g) => <Press key={g.start} onPress={() => setSeg(g)} accessibilityLabel={`${ACTIVITY_LABEL[g.type]} ${time(g.start)}. Popraw`}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 46, paddingHorizontal: 9, borderRadius: 12, backgroundColor: g.type === 'run' ? t.chip : 'transparent' }}><Icon name={ACT_ICON[g.type]} color={g.type === 'run' ? t.primary : t.soft} size={20} /><T style={{ flex: 1, fontFamily: F.semi }}>{g.type === 'unknown' ? 'Niepewny' : ACTIVITY_LABEL[g.type]}{g.manual ? <T v="tiny" color={t.amber}>  ręcznie</T> : g.confidence < 0.6 ? <T v="tiny" color={t.faint}>  mało pewne</T> : null}</T><T v="small" color={t.soft}>{time(g.start)} · {dur((g.end - g.start) / 1000)}</T></View></Press>)}</View></Card>
    <Button kind="glass" icon="download" title="Eksportuj GPX" onPress={() => shareGpx(`${resortName(s.resortId)} ${date(s.startedAt)}`, [{ name: 'Cała sesja', points: p }])} /><Button kind="glass" icon="share" title="Udostępnij podsumowanie" onPress={() => router.push({ pathname: '/podsumowanie', params: { sesja: s.id } })} />
    </>}<Button kind="ghost" icon="trash" title="Usuń sesję" onPress={async () => { if (await confirm('Usunąć sesję?', 'Zniknie z telefonu, konta i rankingów. Tego nie da się cofnąć.', 'Usuń')) { await removeSession(s.id); router.back(); toast('Sesja usunięta'); } }} />
    <Sheet open={!!seg} onClose={() => setSeg(null)} title="Popraw odcinek">{seg ? <><T color={t.soft}>{time(seg.start)}–{time(seg.end)} · {dur((seg.end - seg.start) / 1000)} · {km(len(seg), 2)} km{seg.autoType ? ` · algorytm: ${ACTIVITY_LABEL[seg.autoType]}` : ''}</T>{(['run', 'lift', 'rest', 'walk', 'car'] as Activity[]).map((k) => <Row key={k} icon={ACT_ICON[k]} title={ACTIVITY_LABEL[k]} right={seg.type === k ? <Icon name="check" color={t.primary} /> : undefined} onPress={async () => { const g = seg; setSeg(null); if (g.type === k) return; await reclassify(s.id, g, k); toast('Poprawione i przeliczone'); }} />)}</> : null}</Sheet></Screen>;
}
