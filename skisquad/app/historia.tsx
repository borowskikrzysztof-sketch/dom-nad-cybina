import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { aggregate } from '@/core/achievements';
import { DAYS, date, dayKey, dur, km, num, parseDay, runsWord, speed, time } from '@/core/format';
import type { Run } from '@/core/types';
import { useLocal } from '@/data/query';
import { resortName } from '@/services/resorts';
import { useApp } from '@/state/app';
import { importGpx } from '@/tracking/recorder';
import { Bars } from '@/ui/charts';
import { Icon } from '@/ui/icons';
import { Button, Card, Empty, Loading, Press, Screen, Sheet, T, Title, toast } from '@/ui/kit';
import { F, useTheme } from '@/ui/theme';
export function RunLine({ r, n }: { r: Run; n?: number }) {
  const t = useTheme(), bad = r.verified === false;
  return <Press onPress={() => router.push(`/zjazd/${r.id}`)} accessibilityLabel={`Zjazd o ${time(r.start)}`}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 52, borderRadius: 14, paddingHorizontal: 12, backgroundColor: t.dark ? 'rgba(198,233,250,0.07)' : 'rgba(255,255,255,0.75)' }}><View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: t.chip, alignItems: 'center', justifyContent: 'center' }}>{n ? <T v="small" color={t.primary} style={{ fontFamily: F.bold }}>{n}</T> : <Icon name="skier" size={17} color={t.primary} />}</View><View style={{ flex: 1 }}><T style={{ fontFamily: F.semi }}>{time(r.start)} · {dur(r.duration)}</T><T v="tiny" color={bad ? t.amber : t.soft}>{km(r.distance, 2)} km · {num(r.drop, 0)} m w dół{r.manual ? ' · ręcznie' : ''}{bad ? ' · poza rankingiem' : r.verified == null ? ' · oczekuje na weryfikację' : ''}</T></View><T style={{ fontFamily: F.bold }}>{r.maxSpeed ? <>{speed(r.maxSpeed)} <T v="tiny">km/h</T></> : '–'}</T><Icon name="right" size={18} color={t.faint} /></View></Press>;
}
/** Tylko wersja internetowa: natywna aplikacja sama nagrywa przy zablokowanym ekranie. */
function ImportGpx() {
  const t = useTheme(), [help, setHelp] = useState(false); if (Platform.OS !== 'web') return null;
  const pick = () => new Promise<void>((ok, no) => { const i = document.createElement('input'); i.type = 'file'; i.oncancel = () => ok(); i.onchange = () => { const f = i.files?.[0]; if (!f) return ok(); if (f.size > 40e6) return no(new Error('Plik jest za duży')); f.text().then(importGpx).then((r) => { toast(r.runs ? `Dodano zjazdy: ${r.runs}` : 'Dodano ślad, ale nie ma w nim zjazdów'); router.push(`/sesja/${r.id}`); ok(); }, no); }; i.click(); });
  return <><Card><View style={{ gap: 9 }}><T v="h3">Nagranie z zablokowanego ekranu</T><T v="small" color={t.soft} style={{ lineHeight: 19 }}>Zjazdy z telefonu w kieszeni trafią do historii i rankingu.</T><Button title="Ustaw nagrywanie w tle" icon="lock" onPress={() => router.push('/nagrywanie')} /><Button kind="glass" icon="share" title="Wczytaj plik GPX" onPress={pick} /><Press onPress={() => setHelp(true)} accessibilityLabel="Jak to zrobić?"><T color={t.primary} style={{ fontFamily: F.semi, textAlign: 'center', padding: 8 }}>Jak to zrobić?</T></Press></View></Card>
    <Sheet open={help} onClose={() => setHelp(false)} title="Nagrywanie w kieszeni">{['1. Zainstaluj z App Store dowolną aplikację, która nagrywa ślad GPS w tle i eksportuje GPX, np. Open GPX Tracker.', '2. Przed jazdą włącz w niej nagrywanie i zablokuj telefon.', '3. Po jeździe wyeksportuj ślad jako GPX i zapisz w aplikacji Pliki.', '4. Tutaj naciśnij „Wczytaj plik GPX”. Wyciągi i postoje rozpoznamy sami.', 'Nie nagrywaj tych samych godzin także w SkiSquad – zjazdy policzą się tylko raz.'].map((x) => <T key={x} style={{ lineHeight: 22 }}>{x}</T>)}</Sheet></>;
}
export default function Historia() {
  const t = useTheme(), runs = useLocal((s) => s.runs(), []), ss = useLocal((s) => s.sessions(), []), rev = useApp((s) => s.rev), [max, setMax] = useState(3), [all, setAll] = useState(false); void rev; // dni dokładamy partiami: cały sezon to setki wierszy
  if (!runs || !ss) return <Screen title="Historia zjazdów"><Loading /></Screen>;
  // ślad bez zjazdów (powrót, hotel przy stoku, krótka próba) nie zaśmieca historii
  const ran = new Set(runs.map((r) => r.sessionId)), done = ss.filter((s) => s.status === 'finished'), empty = done.filter((s) => !ran.has(s.id)).length, fin = done.filter((s) => all || ran.has(s.id)), days = [...new Set(fin.map((s) => dayKey(s.startedAt)))].sort().reverse();
  return <Screen title="Historia zjazdów"><ImportGpx />{days.length ? <><Card><View style={{ gap: 8 }}><T v="h3">Kilometry w ostatnich dniach</T><Bars unit="km" data={days.slice(0, 7).reverse().map((d) => ({ label: `${parseDay(d).getDate()}.${parseDay(d).getMonth() + 1}`, value: runs.filter((r) => dayKey(r.start) === d && !r.hidden).reduce((a, r) => a + r.distance, 0) / 1000 }))} /></View></Card>
    {days.slice(0, max).map((d) => { const S = fin.filter((s) => dayKey(s.startedAt) === d), R = runs.filter((r) => dayKey(r.start) === d), a = aggregate(R); return <View key={d} style={{ gap: 9 }}><Title right={<Press onPress={() => router.push({ pathname: '/podsumowanie', params: { dzien: d } })} accessibilityLabel="Podsumowanie dnia"><View style={{ padding: 6 }}><Icon name="share" color={t.primary} size={20} /></View></Press>}>{DAYS[parseDay(d).getDay()]} {date(d)}</Title>
      <T v="small" color={t.soft} style={{ marginTop: -6 }}>{a.runs} {runsWord(a.runs)} · {km(a.distance)} km · maks. {speed(a.maxSpeed)} km/h</T>
      {S.map((s) => <Card key={s.id} pad={10}><View style={{ gap: 6 }}><Press onPress={() => router.push(`/sesja/${s.id}`)} accessibilityLabel={`Sesja ${resortName(s.resortId)}`}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, padding: 5, minHeight: 40 }}><Icon name="route" color={t.text} size={20} /><T v="h3" style={{ flex: 1 }}>{resortName(s.resortId)}</T><T v="small" color={t.soft}>{time(s.startedAt)}–{time(s.endedAt ?? s.startedAt)}</T>{s.synced ? null : <Icon name="offline" size={16} color={t.amber} />}<Icon name="right" size={18} color={t.faint} /></View></Press>{R.filter((r) => r.sessionId === s.id).map((r, i, l) => <RunLine key={r.id} r={r} n={l.length - i} />)}</View></Card>)}</View>; })}{days.length > max ? <Button kind="glass" title="Pokaż starsze dni" onPress={() => setMax(max + 5)} /> : null}</>
    : <Empty icon="skier" title="Jeszcze bez zjazdów" text="Rozpocznij jazdę na ekranie Start. Każdy zjazd zapisze się tutaj osobno." />}{empty ? <Button kind="ghost" title={all ? 'Ukryj nagrania bez zjazdów' : `Pokaż nagrania bez zjazdów (${empty})`} onPress={() => setAll(!all)} /> : null}</Screen>;
}
