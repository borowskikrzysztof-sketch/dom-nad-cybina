import { ScrollView, View } from 'react-native';
import { DAYS, num, parseDay, time } from '@/core/format';
import { useQuery } from '@/data/query';
import { resortById, RESORTS } from '@/services/resorts';
import { getWeather, WMO } from '@/services/weather';
import { useApp } from '@/state/app';
import { Icon } from '@/ui/icons';
import { Card, Empty, Loading, Screen, Stat, T, Title } from '@/ui/kit';
import { F, useTheme } from '@/ui/theme';
export default function Pogoda() {
  const t = useTheme(), id = useApp((s) => s.resortId), store = useApp((s) => s.store), demo = useApp((s) => s.backend?.mode === 'demo'), r = resortById(id) ?? RESORTS[0], q = useQuery(`w:${id}`, () => getWeather(r, store, demo)), w = q.data, warn = w && (w.now.gust >= 60 ? 'Silny wiatr: wyciągi mogą być zatrzymane.' : w.now.feels <= -20 ? 'Odczuwalnie bardzo zimno: chroń twarz i dłonie.' : null);
  return <Screen title={`Pogoda: ${r.name}`} onRefresh={q.reload}>{w ? <>
    <Card pad={18}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}><Icon name={WMO(w.now.code).icon} size={62} color={t.primary} stroke={1.5} /><View style={{ flex: 1 }}><T style={{ fontFamily: F.black, fontSize: 44, letterSpacing: -2 }}>{num(w.now.temp, 0)}°C</T><T color={t.soft}>{WMO(w.now.code).label}, odczuwalna {num(w.now.feels, 0)}°C</T><T v="tiny" color={t.faint}>na wysokości {w.elevation} m · {time(w.at)}{w.stale ? ' · dane z pamięci' : ''}</T></View></View></Card>
    {warn ? <Card><View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Icon name="warn" color={t.amber} /><T style={{ flex: 1 }}>{warn}</T></View></Card> : null}
    <View style={{ flexDirection: 'row', gap: 9 }}><Stat icon="wind" value={num(w.now.wind, 0)} unit="km/h" label={`porywy ${num(w.now.gust, 0)}`} /><Stat icon="snow" value={num(w.days[0]?.snow ?? 0, 0)} unit="cm" label="Opad dziś" /><Stat icon="flake" value={w.snowDepth != null ? num(w.snowDepth * 100, 0) : '–'} unit="cm" label="Śnieg (model)" /></View>
    <Title>Najbliższe godziny</Title><Card pad={10}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 18, paddingHorizontal: 6 }}>{w.hours.map((h) => <View key={h.t} style={{ alignItems: 'center', gap: 5 }}><T v="tiny" color={t.soft}>{time(h.t)}</T><Icon name={WMO(h.code).icon} color={t.text} size={23} /><T style={{ fontFamily: F.bold }}>{num(h.temp, 0)}°</T><T v="tiny" color={t.soft}>{num(h.wind, 0)} km/h</T></View>)}</ScrollView></Card>
    <Title>Prognoza</Title><Card><View style={{ gap: 13 }}>{w.days.map((d, i) => <View key={d.day} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T style={{ width: 58, fontFamily: F.semi }}>{i ? DAYS[parseDay(d.day).getDay()] : 'dziś'}</T><Icon name={WMO(d.code).icon} color={t.text} size={22} /><T v="small" color={t.soft} style={{ flex: 1 }}>{d.snow >= 0.5 ? `śnieg ${num(d.snow, 0)} cm` : ''}</T><T v="small" color={t.soft}>{num(d.wind, 0)} km/h</T><T style={{ fontFamily: F.bold, width: 82, textAlign: 'right' }}>{num(d.min, 0)}° / {num(d.max, 0)}°</T></View>)}</View></Card>
    <T v="tiny" color={t.faint}>{demo ? 'Dane przykładowe trybu demo.' : 'Źródło: Open-Meteo.com (CC BY 4.0).'} Wysokość śniegu pochodzi z modelu pogodowego. Warunki i otwarcie tras sprawdź na stronie ośrodka – nie ma ogólnodostępnego, wiarygodnego źródła tych danych.</T></> : q.error ? <Empty icon="offline" title="Brak prognozy" text="Nie udało się pobrać pogody. Sprawdź internet i spróbuj za chwilę." /> : <Loading />}</Screen>;
}
