import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Modal, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { newYear } from '../core/greeting';
import { useApp } from '../state/app';
import { useRide } from '../tracking/recorder';
import { Button, haptic, T, tatryEkipa } from './kit';
import { F } from './theme';

const COLORS = ['#FFC933', '#FFFFFF', '#3DA5FF', '#FF6B6B', '#4ADE80'];
function Flake({ i, w, h }: { i: number; w: number; h: number }) {
  const v = useSharedValue(0), x = ((i * 61) % 100) / 100, size = 6 + (i % 4) * 2;
  useEffect(() => { v.value = withDelay((i * 173) % 2600, withRepeat(withTiming(1, { duration: 3200 + ((i * 97) % 1800), easing: Easing.linear }), -1)); }, [i, v]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: -20 + v.value * (h + 40) }, { translateX: Math.sin(v.value * 9 + i) * 16 }, { rotate: `${v.value * 540}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, left: x * w, width: size, height: size * 1.5, borderRadius: 2, backgroundColor: COLORS[i % COLORS.length] }, a]} />;
}
function Year({ year }: { year: number }) {
  const s = useSharedValue(0.2); useEffect(() => { s.value = withSpring(1, { damping: 9, stiffness: 110 }); haptic('success'); }, [s]);
  return <Animated.View style={useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }))}><T maxFontSizeMultiplier={1} style={{ fontSize: 104, lineHeight: 120, fontFamily: F.black, color: '#FFFFFF', letterSpacing: -4, textAlign: 'center' }}>{year}</T></Animated.View>;
}
/** Raz na konto i telefon. Nigdy w trakcie jazdy ani przed pytaniem o odzyskanie przerwanej. */
export function NewYear() {
  const { width: w, height: h } = useWindowDimensions(), i = useSafeAreaInsets(), still = useReducedMotion(), store = useApp((s) => s.store), live = useApp((s) => s.backend?.mode === 'live'), [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    setYear(null); const y = newYear(Date.now()); if (!y || !live || !store) return; let on = true;
    const t = setTimeout(async () => { const r = useRide.getState(); if (r.status !== 'idle' || r.recoverable || (await store.get<number>('greeting').catch(() => y)) === y) return; if (on) setYear(y); }, 900);
    return () => { on = false; clearTimeout(t); };
  }, [store, live]);
  const close = () => { store?.set('greeting', year).catch(() => {}); setYear(null); };
  return <Modal visible={!!year} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>{year ? <View style={{ flex: 1, backgroundColor: '#06223C' }}>
    <Image source={tatryEkipa} style={{ position: 'absolute', width: w, height: h }} contentFit="cover" /><LinearGradient colors={['rgba(4,24,46,0.62)', 'rgba(4,24,46,0.42)', 'rgba(4,24,46,0.9)']} style={{ position: 'absolute', inset: 0 }} />
    {still ? null : <View pointerEvents="none" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>{Array.from({ length: 26 }, (_, k) => <Flake key={k} i={k} w={w} h={h} />)}</View>}
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, gap: 10 }}><Year year={year} />
      <Animated.View entering={FadeInDown.delay(350)}><T v="h1" color="#FFFFFF" style={{ textAlign: 'center' }}>{'Najlepszego\nw Nowym Roku!'}</T></Animated.View>
      <Animated.View entering={FadeInDown.delay(600)}><T color="#DDEFFF" style={{ textAlign: 'center', fontSize: 18, lineHeight: 26 }}>Dużo szybkich zjazdów 🎿</T></Animated.View></View>
    <View style={{ paddingHorizontal: 24, paddingBottom: i.bottom + 28, width: '100%', maxWidth: 480, alignSelf: 'center' }}><Button title="Dzięki, na stok!" big onPress={close} /></View>
  </View> : null}</Modal>;
}
