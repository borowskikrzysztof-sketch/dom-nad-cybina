import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ACHIEVEMENTS } from '@/core/achievements';
import { date, dayKey, km, num, runsWord, seasonLabel, seasonOf, topSpeed } from '@/core/format';
import type { Scope } from '@/data/backend';
import { useQuery } from '@/data/query';
import { useApp } from '@/state/app';
import { Avatar } from '@/ui/Avatar';
import { Empty, Loading, Row, Screen, Segmented, Stat, T, Title } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
export default function Uczestnik() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme(), g = useApp((s) => s.groupId), [k, setK] = useState<'day' | 'season' | 'all'>('season'), sc: Scope = k === 'day' ? { scope: 'day', day: dayKey(Date.now()) } : k === 'season' ? { scope: 'season', season: seasonOf() } : { scope: 'all' };
  const ms = useQuery(g ? `members:${g}` : null, (b) => b.members(g!)), m = ms.data?.find((x) => x.userId === id), q = useQuery(g ? `person:${id}:${k}` : null, (b) => b.people(g!, sc, id)), s = q.data?.find((x) => x.userId === id), ach = useQuery(`ach:${id}`, (b) => b.achievements(id));
  if (ms.data && !m) return <Screen title="Profil"><Empty icon="lock" title="Profil niedostępny" text="Widzisz tylko osoby ze swojej aktywnej ekipy." /></Screen>;
  return <Screen title={m?.name ?? 'Profil'} onRefresh={q.reload}><View style={{ alignItems: 'center', gap: 8 }}><Avatar uri={m?.avatar} name={m?.name} size={120} ring="#fff" /><T v="h1">{m?.name}</T><T v="small" color={t.soft}>{m ? (m.sport === 'ski' ? 'narty' : 'snowboard') : ''}</T></View>
    <Segmented items={[['day', 'Dzisiaj'], ['season', seasonLabel(seasonOf())], ['all', 'Wszystko']]} value={k} onChange={setK} />{q.data ? s ? <><View style={{ flexDirection: 'row', gap: 9 }}><Stat icon="distance" value={km(s.distance)} unit="km" label="Dystans" size={21} /><Stat icon="gauge" value={topSpeed(s.maxSpeed, s.runs)} unit="km/h" label="Maks. prędkość" size={21} /><Stat icon="mountain" value={String(s.runs)} label={runsWord(s.runs)} size={24} /></View><View style={{ flexDirection: 'row', gap: 9 }}><Stat icon="drop" value={num(s.drop, 0)} unit="m" label="W dół" size={21} /><Stat icon="calendar" value={String(s.days)} label="Dni" size={24} /><Stat icon="flag" value={String(s.resorts)} label="Ośrodki" size={24} /></View></> : <Empty icon="skier" title="Brak danych w tym okresie" text="Ta osoba nie jeździła albo ukryła swoje statystyki." /> : q.error ? <T>{q.error}</T> : <Loading />}
    {ach.data && Object.keys(ach.data).length ? <><Title>Osiągnięcia</Title>{ACHIEVEMENTS.filter((a) => ach.data![a.id]).map((a) => <Row key={a.id} icon="medal" title={a.title} sub={date(ach.data![a.id])} />)}</> : null}</Screen>;
}
