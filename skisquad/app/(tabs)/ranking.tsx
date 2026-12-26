import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { addDays, date, dayKey, km, num, seasonLabel, seasonOf } from '@/core/format';
import type { RankRow, Scope } from '@/data/backend';
import { useQuery } from '@/data/query';
import { pickGroup, useApp } from '@/state/app';
import { Avatar } from '@/ui/Avatar';
import { Calendar } from '@/ui/Calendar';
import { useNotices } from '@/ui/hooks';
import { Icon, type IconName } from '@/ui/icons';
import { Backdrop, Brand, Button, Card, Empty, haptic, Loading, Row, Segmented, Sheet, T } from '@/ui/kit';
import { F, PODIUM, useTheme } from '@/ui/theme';

type Tab = 'day' | 'trip' | 'season';
export default function RankingScreen() {
  const t = useTheme(), i = useSafeAreaInsets(), g = useApp((s) => s.groupId), n = useNotices(), today = dayKey(Date.now()), [tab, setTab] = useState<Tab>('day'), [day, setDay] = useState(today), [season, setSeason] = useState<number | 'all'>(seasonOf()), [trip, setTrip] = useState<string | null>(null), [sheet, setSheet] = useState(false), [ref, setRef] = useState(false);
  const groups = useQuery('groups', (b) => b.groups()), trips = useQuery(g ? `trips:${g}` : null, (b) => b.trips(g!)), cur = trips.data?.find((x) => x.id === trip) ?? trips.data?.find((x) => x.startsOn <= today && x.endsOn >= today) ?? trips.data?.filter((x) => x.startsOn <= today)[0] ?? trips.data?.[0];
  const scope: Scope | null = tab === 'day' ? { scope: 'day', day } : tab === 'trip' ? (cur ? { scope: 'trip', tripId: cur.id } : null) : season === 'all' ? { scope: 'all' } : { scope: 'season', season };
  const q = useQuery(g && scope ? `rank:${g}:${JSON.stringify(scope)}` : null, (b) => b.ranking(g!, scope!)), label = tab === 'day' ? (day === today ? `Dzisiaj, ${date(day, false)}` : day === addDays(today, -1) ? 'Wczoraj' : date(day)) : tab === 'trip' ? cur?.name ?? 'Brak wyjazdu' : season === 'all' ? 'Wszystkie sezony' : `Sezon ${seasonLabel(season)}`;
  return <View style={{ flex: 1 }}><Backdrop height={i.top + 300} /><View style={{ paddingTop: i.top }}><Brand unread={n.unread} /></View>
    <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor="#fff" refreshing={ref} onRefresh={async () => { setRef(true); await q.reload(); setRef(false); }} />} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 20, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 54 }}><Text accessibilityRole="header" style={{ fontFamily: F.serif, color: '#fff', fontSize: 28, textShadowColor: 'rgba(8,28,56,0.45)', textShadowRadius: 10 }}>Ranking ekipy</Text><Icon name="trophy" color="#FFC933" size={25} fill="#FFC933" /></View>
      <Segmented<Tab> items={[['day', 'Dzisiaj'], ['trip', 'Wyjazd'], ['season', 'Sezon']]} value={tab} onChange={(k) => { setTab(k); if (k === 'day') setDay(today); }} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Zakres: ${label}. Zmień`} onPress={() => { haptic(); setSheet(true); }} style={{ flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 7, minHeight: 36 }}><Icon name="calendar" size={17} color={t.text} /><T style={{ fontFamily: F.semi, fontSize: 14.5 }}>{label}</T><Icon name="down" size={17} color={t.text} /></Pressable>
      {!g ? <Empty icon="users" title="Ranking działa w ekipie" text="Utwórz prywatną ekipę albo dołącz kodem od znajomych." action={<Button title="Ekipy" icon="users" onPress={() => router.push('/ekipy')} />} /> : !scope ? <Empty icon="luggage" title="Brak wyjazdu" text="Dodaj wyjazd, aby mieć jego osobny ranking." action={<Button title="Wyjazdy" onPress={() => router.push('/wyjazdy')} />} /> : q.data ? <>
        <Board icon="gauge" title="Największa prędkość" rows={q.data.speed} fmt={num} unit="km/h" /><Board icon="distance" title="Najwięcej kilometrów" rows={q.data.distance} fmt={km} unit="km" />
        {q.error ? <T v="small" color={t.amber} style={{ textAlign: 'center' }}>Brak połączenia – ostatnio pobrany ranking</T> : null}<T v="tiny" color={t.soft} style={{ textAlign: 'center', lineHeight: 17, paddingHorizontal: 12 }}>Liczą się tylko zjazdy zweryfikowane z zapisu GPS. Wyciągi, dojazdy i błędne odczyty są pomijane. Jedźcie w swoim tempie.</T></> : q.error ? <Empty icon="offline" title="Nie udało się pobrać rankingu" text={q.error} action={<Button title="Spróbuj ponownie" kind="glass" icon="refresh" onPress={q.reload} />} /> : <Loading />}
    </ScrollView>
    <Sheet open={sheet} onClose={() => setSheet(false)} title="Zakres rankingu">
      {tab === 'day' ? <Calendar from={day} max={today} onDay={(d) => { setDay(d); setSheet(false); }} /> : tab === 'trip' ? (trips.data ?? []).map((x) => <Row key={x.id} icon="luggage" title={x.name} sub={date(x.startsOn)} onPress={() => { setTrip(x.id); setSheet(false); }} right={x.id === cur?.id ? <Icon name="check" color={t.primary} /> : undefined} />) : <>{[0, 1, 2, 3].map((k) => seasonOf() - k).map((s) => <Row key={s} icon="flake" title={`Sezon ${seasonLabel(s)}`} onPress={() => { setSeason(s); setSheet(false); }} right={s === season ? <Icon name="check" color={t.primary} /> : undefined} />)}<Row icon="trophy" title="Wszystkie sezony" onPress={() => { setSeason('all'); setSheet(false); }} right={season === 'all' ? <Icon name="check" color={t.primary} /> : undefined} /></>}
      {(groups.data?.length ?? 0) > 1 ? <><T v="h3">Ekipa</T>{groups.data!.map((x) => <Row key={x.id} icon="users" title={x.name} onPress={() => { pickGroup(x.id); setTrip(null); setSheet(false); }} right={x.id === g ? <Icon name="check" color={t.primary} /> : undefined} />)}</> : null}</Sheet>
  </View>;
}
function Board({ icon, title, rows, fmt, unit }: { icon: IconName; title: string; rows: RankRow[]; fmt: (v: number) => string; unit: string }) {
  const t = useTheme(), me = useApp((s) => s.backend?.userId);
  return <Card pad={0}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, height: 44 }}><Icon name={icon} color={t.text} size={21} /><T v="h3">{title}</T></View><View style={{ paddingHorizontal: 9, paddingBottom: 9, gap: 5 }}>
    {rows.length ? rows.map((r) => <Pressable key={r.userId} accessibilityRole="button" accessibilityLabel={`Miejsce ${r.place}, ${r.name}, ${fmt(r.value)} ${unit}`} onPress={() => { haptic(); router.push(`/uczestnik/${r.userId}`); }}>
      <LinearGradient colors={r.userId === me ? t.me : t.dark ? ['rgba(198,233,250,0.09)', 'rgba(198,233,250,0.05)'] : ['rgba(255,255,255,0.85)', 'rgba(240,249,254,0.75)']} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 13, paddingLeft: 7, paddingRight: 13, borderWidth: 1, borderColor: r.userId === me ? 'rgba(242,169,0,0.45)' : t.border }}>
        <Place n={r.place} /><Avatar uri={r.avatar} name={r.name} size={36} ring={r.place <= 3 ? PODIUM[r.place - 1] : '#fff'} /><View style={{ flex: 1 }}><T numberOfLines={1} style={{ fontFamily: r.userId === me ? F.bold : F.semi, fontSize: 16 }}>{r.name}</T>{r.manual ? <T v="tiny" color={t.soft} style={{ fontSize: 11 }}>poprawione ręcznie</T> : null}</View>
        <T style={{ fontFamily: F.bold, fontSize: 17, fontVariant: ['tabular-nums'] }}>{fmt(r.value)} <T style={{ fontSize: 13.5, fontFamily: F.semi }}>{unit}</T></T></LinearGradient></Pressable>) : <T v="small" color={t.soft} style={{ padding: 12, textAlign: 'center' }}>Brak zweryfikowanych zjazdów w tym okresie.</T>}</View></Card>;
}
function Place({ n }: { n: number }) {
  const t = useTheme();
  if (n === 1) return <View style={{ width: 32, alignItems: 'center' }}><Icon name="crown" size={27} color={PODIUM[0]} fill="#FFCC33" stroke={1.8} /></View>;
  return <View style={{ width: 32, alignItems: 'center' }}><View style={{ width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: n <= 3 ? PODIUM[n - 1] : t.chip, borderWidth: n <= 3 ? 2 : 0, borderColor: 'rgba(255,255,255,0.65)' }}><T style={{ fontFamily: F.black, fontSize: 13.5, color: n <= 3 ? '#fff' : t.text }}>{n}</T></View></View>;
}
