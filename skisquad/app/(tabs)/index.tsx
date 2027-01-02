import { router } from 'expo-router';
import { Linking, RefreshControl, ScrollView, View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState } from 'react';
import { ago, km, num, runsWord, topSpeed } from '@/core/format';
import { useQuery } from '@/data/query';
import { CanvasMap, hasPanorama, inPanorama } from '@/map/CanvasMap';
import { resortById, RESORTS } from '@/services/resorts';
import { getWeather, WMO } from '@/services/weather';
import { sync, useApp } from '@/state/app';
import { PERMISSION_TEXT, requestGps } from '@/tracking/permissions';
import { start, useRide } from '@/tracking/recorder';
import { Avatar } from '@/ui/Avatar';
import { Backdrop, Brand, Button, Card, Press, RoundButton, Stat, T, toast } from '@/ui/kit';
import { Icon } from '@/ui/icons';
import { OverlandCard } from '@/ui/OverlandCard';
import { toPins, useGps, useNotices, useSquad, useToday, useTone } from '@/ui/hooks';
import { F, useTheme } from '@/ui/theme';

export default function Start() {
  const t = useTheme(), i = useSafeAreaInsets(), tone = useTone(), rid = useApp((s) => s.resortId), store = useApp((s) => s.store), demo = useApp((s) => s.backend?.mode === 'demo'), sy = useApp((s) => s.sync), resort = resortById(rid) ?? RESORTS[0];
  const day = useToday(), gps = useGps(), ride = useRide(), n = useNotices(), squad = useSquad(), [ref, setRef] = useState(false);
  const w = useQuery(`w:${rid}`, () => getWeather(resort, store, demo)), friends = squad.people.filter((p) => p.m.userId !== squad.me?.m.userId && p.l), sx = w.data ? WMO(w.data.now.code) : null;
  const go = async () => { if (ride.status !== 'idle') return router.navigate('/jazda'); const p = await start(); if (p === 'ok') router.navigate('/jazda'); else { toast(PERMISSION_TEXT[p][0], 'error'); if (Platform.OS !== 'web' && (p === 'blocked' || p === 'approximate')) Linking.openSettings(); } };
  const L = ride.live?.lastFix && ride.status !== 'idle' ? null : gps.pos, me = L && (!hasPanorama(resort) || inPanorama(L.lat, L.lon)) ? L : null;
  return <View style={{ flex: 1 }}><Backdrop height={i.top + 300} /><View style={{ paddingTop: i.top }}><Brand unread={n.unread} /></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 16, width: '100%', maxWidth: 620, alignSelf: 'center' }} refreshControl={<RefreshControl tintColor="#fff" refreshing={ref} onRefresh={async () => { setRef(true); await Promise.all([w.reload(), n.reload(), sync(true)]); setRef(false); }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50 }}>
        <Press style={{ flexShrink: 1 }} onPress={() => router.push('/osrodek')} accessibilityLabel={`Ośrodek: ${resort.name}. Zmień`}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 8 }}><Icon name="pin" color="#fff" size={23} /><T numberOfLines={1} style={{ color: '#fff', fontFamily: F.semi, fontSize: 18, flexShrink: 1, textShadowColor: 'rgba(8,28,56,0.55)', textShadowRadius: 8 }}>{resort.name}</T><Icon name="down" color="#fff" size={20} /></View></Press><View style={{ flex: 1 }} />
        {w.data && sx ? <Press onPress={() => router.push('/pogoda')} accessibilityLabel={`Pogoda: ${sx.label}, ${num(w.data.now.temp, 0)} stopni`}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(9,45,78,0.62)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', borderRadius: 99, paddingHorizontal: 12, minHeight: 38 }}><Icon name={sx.icon} color="#fff" size={18} /><T style={{ color: '#fff', fontFamily: F.bold }}>{num(w.data.now.temp, 0)}°C</T></View></Press> : null}</View>
      <View style={{ flexDirection: 'row', gap: 9 }}><Stat icon="gauge" value={topSpeed(day.maxSpeed, day.runs)} unit="km/h" label="Maks. prędkość" /><Stat icon="distance" value={km(day.distance)} unit="km" label="Dystans" /><Stat icon="mountain" value={String(day.runs)} unit={runsWord(day.runs)} label="Dzisiaj" /></View>
      <Press disabled={gps.perm === 'ok'} style={{ opacity: 1 }} onPress={async () => { if (gps.perm === 'denied') { const p = await requestGps(); if (p !== 'ok') toast(PERMISSION_TEXT[p].join('. '), 'error'); } else if (Platform.OS !== 'web') Linking.openSettings(); }}><Card pad={0} radius={18}><View accessible accessibilityLabel={gps.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, height: 50, paddingHorizontal: 17 }}><View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: tone[gps.tone] }} /><T style={{ flex: 1, fontFamily: F.semi }}>{gps.text}</T>{gps.perm !== 'ok' ? <T color={t.primary} style={{ fontFamily: F.bold }}>Włącz</T> : <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>{[9, 15, 21].map((h, k) => <View key={h} style={{ width: 6, height: h, borderRadius: 2, backgroundColor: gps.level > k ? tone[gps.tone] : t.hair }} />)}</View>}</View></Card></Press>
      <OverlandCard />
      <Card pad={0} style={{ height: 212 }}><View style={{ height: 209, borderRadius: 19, overflow: 'hidden' }}><CanvasMap resort={resort} view={hasPanorama(resort) ? 'panorama' : 'flat'} interactive={false} compact me={me} people={toPins(friends)} onPress={() => router.navigate('/mapa')} /><View style={{ position: 'absolute', right: 10, bottom: 10 }}><RoundButton icon="layers" label="Otwórz mapę" onPress={() => router.navigate('/mapa')} size={46} /></View></View></Card>
      {friends.length ? <Press onPress={() => router.navigate('/mapa')} accessibilityLabel="Aktywni znajomi"><Card pad={13}><View style={{ gap: 11 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><Icon name="users" color={t.text} size={20} /><T v="h3" style={{ flex: 1 }}>Ekipa na stoku</T><Icon name="right" color={t.soft} size={19} /></View><View style={{ flexDirection: 'row', gap: 16 }}>{friends.slice(0, 5).map((p) => <View key={p.m.userId} style={{ alignItems: 'center', gap: 4 }}><View><Avatar uri={p.m.avatar} name={p.m.name} size={46} ring="#fff" /><View style={{ position: 'absolute', right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: '#fff', backgroundColor: p.active ? t.green : '#8FA6B8' }} /></View><T v="tiny">{p.m.name}</T><T v="tiny" color={t.faint} style={{ marginTop: -4, fontSize: 11 }}>{ago(p.l!.updatedAt)}</T></View>)}</View></View></Card></Press> : !squad.groupId ? <Card><View style={{ gap: 10 }}><T v="h3">Jedziecie razem?</T><T v="small" color={t.soft}>Utwórz ekipę lub dołącz kodem, aby widzieć się na mapie i we wspólnym rankingu.</T><Button title="Ekipy" kind="glass" icon="users" onPress={() => router.push('/ekipy')} /></View></Card> : null}
      {sy.left ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}><Icon name="offline" size={17} color={t.soft} /><T v="small" color={t.soft}>Czeka na synchronizację: {sy.left}</T></View> : null}
    </ScrollView>
    <View style={{ paddingHorizontal: 22, paddingTop: 6, paddingBottom: 14, width: '100%', maxWidth: 620, alignSelf: 'center' }}><Button big busy={ride.busy} title={ride.status === 'idle' ? 'Rozpocznij jazdę' : 'Wróć do jazdy'} onPress={go} iconNode={<View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 15, height: 15, borderRadius: 8, backgroundColor: '#F01823' }} /></View>} /></View>
  </View>;
}
