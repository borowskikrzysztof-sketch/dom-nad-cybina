import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { num } from '../core/format';
import { Icon } from './icons';
import { T } from './kit';
import { F, useTheme } from './theme';
const APath = Animated.createAnimatedComponent(Path);
const pol = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
const arc = (cx: number, cy: number, r: number, a: number, b: number) => { const [x0, y0] = pol(cx, cy, r, a), [x1, y1] = pol(cx, cy, r, b); return `M${x0} ${y0}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x1} ${y1}`; };

/** Półokrągły prędkościomierz. Skala rośnie płynnie; bez czerwonej „strefy" i bez zachęt do szybkiej jazdy. */
export function Speedometer({ kmh, max = 80, size }: { kmh: number; max?: number; size: number }) {
  const t = useTheme(), A = 165, B = 375, r = size / 2 - 17, c = size / 2, len = ((B - A) * Math.PI * r) / 180, scale = kmh > max * 0.96 ? 120 : max;
  const v = useSharedValue(0); useEffect(() => { v.value = withTiming(Math.min(1, kmh / scale), { duration: 700 }); }, [kmh, scale, v]);
  const p = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - v.value) })), h = size * 0.7;
  return <View style={{ width: size, height: h, alignSelf: 'center' }} accessible accessibilityLabel={`Prędkość ${Math.round(kmh)} kilometrów na godzinę`}>
    <Svg width={size} height={h} style={{ position: 'absolute' }}><Defs><LinearGradient id="g" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#19E3FF" /><Stop offset="0.55" stopColor="#1FA2FF" /><Stop offset="1" stopColor="#0066FF" /></LinearGradient><LinearGradient id="d" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={t.dark ? '#0E3152' : '#F6FCFF'} stopOpacity={0.94} /><Stop offset="1" stopColor={t.dark ? '#06182B' : '#D3EDFA'} stopOpacity={0} /></LinearGradient></Defs>
      <Path d={`${arc(c, c, r - 15, A, B)}Z`} fill="url(#d)" /><Circle cx={c} cy={c} r={0} />
      <Path d={arc(c, c, r, A, B)} stroke={t.dark ? 'rgba(198,233,250,0.22)' : 'rgba(255,255,255,0.72)'} strokeWidth={26} fill="none" /><Path d={arc(c, c, r, A, B)} stroke={t.dark ? 'rgba(48,169,223,0.35)' : 'rgba(48,140,210,0.30)'} strokeWidth={20} fill="none" />
      <APath d={arc(c, c, r, A, B)} stroke="url(#g)" strokeWidth={20} fill="none" strokeDasharray={`${len} ${len}`} animatedProps={p} />
      {Array.from({ length: 9 }, (_, i) => { const a = A + ((B - A) * i) / 8, [x0, y0] = pol(c, c, r - 10, a), [x1, y1] = pol(c, c, r + 10, a); return i % 8 ? <Line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#fff" strokeOpacity={0.75} strokeWidth={2} /> : null; })}
    </Svg>
    <View style={{ position: 'absolute', left: 0, right: 0, top: h * 0.26, alignItems: 'center' }}><Icon name="gauge" size={32} color={t.text} stroke={1.8} /><T style={{ fontFamily: F.italic, fontSize: size * 0.235, lineHeight: size * 0.27, letterSpacing: -3, fontVariant: ['tabular-nums'] }}>{num(kmh)}</T><T style={{ fontFamily: F.semi, fontSize: 20 }}>km/h</T></View>
  </View>;
}
const nice = (m: number) => { const s = [1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 500]; for (const x of s) if (m / x <= 4) return x; return 1000; };
/** Wykres warstwowy z odczytem wartości po dotknięciu. */
export function AreaChart({ data, height = 130, min, top = 0, unit, color, live, onScrub, cursor, digits = 0, label }: { data: [number, number][]; height?: number; min?: number; top?: number; unit: string; color?: string; live?: boolean; onScrub?: (x: number | null) => void; cursor?: number | null; digits?: number; label: string }) {
  const t = useTheme(), col = color ?? t.primary, [w, setW] = useState(0), [touch, setTouch] = useState<number | null>(null), L = 34, P = 8, id = label.replace(/\W/g, '');
  const m = useMemo(() => {
    if (data.length < 2 || !w) return null; const n = Math.max(1, Math.ceil(data.length / 180)), d: [number, number][] = [];
    for (let i = 0; i < data.length; i += n) { const c = data.slice(i, i + n); d.push([c[c.length >> 1][0], c.reduce((a, q) => a + q[1], 0) / c.length]); }
    let lo = min ?? Math.min(...d.map((q) => q[1])), hi = Math.max(...d.map((q) => q[1]), lo + 1, top); const st = nice(hi - lo); lo = Math.floor(lo / st) * st; hi = Math.ceil((hi + 0.001) / st) * st;
    const x0 = d[0][0], x1 = d[d.length - 1][0], X = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (w - L - 12), Y = (v: number) => P + (1 - (v - lo) / (hi - lo)) * (height - 2 * P); let path = `M${X(d[0][0])} ${Y(d[0][1])}`;
    for (let i = 1; i < d.length; i++) { const a = X(d[i - 1][0]), b = X(d[i][0]), mx = (a + b) / 2; path += `C${mx} ${Y(d[i - 1][1])} ${mx} ${Y(d[i][1])} ${b} ${Y(d[i][1])}`; }
    const ticks: number[] = []; for (let v = lo; v <= hi + 1e-6; v += st) ticks.push(v); return { d, X, Y, path, ticks, x0, x1, base: height - P };
  }, [data, w, height, min, top]);
  const cur = touch ?? cursor ?? null, at = m && cur != null ? m.d.reduce((a, q) => (Math.abs(q[0] - cur) < Math.abs(a[0] - cur) ? q : a)) : null, end = m?.d[m.d.length - 1];
  const move = (px: number) => { if (!m || !w) return; const v = m.x0 + (Math.max(0, Math.min(1, (px - L) / (w - L - 12)))) * (m.x1 - m.x0); setTouch(v); onScrub?.(v); }, off = () => { setTouch(null); onScrub?.(null); };
  return <View accessible accessibilityLabel={`${label}${end ? `, ostatnia wartość ${num(end[1], digits)} ${unit}` : ''}`} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }} onStartShouldSetResponder={() => !live} onMoveShouldSetResponder={() => !live} onResponderGrant={(e) => move(e.nativeEvent.locationX)} onResponderMove={(e) => move(e.nativeEvent.locationX)} onResponderRelease={off} onResponderTerminate={off}>
    {m ? <Svg width={w} height={height} pointerEvents="none"><Defs><LinearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={col} stopOpacity={0.42} /><Stop offset="1" stopColor={col} stopOpacity={0.04} /></LinearGradient></Defs>
      {m.ticks.map((v) => <G key={v}><Line x1={L} x2={w - 6} y1={m.Y(v)} y2={m.Y(v)} stroke={t.hair} strokeWidth={1} /><SvgText x={L - 8} y={m.Y(v) + 4} fontSize={11.5} fill={t.soft} textAnchor="end" fontFamily={F.medium}>{num(v, 0)}</SvgText></G>)}
      <Path d={`${m.path}L${m.X(end![0])} ${m.base}L${m.X(m.d[0][0])} ${m.base}Z`} fill={`url(#a${id})`} /><Path d={m.path} stroke={col} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
      {live && end ? <><Circle cx={m.X(end[0])} cy={m.Y(end[1])} r={11} fill="#fff" opacity={0.9} /><Circle cx={m.X(end[0])} cy={m.Y(end[1])} r={6} fill={col} /></> : null}
      {at ? <><Line x1={m.X(at[0])} x2={m.X(at[0])} y1={P} y2={m.base} stroke={t.text} strokeOpacity={0.4} strokeWidth={1.5} /><Circle cx={m.X(at[0])} cy={m.Y(at[1])} r={5.5} fill={col} stroke="#fff" strokeWidth={2.5} /></> : null}</Svg> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T v="small" color={t.faint}>Czekam na pomiary…</T></View>}
    {at ? <View pointerEvents="none" style={{ position: 'absolute', top: -4, left: Math.min(w - 96, Math.max(L, m!.X(at[0]) - 44)), backgroundColor: '#0B3A60', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 }}><T v="small" color="#fff">{num(at[1], digits)} {unit}</T></View> : null}
  </View>;
}
export function Bars({ data, unit, height = 120 }: { data: { label: string; value: number }[]; unit: string; height?: number }) {
  const t = useTheme(), mx = Math.max(...data.map((d) => d.value), 0.001);
  return <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: 6 }}>{data.map((d, i) => <View key={i} accessible accessibilityLabel={`${d.label}: ${num(d.value)} ${unit}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}><T v="tiny" numberOfLines={1} adjustsFontSizeToFit>{d.value ? num(d.value, d.value < 100 ? 1 : 0) : ''}</T><View style={{ width: '72%', maxWidth: 34, height: Math.max(3, (d.value / mx) * (height - 44)), borderRadius: 7, backgroundColor: d.value ? t.primary : t.hair }} /><T v="tiny" color={t.soft} numberOfLines={1}>{d.label}</T></View>)}</View>;
}
