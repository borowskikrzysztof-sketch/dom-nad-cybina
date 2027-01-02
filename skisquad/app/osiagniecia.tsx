import { View } from 'react-native';
import { progress } from '@/core/achievements';
import { date, km, num } from '@/core/format';
import { useLocal, useQuery } from '@/data/query';
import { useApp } from '@/state/app';
import { Icon } from '@/ui/icons';
import { Card, Loading, Screen, T } from '@/ui/kit';
import { F, PODIUM, useTheme } from '@/ui/theme';
export default function Osiagniecia() {
  const t = useTheme(), me = useApp((s) => s.backend!.userId), runs = useLocal((s) => s.runs(), []), srv = useQuery(`ach:${me}`, (b) => b.achievements(me)); if (!runs) return <Screen title="Osiągnięcia"><Loading /></Screen>;
  const f = (m: string, v: number) => (m.startsWith('distance') ? `${km(v)} km` : m === 'drop_total' ? `${num(v, 0)} m` : String(Math.round(v)));
  return <Screen title="Osiągnięcia">{progress(runs).map((a) => { const at = srv.data?.[a.id], done = a.done || !!at; return <Card key={a.id}><View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}><View style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? '#FFF1C9' : t.chip }}><Icon name={done ? 'medal' : 'lock'} size={27} color={done ? PODIUM[0] : t.faint} /></View><View style={{ flex: 1, gap: 4 }}><T v="h3">{a.title}</T><T v="small" color={t.soft}>{at ? `Zdobyte ${date(at)}` : a.description}</T>{done ? null : <View style={{ height: 7, borderRadius: 4, backgroundColor: t.hair }}><View style={{ height: 7, borderRadius: 4, width: `${a.ratio * 100}%`, backgroundColor: t.primary }} /></View>}{done ? null : <T v="tiny" color={t.soft} style={{ fontFamily: F.semi }}>{f(a.metric, a.value)} / {f(a.metric, a.threshold)}</T>}</View></View></Card>; })}
    <T v="tiny" color={t.soft} style={{ textAlign: 'center' }}>Nagradzamy wytrwałość, dystans i odkrywanie nowych miejsc. Celowo nie ma osiągnięć za prędkość.</T></Screen>;
}
