import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, useWindowDimensions, View, type PressableProps, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, FadeOutUp, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { useApp } from '../state/app';
import { Icon, Logo, type IconName } from './icons';
import { F, R, useTheme } from './theme';

export const tatry = require('../../assets/img/tatry.jpg');
/** Pionowe zdjęcie zrobione na stoku przez ekipę: logowanie i grafika na Stories. */
export const tatryEkipa = require('../../assets/img/tatry-ekipa.jpg');
export const haptic = (k: 'light' | 'medium' | 'success' | 'warning' = 'light') => { if (Platform.OS === 'web' || !useApp.getState().settings.haptics) return; (k === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : k === 'warning' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning) : Haptics.impactAsync(k === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light)).catch(() => {}); };

type V = 'h1' | 'h2' | 'h3' | 'body' | 'small' | 'tiny' | 'num';
const VAR = { h1: [28, F.bold], h2: [20, F.bold], h3: [16.5, F.semi], body: [15.5, F.medium], small: [13.5, F.medium], tiny: [12, F.medium], num: [28, F.black] } as const;
export function T({ v = 'body', color, style, ...p }: TextProps & { v?: V; color?: string }) { const t = useTheme(); return <Text maxFontSizeMultiplier={1.25} {...p} style={[{ fontSize: VAR[v][0], fontFamily: VAR[v][1], color: color ?? t.text, letterSpacing: v === 'num' || v === 'h1' ? -0.6 : -0.1 }, style]} />; }

/** Tylko w przeglądarce: w telefonie silnik układu (Yoga w trybie zgodności React Native) rozdyma takie pole w wyśrodkowanej kolumnie do tysięcy punktów i wypycha resztę ekranu. */
const FILL: ViewStyle | undefined = Platform.OS === 'web' ? { flexGrow: 1 } : undefined;
export function Press({ children, style, onPress, feel = 'light', ...p }: Omit<PressableProps, 'style' | 'children'> & { children?: ReactNode; style?: StyleProp<ViewStyle>; feel?: 'light' | 'medium' }) {
  const s = useSharedValue(1), a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={[a, p.disabled ? { opacity: 0.5 } : null, style]}><Pressable accessibilityRole="button" hitSlop={6} {...p} onPressIn={() => { s.value = withTiming(0.965, { duration: 90 }); }} onPressOut={() => { s.value = withSpring(1, { damping: 14, stiffness: 260 }); }} onPress={(e) => { haptic(feel); onPress?.(e); }} style={FILL}>{children}</Pressable></Animated.View>;
}
/** Karta z lodowego szkła. */
export function Card({ children, style, pad = 14, radius = R.card, tint }: { children?: ReactNode; style?: StyleProp<ViewStyle>; pad?: number; radius?: number; tint?: [string, string] }) {
  const t = useTheme();
  return <View style={[{ borderRadius: radius, shadowColor: t.shadow, shadowOpacity: t.dark ? 0.35 : 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3, backgroundColor: t.dark ? '#0F2F4E' : '#EDF8FE' }, style]}>
    <LinearGradient colors={tint ?? t.card} start={{ x: 0, y: 0 }} end={{ x: 0.35, y: 1 }} style={{ borderRadius: radius, borderWidth: 1.2, borderColor: t.border, padding: pad, flexGrow: 1, overflow: 'hidden' }}>{children}</LinearGradient>
  </View>;
}
export function Button({ title, icon, onPress, kind = 'primary', busy, disabled, style, big, iconNode }: { title: string; icon?: IconName; iconNode?: ReactNode; onPress?: () => unknown; kind?: 'primary' | 'glass' | 'danger' | 'ghost'; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; big?: boolean }) {
  const t = useTheme(), [w, setW] = useState(false), b = busy || w, fg = kind === 'primary' || kind === 'danger' ? '#fff' : kind === 'ghost' ? t.primary : t.text;
  const go = async () => { const r = onPress?.(); if (r instanceof Promise) { setW(true); try { await r; } catch (e: any) { toast(String(e?.message ?? e), 'error'); } finally { setW(false); } } };
  const col: [string, string] = kind === 'primary' ? [t.primaryTop, '#0058E6'] : kind === 'danger' ? ['#F0524D', '#C9211C'] : kind === 'ghost' ? ['transparent', 'transparent'] : t.card;
  return <Press onPress={go} disabled={disabled || b} feel="medium" accessibilityLabel={title} style={[{ borderRadius: R.pill, ...(kind === 'ghost' ? {} : { shadowColor: kind === 'primary' ? '#0058E6' : t.shadow, shadowOpacity: kind === 'primary' ? 0.38 : 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4, backgroundColor: kind === 'glass' ? t.cardSolid : col[1] }) }, style]}>
    <LinearGradient colors={col} style={{ minHeight: big ? 62 : 52, borderRadius: R.pill, borderWidth: kind === 'ghost' ? 0 : 1.2, borderColor: kind === 'glass' ? t.border : 'rgba(255,255,255,0.28)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 18 }}>
      {b ? <ActivityIndicator color={fg} /> : <>{iconNode ?? (icon ? <Icon name={icon} color={fg} size={big ? 24 : 20} stroke={2.2} /> : null)}<T style={{ color: fg, fontFamily: F.bold, fontSize: big ? 19 : 16.5 }} numberOfLines={1} adjustsFontSizeToFit>{title}</T></>}
    </LinearGradient></Press>;
}
export function RoundButton({ icon, onPress, label, size = 48, active }: { icon: IconName; onPress: () => void; label: string; size?: number; active?: boolean }) {
  const t = useTheme(); return <Press onPress={onPress} accessibilityLabel={label} style={{ width: size, height: size }}><View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: active ? t.primary : t.cardSolid, alignItems: 'center', justifyContent: 'center', shadowColor: t.shadow, shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 }}><Icon name={icon} size={size * 0.44} color={active ? '#fff' : t.text} /></View></Press>;
}
export function Stat({ icon, value, unit, label, top, style, size = 26 }: { icon?: IconName; value: string; unit?: string; label?: string; top?: string; style?: StyleProp<ViewStyle>; size?: number }) {
  const t = useTheme(), k = useWindowDimensions().width < 385 ? 0.86 : 1;
  return <Card style={[{ flex: 1 }, style]} pad={10}><View style={{ alignItems: 'center', justifyContent: 'center', gap: 2, flex: 1, minHeight: 86 }} accessible accessibilityLabel={`${[top, label].filter(Boolean).join(', ')} ${value} ${unit ?? ''}`.trim()}>
    {icon ? <Icon name={icon} size={24} color={t.text} stroke={1.9} /> : null}{top ? <T v="tiny">{top}</T> : null}
    <T numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: F.black, fontSize: size * k, letterSpacing: -0.8, fontVariant: ['tabular-nums'] }}>{value}{unit && size < 25 ? <T style={{ fontSize: 12.5, fontFamily: F.semi }}> {unit}</T> : null}</T>
    {unit && size >= 25 ? <T v="small">{unit}</T> : null}{label ? <T v="tiny" numberOfLines={1} adjustsFontSizeToFit style={k < 1 ? { fontSize: 11, letterSpacing: -0.3 } : null}>{label}</T> : null}</View></Card>;
}
export function Segmented<K extends string>({ items, value, onChange }: { items: [K, string][]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return <Card pad={3} radius={R.pill}><View style={{ flexDirection: 'row' }} accessibilityRole="tablist">{items.map(([k, l]) => { const on = k === value; return <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { haptic(); onChange(k); }} style={{ flex: 1 }}>
    <LinearGradient colors={on ? [t.primaryTop, '#0058E6'] : ['transparent', 'transparent']} style={{ minHeight: 42, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><T numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? '#fff' : t.text, fontFamily: on ? F.bold : F.medium, fontSize: items.some(([, x]) => x.length > 11) ? 13 : 14.5 }}>{l}</T></LinearGradient></Pressable>; })}</View></Card>;
}
export function Row({ icon, title, sub, right, onPress, badge, left, danger }: { icon?: IconName; left?: ReactNode; title: string; sub?: string; right?: ReactNode; onPress?: () => void; badge?: string | number; danger?: boolean }) {
  const t = useTheme(), c = danger ? t.red : t.text;
  const body = <Card pad={0} radius={18}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 58, paddingHorizontal: 16, paddingVertical: 9 }}>{left ?? (icon ? <Icon name={icon} color={c} size={24} stroke={1.9} /> : null)}<View style={{ flex: 1 }}><T v="h3" color={c} numberOfLines={2}>{title}</T>{sub ? <T v="small" color={t.soft} numberOfLines={3}>{sub}</T> : null}</View>
    {badge !== undefined ? <View style={{ backgroundColor: t.primary, borderRadius: 99, minWidth: 34, height: 24, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#fff', fontFamily: F.bold, fontSize: 13.5 }}>{badge}</T></View> : null}{right}{onPress && !right ? <Icon name="right" color={c} size={21} /> : null}</View></Card>;
  return onPress ? <Press onPress={onPress} accessibilityLabel={title}>{body}</Press> : body;
}
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const t = useTheme(), x = useSharedValue(on ? 1 : 0); useEffect(() => { x.value = withSpring(on ? 1 : 0, { damping: 18, stiffness: 220 }); }, [on, x]); const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 24 }] }));
  return <Pressable hitSlop={10} disabled={disabled} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={() => { haptic(); onChange(!on); }} style={{ width: 58, height: 34, borderRadius: 17, backgroundColor: on ? t.primary : t.dark ? '#35536E' : '#BCD3E3', padding: 3, opacity: disabled ? 0.5 : 1 }}><Animated.View style={[{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff' }, a]} /></Pressable>;
}
export function Field({ label, error, icon, ...p }: TextInputProps & { label: string; error?: string | null; icon?: IconName }) {
  const t = useTheme(), [f, setF] = useState(false), [show, setShow] = useState(false);
  return <View style={{ gap: 6 }}><T v="small" color={t.soft}>{label}</T><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.field, borderRadius: 16, borderWidth: 1.6, borderColor: error ? t.red : f ? t.primary : t.hair, paddingHorizontal: 14, minHeight: 54 }}>{icon ? <Icon name={icon} size={20} color={t.faint} /> : null}
    <TextInput placeholderTextColor={t.faint} accessibilityLabel={label} {...p} secureTextEntry={p.secureTextEntry && !show} onFocus={() => setF(true)} onBlur={() => setF(false)} style={[{ flex: 1, fontFamily: F.medium, fontSize: 17, color: t.text, paddingVertical: 12, minWidth: 0 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null, p.style]} />
    {p.secureTextEntry ? <Pressable accessibilityRole="button" hitSlop={10} accessibilityLabel={show ? 'Ukryj hasło' : 'Pokaż hasło'} onPress={() => setShow(!show)}><Icon name={show ? 'eyeoff' : 'eye'} size={20} color={t.faint} /></Pressable> : null}</View>{error ? <T v="small" color={t.red}>{error}</T> : null}</View>;
}
export const Title = ({ children, right, onPhoto }: { children: ReactNode; right?: ReactNode; onPhoto?: boolean }) => <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}><T v="h2" color={onPhoto ? '#fff' : undefined} style={onPhoto ? { textShadowColor: 'rgba(8,28,56,0.6)', textShadowRadius: 7 } : null}>{children}</T>{right}</View>;
export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) { const t = useTheme(); return <Card pad={24}><View style={{ alignItems: 'center', gap: 10 }}><View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.chip, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={30} color={t.primary} /></View><T v="h3" style={{ textAlign: 'center' }}>{title}</T>{text ? <T v="small" color={t.soft} style={{ textAlign: 'center', lineHeight: 20 }}>{text}</T> : null}{action}</View></Card>; }
export function Loading() { const t = useTheme(); return <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={t.primary} size="large" /></View>; }
export function Pulse({ color, size = 12 }: { color: string; size?: number }) { const v = useSharedValue(1); useEffect(() => { v.value = withRepeat(withTiming(0.45, { duration: 900 }), -1, true); }, [v]); const a = useAnimatedStyle(() => ({ opacity: v.value })); return <Animated.View style={[{ width: size, height: size, borderRadius: size, backgroundColor: color }, a]} />; }

/* ---------- komunikaty ---------- */
const useToast = create<{ m: string | null; k: 'ok' | 'error'; id: number }>(() => ({ m: null, k: 'ok', id: 0 }));
export const toast = (m: string, k: 'ok' | 'error' = 'ok') => { haptic(k === 'ok' ? 'success' : 'warning'); useToast.setState((s) => ({ m, k, id: s.id + 1 })); };
export function ToastHost() {
  const { m, k, id } = useToast(), i = useSafeAreaInsets(); useEffect(() => { if (!m) return; const x = setTimeout(() => useToast.setState({ m: null }), 3400); return () => clearTimeout(x); }, [m, id]);
  return m ? <Animated.View key={id} entering={FadeInDown} exiting={FadeOutUp} pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', top: i.top + 8, left: 16, right: 16, backgroundColor: k === 'ok' ? '#0B3A60' : '#B3221D', borderRadius: 18, padding: 15, flexDirection: 'row', gap: 10, alignItems: 'center', zIndex: 999, elevation: 20 }}><Icon name={k === 'ok' ? 'check' : 'warn'} color="#fff" /><T style={{ flex: 1 }} color="#fff">{m}</T></Animated.View> : null;
}
export function confirm(title: string, text: string, yes: string, danger = true): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(`${title}\n\n${text}`));
  return new Promise((r) => Alert.alert(title, text, [{ text: 'Anuluj', style: 'cancel', onPress: () => r(false) }, { text: yes, style: danger ? 'destructive' : 'default', onPress: () => r(true) }], { cancelable: true, onDismiss: () => r(false) }));
}
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useTheme(), i = useSafeAreaInsets(), { height } = useWindowDimensions();
  return <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}><Pressable accessibilityRole="button" accessibilityLabel="Zamknij" onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(4,20,38,0.5)' }} />
    <View style={{ width: '100%', maxWidth: 560, maxHeight: height * 0.86, backgroundColor: t.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10 }}><View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: t.hair, alignSelf: 'center' }} /><View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 10 }}><T v="h2" style={{ flex: 1 }}>{title}</T><Pressable accessibilityRole="button" hitSlop={12} accessibilityLabel="Zamknij" onPress={onClose}><Icon name="close" color={t.text} /></Pressable></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: i.bottom + 24 }}>{children}</ScrollView></View></KeyboardAvoidingView></Modal>;
}

/* ---------- ekran ---------- */
export function DemoBadge() { const demo = useApp((s) => s.backend?.mode === 'demo'); return demo ? <Pressable accessibilityRole="button" accessibilityLabel="Tryb demonstracyjny" onPress={() => router.push('/ustawienia')} style={{ backgroundColor: '#FFC933', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ fontFamily: F.black, fontSize: 11, color: '#3A2A00', letterSpacing: 0.6 }}>DEMO</Text></Pressable> : null; }
/** Wspólne tło: panorama Tatr przechodząca w lodową biel. */
export function Backdrop({ height = 330, image = tatry }: { height?: number; image?: number }) {
  const t = useTheme();
  return <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.bg }} pointerEvents="none"><View style={{ height, overflow: 'hidden' }}><Image source={image} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition={{ top: '45%', left: '42%' }} /><LinearGradient colors={t.header} locations={[0, 0.42, 0.8]} style={{ position: 'absolute', inset: 0 }} /><LinearGradient colors={t.fade} locations={[0.35, 0.86, 1]} style={{ position: 'absolute', inset: 0 }} /></View><LinearGradient colors={[t.bg, t.bg2, t.bg]} style={{ flex: 1 }} /></View>;
}
export function Brand({ unread = 0 }: { unread?: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', height: 48, paddingHorizontal: 20, gap: 9 }}><Logo size={21} /><Text accessibilityRole="header" style={{ fontFamily: F.italic, fontSize: 24, color: '#fff', letterSpacing: -0.8 }}>SkiSquad</Text><DemoBadge /><View style={{ flex: 1 }} />
    <Pressable accessibilityRole="button" hitSlop={12} accessibilityLabel={`Powiadomienia${unread ? `, nowe: ${unread}` : ''}`} onPress={() => { haptic(); router.push('/powiadomienia'); }}><Icon name="bell" color="#fff" size={25} stroke={1.9} />{unread ? <View style={{ position: 'absolute', top: -4, right: -5, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: '#FF3B30', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}><Text style={{ color: '#fff', fontFamily: F.bold, fontSize: 10.5 }}>{unread}</Text></View> : null}</Pressable></View>;
}
/** Ekran podrzędny z tytułem i cofaniem. */
export function Screen({ title, children, right, scroll = true, onRefresh, footer }: { title: string; children: ReactNode; right?: ReactNode; scroll?: boolean; onRefresh?: () => Promise<unknown>; footer?: ReactNode }) {
  const i = useSafeAreaInsets(), [r, setR] = useState(false), t = useTheme();
  return <View style={{ flex: 1, backgroundColor: t.bg }}><StatusBar style="light" /><Backdrop height={i.top + 210} /><View style={{ paddingTop: i.top + 4, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', minHeight: i.top + 56, gap: 6 }}><Pressable accessibilityRole="button" accessibilityLabel="Wstecz" hitSlop={10} onPress={() => { haptic(); if (router.canGoBack()) router.back(); else router.replace('/'); }} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="left" color="#fff" size={30} /></Pressable><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, fontFamily: F.serif, color: '#fff', fontSize: 25 }}>{title}</Text><DemoBadge />{right}</View>
    {scroll ? <ScrollView keyboardShouldPersistTaps="handled" refreshControl={onRefresh ? <RefreshControl refreshing={r} tintColor="#fff" onRefresh={async () => { setR(true); await onRefresh().catch(() => {}); setR(false); }} /> : undefined} contentContainerStyle={{ padding: 16, paddingTop: 14, gap: 12, paddingBottom: i.bottom + 28, width: '100%', maxWidth: 620, alignSelf: 'center' }}>{children}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}{footer}</View>;
}
/** Przycisk „przytrzymaj": chroni przed przypadkowym zakończeniem w kieszeni i w rękawiczkach. */
export function HoldButton({ title, icon, onDone, ms = 1200, style }: { title: string; icon: ReactNode; onDone: () => void; ms?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme(), p = useSharedValue(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null), done = useRef(false), [on, setOn] = useState(false), a = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  const stop = (ok = false) => { if (timer.current) clearTimeout(timer.current); timer.current = null; setOn(false); p.value = withTiming(0, { duration: 200 }); if (ok) { done.current = true; haptic('success'); onDone(); } };
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint="Przytrzymaj, aby potwierdzić" accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => onDone()} onPressIn={() => { done.current = false; haptic('medium'); setOn(true); p.value = withTiming(1, { duration: ms }); timer.current = setTimeout(() => stop(true), ms); }} onPressOut={() => { if (timer.current) stop(); }} onPress={() => { if (!done.current) toast('Przytrzymaj przycisk, aby zakończyć'); }} style={[{ borderRadius: R.pill, backgroundColor: '#0058E6', shadowColor: '#0058E6', shadowOpacity: 0.38, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 }, style]}>
    <LinearGradient colors={[t.primaryTop, '#0058E6']} style={{ minHeight: 62, borderRadius: R.pill, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}><Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: '#E5322D' }, a]} />{icon}<T style={{ color: '#fff', fontFamily: F.bold, fontSize: 18.500 }}>{on ? 'Trzymaj…' : title}</T></LinearGradient></Pressable>;
}
