import { useState } from 'react';
import { View } from 'react-native';
import { analyze } from '@/core/engine';
import { filterPoints } from '@/core/filter';
import { dur, km, num, speed } from '@/core/format';
import { simulateDay } from '@/core/simulator';
import { resortById, RESORTS } from '@/services/resorts';
import { useApp } from '@/state/app';
import { ACTIVITY_LABEL } from '@/tracking/recorder';
import { CanvasMap } from '@/map/CanvasMap';
import { Button, Card, Row, Screen, Stat, T, Title, Toggle } from '@/ui/kit';
import { F, useTheme } from '@/ui/theme';
type Opt = { noise: boolean; spikes: boolean; dropouts: boolean; car: boolean; baro: boolean };
type Res = { ms: number; n: number; kept: number; truth: ReturnType<typeof simulateDay>['truth']; a: ReturnType<typeof analyze>; hit: number; tr: { lat: number; lon: number; alt: number | null; v: number }[] };
/** Laboratorium: znana prawda → zaszumiony GPS → prawdziwy algorytm → porównanie. */
export default function Symulator() {
  const t = useTheme(), id = useApp((s) => s.resortId), r = resortById(id) ?? RESORTS[0], [o, setO] = useState<Opt>({ noise: true, spikes: true, dropouts: false, car: true, baro: true }), [res, setRes] = useState<Res | null>(null);
  const run = async () => { await new Promise((f) => setTimeout(f, 30)); const s = simulateDay(r, Date.now() - 4 * 3600_000, 6, { seed: Math.floor(Math.random() * 1e6), noise: o.noise ? 4 : 0.5, spikes: o.spikes, dropouts: o.dropouts, car: o.car, baro: o.baro }), t0 = Date.now(), p = filterPoints(s.points), a = analyze(p, r), ms = Date.now() - t0; let ok = 0, all = 0; for (const x of s.truth) for (let k = x.start; k < x.end; k += 5000) { all++; if (a.segments.find((g) => k >= g.start && k < g.end)?.type === x.type) ok++; } setRes({ ms, n: s.points.length, kept: p.length, truth: s.truth, a, hit: ok / all, tr: p.filter((_, i) => i % 6 === 0).map((q) => ({ lat: q.lat, lon: q.lon, alt: q.alt, v: q.spd ?? 0 })) }); };
  const sum = (T: Res['truth'], k: string) => T.filter((x) => x.type === k).reduce((a, x) => a + x.distance, 0), sw = (k: keyof Opt, l: string, s: string) => <Row title={l} sub={s} right={<Toggle label={l} on={o[k]} onChange={(v) => setO({ ...o, [k]: v })} />} />;
  return <Screen title="Laboratorium GPS"><T color="#fff" style={{ textShadowColor: 'rgba(8,28,56,.6)', textShadowRadius: 6 }}>Symulowany dzień: {r.name}. Wyniki nie trafiają do historii.</T>{sw('noise', 'Szum GPS', 'Typowy błąd kilku metrów')}{sw('spikes', 'Skoki pozycji', 'Fałszywe odczyty o setki metrów')}{sw('dropouts', 'Zaniki sygnału', 'Luki w pomiarach')}{sw('car', 'Dojazd samochodem', 'Nie może zostać uznany za zjazd')}{sw('baro', 'Barometr', 'Telefon z czujnikiem ciśnienia')}<Button title="Uruchom symulację" icon="flask" onPress={run} />
    {res ? <><View style={{ flexDirection: 'row', gap: 9 }}><Stat top="Zjazdy" value={`${res.a.runs.length}/${res.truth.filter((x) => x.type === 'run').length}`} label="wykryte / prawdziwe" size={24} /><Stat top="Dystans" value={km(res.a.totals.runDistance)} unit="km" label={`prawda ${km(sum(res.truth, 'run'))}`} size={21} /><Stat top="Zgodność" value={num(res.hit * 100, 0)} unit="%" label="czasu" size={21} /></View><Card pad={0}><View style={{ height: 240, borderRadius: 19, overflow: 'hidden' }}><CanvasMap resort={r} view="flat" track={res.tr} compact /></View></Card><T v="small" color={t.soft}>{res.n} pomiarów, odrzucono {res.n - res.kept}. Analiza: {res.ms} ms. Maks. zweryfikowana prędkość: {speed(res.a.totals.maxSpeed)} km/h.</T>
      <Title>Rozpoznane odcinki</Title><Card><View style={{ gap: 8 }}>{res.a.segments.map((g) => <View key={g.start} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T style={{ fontFamily: g.type === 'run' ? F.bold : F.medium }}>{ACTIVITY_LABEL[g.type]}</T><T v="small" color={t.soft}>{dur((g.end - g.start) / 1000)} · pewność {num(g.confidence * 100, 0)}%</T></View>)}</View></Card></> : null}</Screen>;
}
