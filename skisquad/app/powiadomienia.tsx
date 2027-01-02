import { router } from 'expo-router';
import { useEffect } from 'react';
import { ago } from '@/core/format';
import { useApp } from '@/state/app';
import { useNotices } from '@/ui/hooks';
import { Icon, type IconName } from '@/ui/icons';
import { Empty, Loading, Row, Screen, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
const IC: Record<string, IconName> = { meeting_point: 'flag', expense: 'receipt', achievement: 'trophy', member_joined: 'adduser', trip_created: 'luggage', trip: 'luggage', member: 'adduser' };
export default function P() {
  const t = useTheme(), q = useNotices(), b = useApp((s) => s.backend); useEffect(() => { if (q.unread) { const x = setTimeout(() => b?.markRead().then(q.reload).catch(() => {}), 2500); return () => clearTimeout(x); } }, [q.unread]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (d: Record<string, any>, type: string) => (type === 'achievement' ? router.push('/osiagniecia') : type === 'meeting_point' ? router.navigate('/mapa') : d.trip_id ? router.push(`/wyjazd/${d.trip_id}`) : d.group_id ? router.push(`/ekipa/${d.group_id}`) : undefined);
  return <Screen title="Powiadomienia" onRefresh={q.reload}>{q.data ? q.data.length ? q.data.map((n) => <Row key={n.id} icon={IC[n.type] ?? 'bell'} title={n.title} sub={`${n.body}\n${ago(n.createdAt)}`} onPress={() => go(n.data, n.type)} right={n.readAt ? undefined : <Icon name="bell" size={18} color={t.primary} fill={t.primary} />} />) : <Empty icon="bell" title="Cisza na stoku" text="Tu zobaczysz spotkania, wydatki, nowych członków ekipy i osiągnięcia." /> : q.error ? <T>{q.error}</T> : <Loading />}</Screen>;
}
