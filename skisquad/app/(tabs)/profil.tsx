import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { aggregate, progress } from '@/core/achievements';
import { km, num, runsWord, seasonLabel, seasonOf, seasonRange, speed, topSpeed } from '@/core/format';
import { useLocal } from '@/data/query';
import { useApp } from '@/state/app';
import { Avatar } from '@/ui/Avatar';
import { useNotices } from '@/ui/hooks';
import { Backdrop, Brand, Card, Press, Row, Stat, T } from '@/ui/kit';
import { Icon } from '@/ui/icons';
import { F, useTheme } from '@/ui/theme';
const LEVEL = { beginner: 'początkujący', intermediate: 'średnio zaawansowany', advanced: 'zaawansowany', expert: 'ekspert' } as const;
export default function Profil() {
  const t = useTheme(), i = useSafeAreaInsets(), p = useApp((s) => s.profile), n = useNotices(), all = useLocal((s) => s.runs(), []) ?? [], [a, b] = seasonRange(seasonOf()), s = aggregate(all.filter((r) => r.start >= a && r.start < b)), tot = aggregate(all), done = progress(all).filter((x) => x.done).length;
  const best = all.filter((r) => !r.hidden && r.verified !== false), long = Math.max(0, ...best.map((r) => r.distance)), drop = Math.max(0, ...best.map((r) => r.drop));
  return <View style={{ flex: 1 }}><Backdrop height={i.top + 330} /><View style={{ paddingTop: i.top }}><Brand unread={n.unread} /></View>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 11, paddingBottom: 22, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 8 }}><View style={{ width: 138 }}><View style={{ borderRadius: 70, shadowColor: '#0B3A60', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, backgroundColor: '#fff' }}><Avatar uri={p?.avatar} name={p?.name} size={138} ring="#fff" /></View><Press onPress={() => router.push('/profil-edycja')} accessibilityLabel="Edytuj profil" style={{ position: 'absolute', right: 0, bottom: 2 }}><View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name="pencil" color="#081C38" size={20} /></View></Press></View>
        <T v="h1" numberOfLines={1}>{p?.name ?? '…'}</T><T v="small" color={t.soft}>{p ? `${p.nickname ? `„${p.nickname}” · ` : ''}${p.sport === 'ski' ? 'narty' : 'snowboard'} · poziom: ${LEVEL[p.level]}` : ''}</T></View>
      <View style={{ flexDirection: 'row', gap: 9 }}><Stat top={`Sezon ${seasonLabel(seasonOf())}`} value={km(s.distance)} unit="km" label="Dystans" size={21} /><Stat top="Maks. prędkość" value={topSpeed(s.maxSpeed, s.runs)} unit="km/h" label="W sezonie" size={21} /><Stat top="Zjazdy" value={String(s.runs)} label={`${s.days} ${s.days === 1 ? 'dzień' : 'dni'} na stoku`} size={24} /></View>
      <Row icon="luggage" title="Wyjazdy" onPress={() => router.push('/wyjazdy')} /><Row icon="trophy" title="Osiągnięcia" badge={done} onPress={() => router.push('/osiagniecia')} /><Row icon="history" title="Historia zjazdów" onPress={() => router.push('/historia')} /><Row icon="users" title="Ekipy" onPress={() => router.push('/ekipy')} /><Row icon="ticket" title="Portfel skipassów" onPress={() => router.push('/skipassy')} /><Row icon="share" title="Podsumowania" sub="Dzień, wyjazd i sezon do udostępnienia" onPress={() => router.push('/podsumowanie')} /><Row icon="settings" title="Ustawienia" onPress={() => router.push('/ustawienia')} />
      <Card><T v="h3">Rekordy osobiste</T><View style={{ marginTop: 10, gap: 9 }}>{([['Prędkość maksymalna zjazdu', `${speed(tot.maxSpeed)} km/h`], ['Najdłuższy zjazd', `${km(long, 2)} km`], ['Największe przewyższenie zjazdu', `${num(drop, 0)} m`], ['Łączny dystans', `${km(tot.distance)} km · ${tot.runs} ${runsWord(tot.runs)}`], ['Odwiedzone ośrodki', String(tot.resorts)]] as const).map(([x, y]) => <View key={x} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T v="small" color={t.soft} style={{ flexShrink: 1 }}>{x}</T><T style={{ fontFamily: F.bold, fontSize: 14.5 }}>{y}</T></View>)}</View></Card>
    </ScrollView></View>;
}
