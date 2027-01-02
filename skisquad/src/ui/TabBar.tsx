import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRide } from '../tracking/recorder';
import { Icon, type IconName } from './icons';
import { haptic, Pulse, T } from './kit';
import { F, useTheme } from './theme';
const TABS: Record<string, [string, IconName]> = { index: ['Start', 'home'], mapa: ['Mapa', 'pin'], jazda: ['Jazda', 'skier'], ranking: ['Ranking', 'trophy'], profil: ['Profil', 'user'] };
export const TAB_H = 66;
export function TabBar({ state, emitter, navigateToTab }: Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]) {
  const t = useTheme(), i = useSafeAreaInsets(), rec = useRide((s) => s.status !== 'idle');
  return <LinearGradient colors={[t.tab, t.dark ? '#061627' : '#F7FCFF']} style={{ flexDirection: 'row', height: TAB_H + i.bottom, paddingBottom: i.bottom, borderTopWidth: 1, borderTopColor: t.border, shadowColor: t.shadow, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 12 }}>
    {state.routes.filter((r) => TABS[r.name]).map((r) => { const on = state.routes[state.index].key === r.key, [l, ic] = TABS[r.name], c = on ? t.primary : t.text;
      return <Pressable key={r.key} accessibilityRole="tab" accessibilityLabel={l} accessibilityState={{ selected: on }} onPress={() => { haptic(); const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true }); if (!on && !e.defaultPrevented) navigateToTab(r.key); }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <Icon name={ic} size={25} color={c} stroke={on ? 2.2 : 1.8} fill={on && ic !== 'skier' ? c : undefined} />{on && ic === 'pin' ? <View style={{ position: 'absolute', top: 18, width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' }} /> : null}
        <T style={{ color: c, fontSize: 12.5, fontFamily: on ? F.bold : F.medium }} maxFontSizeMultiplier={1.1}>{l}</T>{r.name === 'jazda' && rec ? <View style={{ position: 'absolute', top: 7, right: '26%' }}><Pulse color={t.red} size={9} /></View> : null}</Pressable>; })}
  </LinearGradient>;
}
