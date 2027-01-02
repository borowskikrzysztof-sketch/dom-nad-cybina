import { View } from 'react-native';
import { time } from '../core/format';
import type { Meeting } from '../data/backend';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/icons';
import { T } from '../ui/kit';
import { F } from '../ui/theme';
import type { MapPerson } from './types';
export const Dot = ({ size = 22 }: { size?: number }) => <View style={{ width: size, height: size, borderRadius: size, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: '#0B3A60', shadowOpacity: 0.4, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 }}><View style={{ width: size * 0.64, height: size * 0.64, borderRadius: size, backgroundColor: '#0A5CFF' }} /></View>;
/** Pinezka osoby: avatar w kropli i imię na lodowej etykiecie. Kotwica: dolna krawędź przy lewej stronie. */
export function PersonPin({ p, compact }: { p: MapPerson; compact?: boolean }) {
  const s = compact ? 30 : 42;
  return <View style={{ opacity: p.stale ? 0.6 : 1 }} accessible accessibilityRole="button" accessibilityLabel={`${p.name}${p.label ? `, ${p.label}` : ''}`}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ zIndex: 2, alignItems: 'center' }}><View style={{ width: s, height: s, borderRadius: s, backgroundColor: '#fff', padding: 2.5, shadowColor: '#0B3A60', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 6 }}><Avatar uri={p.avatar} name={p.name} size={s - 5} /></View><View style={{ width: 12, height: 12, backgroundColor: '#fff', transform: [{ rotate: '45deg' }], marginTop: -9, zIndex: -1 }} /></View>
      {compact ? null : <View style={{ marginLeft: -12, marginTop: -8, backgroundColor: 'rgba(246,252,255,0.96)', borderRadius: 99, paddingLeft: 20, paddingRight: 12, paddingVertical: 4, shadowColor: '#0B3A60', shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 4 }}><T style={{ color: '#081C38', fontFamily: F.semi, fontSize: 13.5 }}>{p.name}</T></View>}</View>
    <View style={{ width: s, alignItems: 'center', marginTop: 1 }}><Dot size={compact ? 12 : 16} /></View></View>;
}
export const pinAnchor = (compact?: boolean) => ({ x: (compact ? 30 : 42) / 2, y: compact ? 30 + 3 + 1 + 6 : 42 + 3 + 1 + 8 });
export const MeetPin = ({ m }: { m: Meeting }) => <View style={{ alignItems: 'center' }} accessible accessibilityLabel={`Miejsce spotkania: ${m.label}`}><View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: '#164E75', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1.5, borderColor: '#fff' }}><Icon name="flag" color="#fff" size={14} /><T style={{ color: '#fff', fontSize: 12.5, fontFamily: F.bold }}>{m.at ? time(m.at) : 'Spotkanie'}</T></View><View style={{ width: 2.5, height: 10, backgroundColor: '#164E75' }} /></View>;
export const LiftSign = ({ size = 22 }: { size?: number }) => <View style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: '#17385C', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)' }}><Icon name="lift" color="#fff" size={size * 0.72} /></View>;
