import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { CanvasMap } from '@/map/CanvasMap';
import { downloadResort, isDownloaded, offlineSupported, removeResort } from '@/map/offline';
import { DIFF, nearestResort, resortById, RESORTS } from '@/services/resorts';
import { setResort, useApp } from '@/state/app';
import { requestGps } from '@/tracking/permissions';
import { Icon } from '@/ui/icons';
import { Button, Card, Field, Row, Screen, T, Title, toast } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
export default function Osrodek() {
  const t = useTheme(), id = useApp((s) => s.resortId), cur = resortById(id) ?? RESORTS[0], [q, setQ] = useState(''), [off, setOff] = useState(false), [p, setP] = useState<number | null>(null);
  useEffect(() => { isDownloaded(id).then(setOff).catch(() => setOff(false)); }, [id]);
  const len = (l: { c: unknown[] }[]) => l.length, near = async () => { if ((await requestGps()) !== 'ok') throw new Error('Brak dostępu do lokalizacji'); const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), r = nearestResort(l.coords.latitude, l.coords.longitude, 30); if (!r) throw new Error('W promieniu 30 km nie ma ośrodka z listy'); await setResort(r.id); toast(`Wybrano: ${r.name}`); };
  return <Screen title="Ośrodek"><Card pad={0}><View style={{ height: 220, borderRadius: 19, overflow: 'hidden' }}><CanvasMap resort={cur} view="flat" interactive={false} compact /></View><View style={{ padding: 14, gap: 8 }}><T v="h2">{cur.name}</T><T v="small" color={t.soft}>{cur.region} · {cur.bottom}–{cur.top} m n.p.m. · {len(cur.pistes)} odcinków tras · {len(cur.lifts)} wyciągów</T>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{(['novice', 'easy', 'intermediate', 'advanced', 'freeride'] as const).map((d) => { const n = cur.pistes.filter((x) => x.d === d).length; return n ? <View key={d} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><View style={{ width: 18, height: 6, borderRadius: 3, backgroundColor: DIFF[d].color }} /><T v="tiny">{DIFF[d].label}: {n}</T></View> : null; })}</View>
    {offlineSupported ? p != null ? <T v="small">Pobieranie mapy: {Math.round(p * 100)}%</T> : off ? <Button kind="glass" icon="trash" title="Usuń mapę offline" onPress={async () => { await removeResort(id); setOff(false); }} /> : <Button kind="glass" icon="download" title="Pobierz mapę offline" onPress={async () => { setP(0); try { await downloadResort(cur, setP); setOff(true); toast('Mapa zapisana w telefonie'); } finally { setP(null); } }} /> : null}<T v="tiny" color={t.faint}>Trasy, wyciągi i panorama 3D są wbudowane w aplikację i działają offline zawsze.</T></View></Card>
    <Button kind="glass" icon="nav" title="Znajdź najbliższy ośrodek" onPress={near} /><Field label="Szukaj" value={q} onChangeText={setQ} placeholder="np. Szczyrk" autoCorrect={false} /><Title>Wszystkie ośrodki</Title>
    {RESORTS.filter((r) => plain(`${r.name} ${r.region}`).includes(plain(q))).map((r) => <Row key={r.id} icon="mountain" title={r.name} sub={`${r.region} · do ${r.top} m`} right={r.id === id ? <Icon name="check" color={t.primary} /> : undefined} onPress={async () => { await setResort(r.id); router.back(); }} />)}</Screen>;
}
