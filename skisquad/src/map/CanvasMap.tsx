import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useImperativeHandle, useMemo, useState, type ReactNode, type Ref } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import cam from '../../assets/data/bialka-camera.json';
import { bboxOf, linePath, makeFlatProjector, makeProjector, type PanoramaCamera, type XY } from '../core/projection';
import { lineLength } from '../core/geo';
import type { LonLatAlt, Resort } from '../core/types';
import { DIFF } from '../services/resorts';
import { useTheme } from '../ui/theme';
import { Dot, LiftSign, MeetPin, PersonPin, pinAnchor } from './Markers';
import { speedRuns, type MapHandle, type MapProps } from './types';

const pano = makeProjector(cam as unknown as PanoramaCamera), panoImg = require('../../assets/img/bialka-panorama.jpg');
/** Strona stoku widoczna z kamery (reszta tras Białki leży za grzbietem). */
const front = (lon: number, lat: number) => lon > 20.0785 && lon < 20.1005 && lat > 49.3822 && lat < 49.3925;
export const hasPanorama = (r: Resort) => r.id === 'bialka';
/** Czy ślad przebiega głównie przez stok widoczny na panoramie. */
export const trackInPanorama = (r: Resort, p: readonly { lat: number; lon: number }[]) => hasPanorama(r) && p.length > 0 && p.filter((q) => front(q.lon, q.lat)).length > p.length * 0.6;
export const inPanorama = (lat: number, lon: number) => front(lon, lat);

type P = MapProps & { view: 'panorama' | 'flat'; ref?: Ref<MapHandle> };
/**
 * Mapa rysowana lokalnie – działa w 100% offline. „panorama": prawdziwe współrzędne rzutowane na render 3D terenu;
 * „flat": plan ośrodka lub ślad przejazdu w odwzorowaniu Merkatora.
 */
export function CanvasMap({ resort, view, people = [], me, meetings = [], track, cursor, interactive = true, onPerson, onPress, inset = [0, 0], compact, ref }: P) {
  const t = useTheme(), [box, setBox] = useState<{ w: number; h: number } | null>(null), isPano = view === 'panorama';
  const flat = useMemo(() => { const S = 1000, b = track?.length ? bboxOf(track) : resort.bbox, m = 0.0012; return makeFlatProjector([b[0] - m, b[1] - m, b[2] + m, b[3] + m], S, S, 20); }, [resort, track]);
  const W = isPano ? pano.width : 1000, H = isPano ? pano.height : 1000;
  const at = useMemo(() => (lat: number, lon: number): XY | null => (isPano ? pano.project(lat, lon) : flat.project(lat, lon)), [isPano, flat]);
  const min = box ? Math.max(box.w / W, isPano ? box.w / W : 0, isPano ? (box.h / H) * (compact ? 1 : 0.92) : 0) || 1 : 1, base = isPano ? min * (compact ? 1.18 : 1.16) : box ? Math.min(box.w / W, Math.max(120, box.h - inset[0] - inset[1]) / H) : 1;
  // kadr startowy: stok pod nagłówkiem, nad dolnym panelem
  const home = useMemo(() => { if (!box) return { s: 1, x: 0, y: 0 }; if (isPano) { const cx = compact ? 430 : 395, cy = compact ? 735 : 745, vy = compact ? box.h * 0.5 : inset[0] + (box.h - inset[0] - inset[1]) * 0.47; return { s: base, x: box.w / 2 - cx * base, y: vy - cy * base }; } return { s: base, x: (box.w - W * base) / 2, y: inset[0] + (box.h - inset[0] - inset[1] - H * base) / 2 }; }, [box, base, isPano, compact, inset[0], inset[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useSharedValue(1), x = useSharedValue(0), y = useSharedValue(0), s0 = useSharedValue(1), x0 = useSharedValue(0), y0 = useSharedValue(0), init = useSharedValue('');
  const key = box ? `${box.w}x${box.h}-${view}-${resort.id}-${track?.length ?? 0}` : '';
  if (box && init.value !== key) { init.value = key; s.value = home.s; x.value = home.x; y.value = home.y; }
  const bw = box?.w ?? 1, bh = box?.h ?? 1, slack = isPano ? 0 : 120, lo = isPano ? min : base * 0.8, bot = inset[1];
  const clampTo = (ns: number, nx: number, ny: number, anim: boolean) => {
    'worklet'; ns = Math.max(lo, Math.min(isPano ? 6 : 14 * base, ns)); nx = Math.min(slack, Math.max(bw - W * ns - slack, nx)); ny = Math.min(slack, Math.max(bh - H * ns - slack - (isPano ? 0 : bot), ny));
    if (anim) { s.value = withTiming(ns, { duration: 380 }); x.value = withTiming(nx, { duration: 380 }); y.value = withTiming(ny, { duration: 380 }); } else { s.value = ns; x.value = nx; y.value = ny; }
  };
  const zoomAt = (f: number, px = bw / 2, py = (bh - bot + inset[0]) / 2) => { const ns = Math.max(lo, Math.min(isPano ? 6 : 14 * base, s.value * f)), k = ns / s.value; clampTo(ns, px - (px - x.value) * k, py - (py - y.value) * k, true); };
  useImperativeHandle(ref, () => ({ focus: (lat, lon) => { const p = at(lat, lon); if (!p) return; const ns = Math.max(s.value, base * 1.7); clampTo(ns, bw / 2 - p.x * ns, inset[0] + (bh - bot - inset[0]) / 2 - p.y * ns, true); }, reset: () => clampTo(home.s, home.x, home.y, true), zoom: (d) => zoomAt(d > 0 ? 1.6 : 1 / 1.6) }));
  const g = Gesture.Simultaneous(
    Gesture.Pan().minDistance(4).onStart(() => { x0.value = x.value; y0.value = y.value; }).onUpdate((e) => clampTo(s.value, x0.value + e.translationX, y0.value + e.translationY, false)),
    Gesture.Pinch().onStart(() => { s0.value = s.value; x0.value = x.value; y0.value = y.value; }).onUpdate((e) => { const ns = Math.max(lo, Math.min(isPano ? 6 : 14 * base, s0.value * e.scale)), k = ns / s0.value; clampTo(ns, e.focalX - (e.focalX - x0.value) * k, e.focalY - (e.focalY - y0.value) * k, false); }),
    Gesture.Tap().numberOfTaps(2).onEnd((e) => { runOnJS(zoomAt)(1.8, e.x, e.y); }),
  );
  // origin (0,0): przesunięcie + skala wokół lewego górnego rogu
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: s.value }] }));
  const scene = useMemo(() => {
    const vis = (c: LonLatAlt[]) => !isPano || c.every((q) => front(q[0], q[1])), P = (c: LonLatAlt[]) => linePath(c.map((q) => at(q[1], q[0])));
    const pistes = resort.pistes.filter((p) => vis(p.c)).map((p) => ({ d: P(p.c), color: DIFF[p.d].color })), lifts = resort.lifts.filter((l) => vis(l.c)).map((l) => ({ d: P(l.c), l }));
    const signs = lifts.map((q) => ({ ...q, len: lineLength(q.l.c) })).filter((q) => q.len > 330 && /chair|gondola|cable|mixed|t-bar|platter/.test(q.l.t)).sort((p, q) => q.len - p.len).slice(0, compact ? 3 : 7).map((q) => { const m = q.l.c[Math.floor(q.l.c.length * 0.45)]; return at(m[1], m[0]); }).filter((q): q is XY => !!q);
    // pomijamy znaki nachodzące na siebie
    const kept: XY[] = []; for (const q of signs) if (kept.every((k) => Math.hypot(k.x - q.x, k.y - q.y) > (isPano ? 62 : 55))) kept.push(q);
    return { pistes, lifts, signs: kept };
  }, [resort, isPano, at, compact]);
  const lines = useMemo(() => (track?.length ? speedRuns(track).map((r) => ({ color: r.color, d: linePath(r.pts.map((p) => at(p.lat, p.lon))) })) : []), [track, at]);
  const k = isPano ? 1 : Math.max(0.6, 1 / (base || 1)), lw = (isPano ? 3.4 : 2.4 * k) * (compact ? 1.25 : 1), an = pinAnchor(compact);
  const content = <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: H, transformOrigin: '0 0' } as any, a]}>
    {isPano ? <Image source={panoImg} style={{ width: W, height: H }} contentFit="fill" /> : null}
    <Svg width={W} height={H} style={{ position: 'absolute' }} pointerEvents="none">
      {scene.lifts.map((l, i) => <Path key={`l${i}`} d={l.d} stroke={t.dark && !isPano ? '#C6E9FA' : '#22384F'} strokeWidth={lw * 0.5} strokeDasharray={isPano ? undefined : `${6 * k} ${4 * k}`} fill="none" opacity={track ? 0.35 : 0.8} />)}
      {scene.pistes.map((p, i) => <Path key={`h${i}`} d={p.d} stroke="#fff" strokeWidth={lw * 1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={track ? 0.3 : 0.75} />)}
      {scene.pistes.map((p, i) => <Path key={`p${i}`} d={p.d} stroke={p.color} strokeWidth={lw} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={track ? 0.28 : 0.95} />)}
      {lines.length ? <Path d={lines.map((l) => l.d).join('')} stroke="#fff" strokeWidth={lw * 3} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {lines.map((l, i) => <Path key={`t${i}`} d={l.d} stroke={l.color} strokeWidth={lw * 1.8} fill="none" strokeLinejoin="round" strokeLinecap="round" />)}
    </Svg>
    {track ? null : scene.signs.map((q, i) => <Pinned key={`s${i}`} at={q} s={s} ax={compact ? 9 : 11} ay={compact ? 9 : 11}><LiftSign size={compact ? 18 : 22} /></Pinned>)}
    {me ? <Pinned at={at(me.lat, me.lon)} s={s} ax={compact ? 12 : 13} ay={compact ? 12 : 13}><Dot size={compact ? 24 : 26} /></Pinned> : null}
    {meetings.map((m) => <Pinned key={m.id} at={!isPano || front(m.lon, m.lat) ? at(m.lat, m.lon) : null} s={s} ax={40} ay={42} w={80}><MeetPin m={m} /></Pinned>)}
    {people.map((p) => <Pinned key={p.id} at={!isPano || front(p.lon, p.lat) ? at(p.lat, p.lon) : null} s={s} ax={an.x} ay={an.y}><Pressable accessibilityRole="button" hitSlop={8} onPress={() => onPerson?.(p.id)}><PersonPin p={p} compact={compact} /></Pressable></Pinned>)}
    {cursor ? <Pinned at={at(cursor.lat, cursor.lon)} s={s} ax={11} ay={11}><Dot size={22} /></Pinned> : null}
  </Animated.View>;
  return <View style={{ flex: 1, overflow: 'hidden', backgroundColor: isPano ? '#CBDDF0' : t.bg2 }} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w && h) setBox({ w, h }); }}>
    {isPano ? null : <LinearGradient colors={t.dark ? ['#12395C', '#0A2642'] : ['#FFFFFF', '#CFE9F7']} style={{ position: 'absolute', inset: 0 }} />}
    {box ? interactive ? <GestureDetector gesture={g}><View style={{ flex: 1 }} collapsable={false}>{content}</View></GestureDetector> : <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={onPress} accessibilityLabel="Otwórz mapę"><View style={{ flex: 1 }} pointerEvents="none">{content}</View></Pressable> : null}
  </View>;
}
/** Element o stałym rozmiarze na ekranie niezależnie od powiększenia mapy. */
function Pinned({ at, s, ax, ay, w, children }: { at: XY | null; s: SharedValue<number>; ax: number; ay: number; w?: number; children: ReactNode }) {
  const st = useAnimatedStyle(() => ({ transform: [{ scale: 1 / s.value }, { translateX: -ax }, { translateY: -ay }] }));
  if (!at) return null; return <Animated.View style={[{ position: 'absolute', left: at.x, top: at.y, transformOrigin: '0 0', width: w, alignItems: w ? 'center' : undefined } as any, st]}>{children}</Animated.View>;
}
