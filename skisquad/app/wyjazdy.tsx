import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { dateRange, dayKey } from '@/core/format';
import { useQuery } from '@/data/query';
import { resortName, RESORTS } from '@/services/resorts';
import { useApp } from '@/state/app';
import { Calendar } from '@/ui/Calendar';
import { Button, Card, Empty, Field, Loading, Press, Row, Screen, Sheet, T, Title, toast } from '@/ui/kit';
import { Icon } from '@/ui/icons';
import { useTheme } from '@/ui/theme';
export default function Wyjazdy() {
  const p = useLocalSearchParams<{ ekipa?: string }>(), t = useTheme(), b = useApp((s) => s.backend)!, act = useApp((s) => s.groupId), only = p.ekipa ?? null, q = useQuery(only ? `trips:${only}` : 'trips-all', (x) => x.trips(only ?? undefined)), gs = useQuery('groups', (x) => x.groups()), today = dayKey(Date.now());
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [res, setRes] = useState<string | null>('bialka'), [from, setFrom] = useState<string | null>(null), [to, setTo] = useState<string | null>(null), [grp, setGrp] = useState<string | null>(null), g = grp ?? only ?? act;
  const day = (d: string) => { if (!from || to || d < from) { setFrom(d); setTo(null); } else setTo(d); }, L = q.data ?? [], now = L.filter((x) => x.startsOn <= today && x.endsOn >= today), next = L.filter((x) => x.startsOn > today).reverse(), past = L.filter((x) => x.endsOn < today);
  const sec = (h: string, l: typeof L) => (l.length ? <View key={h} style={{ gap: 10 }}><Title onPhoto={l[0].id === (now[0] ?? next[0] ?? past[0]).id}>{h}</Title>{l.map((x) => <Row key={x.id} icon="luggage" title={x.name} sub={`${dateRange(x.startsOn, x.endsOn)} · ${resortName(x.resortId)}`} onPress={() => router.push(`/wyjazd/${x.id}`)} />)}</View> : null);
  return <Screen title="Wyjazdy" onRefresh={q.reload}>{q.data ? L.length ? <>{sec('Trwa teraz', now)}{sec('Nadchodzące', next)}{sec('Historia', past)}</> : <Empty icon="luggage" title="Brak wyjazdów" text="Dodaj wyjazd, aby mieć wspólny ranking, zdjęcia i wydatki." /> : q.error ? <T>{q.error}</T> : <Loading />}
    <Button title="Nowy wyjazd" icon="plus" onPress={() => (gs.data?.length ? setOpen(true) : (toast('Najpierw utwórz ekipę', 'error'), router.push('/ekipy')))} />
    <Sheet open={open} onClose={() => setOpen(false)} title="Nowy wyjazd"><Field label="Nazwa" value={name} onChangeText={setName} placeholder="np. Białka Tatrzańska 2026" maxLength={80} />
      {(gs.data?.length ?? 0) > 1 ? <><T v="small" color={t.soft}>Ekipa</T><Chips items={gs.data!.map((x) => [x.id, x.name])} value={g} onChange={setGrp} /></> : null}<T v="small" color={t.soft}>Ośrodek</T><Chips items={RESORTS.map((r) => [r.id, r.name] as [string, string])} value={res} onChange={(r) => { setRes(r); if (!name) setName(`${resortName(r)} ${new Date().getFullYear()}`); }} />
      <T v="small" color={t.soft}>Termin{from ? `: ${dateRange(from, to ?? from)}` : ' – dotknij dnia przyjazdu, potem wyjazdu'}</T><Card pad={10}><Calendar from={from} to={to} onDay={day} /></Card>
      <Button title="Utwórz wyjazd" icon="check" disabled={!name.trim() || !from || !g} onPress={async () => { const id = await b.createTrip({ groupId: g!, name: name.trim(), resortId: res, startsOn: from!, endsOn: to ?? from! }); await q.reload(); setOpen(false); setName(''); setFrom(null); setTo(null); router.push(`/wyjazd/${id}`); }} /></Sheet></Screen>;
}
function Chips({ items, value, onChange }: { items: [string, string][]; value: string | null; onChange: (k: string) => void }) { const t = useTheme(); return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{items.map(([k, l]) => { const on = k === value; return <Press key={k} onPress={() => onChange(k)} accessibilityLabel={l}><View style={{ flexDirection: 'row', gap: 6, minHeight: 42, alignItems: 'center', paddingHorizontal: 14, borderRadius: 99, backgroundColor: on ? t.primary : t.chip }}>{on ? <Icon name="check" size={15} color="#fff" /> : null}<T v="small" color={on ? '#fff' : t.text}>{l}</T></View></Press>; })}</View>; }
