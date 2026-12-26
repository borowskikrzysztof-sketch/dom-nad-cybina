import { Image } from 'expo-image';
import { View } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { F } from './theme';
import { T } from './kit';
/** Wektorowe portrety osób z trybu demo (nie są to zdjęcia prawdziwych ludzi). */
const LOOK: Record<string, { sky: string; helmet: string; lens: [string, string]; skin: string; hair?: string; beard?: string; jacket: string }> = {
  krzysztof: { sky: '#8CCBEC', helmet: '#1B2430', lens: ['#FF8A3D', '#2F7DE1'], skin: '#EBB793', beard: '#6B4630', jacket: '#1F3A5F' },
  patrycja: { sky: '#BFE3F6', helmet: '#F4F7FA', lens: ['#FF9CC4', '#7B61FF'], skin: '#F3C6A5', hair: '#8A5A34', jacket: '#D9467A' },
  michal: { sky: '#A6D6EF', helmet: '#2B2F36', lens: ['#38D6C4', '#0B5C87'], skin: '#DDA57E', beard: '#30241C', jacket: '#2A2E35' },
  mateusz: { sky: '#CDEBF8', helmet: '#1769E0', lens: ['#FFD34D', '#E5532D'], skin: '#EFC09C', jacket: '#E38B1C' },
};
export function Avatar({ uri, name, size = 40, ring }: { uri?: string | null; name?: string; size?: number; ring?: string }) {
  const d = uri?.startsWith('demo:') ? LOOK[uri.slice(5)] : undefined, b = ring ? Math.max(2, size * 0.05) : 0;
  return (
    <View accessibilityLabel={name ? `Zdjęcie: ${name}` : undefined} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: b, borderColor: ring, overflow: 'hidden', backgroundColor: '#30A9DF', alignItems: 'center', justifyContent: 'center' }}>
      {d ? <Portrait l={d} id={uri!.slice(5)} size={size - 2 * b} /> : uri ? <Image source={{ uri, cacheKey: uri.split('?')[0] }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : <T style={{ color: '#fff', fontFamily: F.bold, fontSize: size * 0.4 }}>{(name ?? '?').slice(0, 1).toUpperCase()}</T>}
    </View>
  );
}
function Portrait({ l, id, size }: { l: (typeof LOOK)[string]; id: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs><LinearGradient id={`l-${id}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={l.lens[0]} /><Stop offset="1" stopColor={l.lens[1]} /></LinearGradient><LinearGradient id={`s-${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={l.sky} /><Stop offset="1" stopColor="#F4FAFF" /></LinearGradient><ClipPath id={`c-${id}`}><Path d="M30 46h40v18c0 13-9 22-20 22s-20-9-20-22z" /></ClipPath></Defs>
      <Rect width={100} height={100} fill={`url(#s-${id})`} /><Path d="M0 78l22-24 16 16 20-30 24 30 18-14v44H0z" fill="#fff" opacity={0.75} />
      {l.hair ? <Path d="M27 44c-6 20-5 38-1 44h48c4-8 5-26-1-44z" fill={l.hair} /> : null}
      <Path d="M8 100c2-15 16-21 30-22h24c14 1 28 7 30 22z" fill={l.jacket} /><Path d="M36 74h28v8c-4 6-24 6-28 0z" fill={l.skin} /><Path d="M34 80c8 8 24 8 32 0l4 6c-10 10-30 10-40 0z" fill="#fff" opacity={0.18} />
      <Path d="M30 40h40v24c0 13-9 22-20 22s-20-9-20-22z" fill={l.skin} />
      {l.beard ? <G clipPath={`url(#c-${id})`}><Path d="M28 60c4 6 10 5 14 4 5-2 11-2 16 0 4 1 10 2 14-4v30H28z" fill={l.beard} /></G> : null}
      <Path d="M42 69c4 5 12 5 16 0-4-2-12-2-16 0z" fill="#fff" /><Path d="M48 57c0 4-1 6 2 6s3-1 2-3" stroke="#00000030" strokeWidth={1.6} fill="none" />
      <Path d="M24 48C21 22 34 11 50 11s29 11 26 37l-5 2c-3-9-39-9-42 0z" fill={l.helmet} /><Path d="M33 25c5-7 12-9 18-9" stroke="#fff" strokeOpacity={0.35} strokeWidth={3} strokeLinecap="round" fill="none" />
      <Rect x={22} y={37} width={56} height={7} rx={3} fill="#0D1722" /><Rect x={27} y={33} width={46} height={19} rx={9} fill="#0D1722" /><Rect x={30} y={35.500} width={40} height={14} rx={7} fill={`url(#l-${id})`} /><Path d="M35 39c4-2 9-2 12-2l-6 9c-4 0-7-1-8-3z" fill="#fff" opacity={0.45} />
    </Svg>
  );
}
