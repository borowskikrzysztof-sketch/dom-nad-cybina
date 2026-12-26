import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { dayKey, MONTHS_N, parseDay } from '../core/format';
import { Icon } from './icons';
import { haptic, T } from './kit';
import { F, useTheme } from './theme';
/** Kalendarz dnia lub zakresu dat; kropka = dzień z zapisaną aktywnością. */
export function Calendar({ from, to, onDay, marked, max }: { from?: string | null; to?: string | null; onDay: (k: string) => void; marked?: Set<string>; max?: string }) {
  const t = useTheme(), [m, setM] = useState(() => { const d = from ? parseDay(from) : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const lead = (m.getDay() + 6) % 7, n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), cells = [...Array(lead).fill(0), ...Array.from({ length: n }, (_, i) => i + 1)], today = dayKey(Date.now());
  while (cells.length % 7) cells.push(0);
  const go = (d: number) => { haptic(); setM(new Date(m.getFullYear(), m.getMonth() + d, 1)); };
  return <View style={{ gap: 6 }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Pressable accessibilityRole="button" accessibilityLabel="Poprzedni miesiąc" hitSlop={10} onPress={() => go(-1)} style={{ padding: 8 }}><Icon name="left" color={t.text} /></Pressable><T v="h3" style={{ flex: 1, textAlign: 'center' }}>{MONTHS_N[m.getMonth()]} {m.getFullYear()}</T><Pressable accessibilityRole="button" accessibilityLabel="Następny miesiąc" hitSlop={10} onPress={() => go(1)} style={{ padding: 8 }}><Icon name="right" color={t.text} /></Pressable></View>
    <View style={{ flexDirection: 'row' }}>{['pn', 'wt', 'śr', 'cz', 'pt', 'so', 'nd'].map((d) => <T key={d} v="tiny" color={t.faint} style={{ flex: 1, textAlign: 'center' }}>{d}</T>)}</View>
    {Array.from({ length: cells.length / 7 }, (_, w) => <View key={w} style={{ flexDirection: 'row' }}>{cells.slice(w * 7, w * 7 + 7).map((d, i) => { if (!d) return <View key={i} style={{ flex: 1 }} />; const k = dayKey(new Date(m.getFullYear(), m.getMonth(), d)), sel = k === from || k === to, mid = !!from && !!to && k > from && k < to, off = !!max && k > max;
      return <Pressable accessibilityRole="button" key={i} disabled={off} accessibilityLabel={k} accessibilityState={{ selected: sel }} onPress={() => { haptic(); onDay(k); }} style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: mid ? t.chip : 'transparent', opacity: off ? 0.35 : 1 }}><View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? t.primary : 'transparent', borderWidth: k === today && !sel ? 1.5 : 0, borderColor: t.primary }}><T style={{ color: sel ? '#fff' : t.text, fontFamily: sel ? F.bold : F.medium }}>{d}</T>{marked?.has(k) ? <View style={{ position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 3, backgroundColor: sel ? '#fff' : t.primary }} /> : null}</View></Pressable>; })}</View>)}</View>;
}
