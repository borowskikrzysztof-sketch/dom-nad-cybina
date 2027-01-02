import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { Pressable, View } from 'react-native';
import { bboxOf } from '../core/projection';
import { DIFF } from '../services/resorts';
import { useTheme } from '../ui/theme';
import { Dot, MeetPin, PersonPin } from './Markers';
import { winterStyle } from './style';
import { speedRuns, type MapHandle, type MapProps } from './types';
const line = (c: [number, number][], properties: object): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: c } });
/** Natywna mapa GPS (MapLibre). Trasy i wyciągi są w aplikacji, więc widać je także bez zasięgu. */
export function LiveMap({ resort, people = [], me, meetings = [], track, cursor, onPerson, onLongPress, inset = [0, 0], ref }: MapProps & { ref?: Ref<MapHandle> }) {
  const t = useTheme(), cam = useRef<CameraRef>(null), zoom = useRef(13.2), center = useRef<[number, number]>([resort.lon, resort.lat]);
  const b = track?.length ? bboxOf(track) : resort.bbox, padding = { top: inset[0] + 24, bottom: inset[1] + 24, left: 30, right: 30 };
  useImperativeHandle(ref, () => ({ focus: (lat, lon) => cam.current?.flyTo({ center: [lon, lat], zoom: Math.max(zoom.current, 15), padding, duration: 700 }), reset: () => cam.current?.fitBounds(b, { padding, duration: 600 }), zoom: (d) => cam.current?.easeTo({ center: center.current, zoom: zoom.current + d, duration: 250 }) }));
  const geo = useMemo(() => ({ type: 'FeatureCollection' as const, features: [...resort.pistes.map((p) => line(p.c.map((q) => [q[0], q[1]]), { k: 'piste', color: DIFF[p.d].color, n: p.n })), ...resort.lifts.map((l) => line(l.c.map((q) => [q[0], q[1]]), { k: 'lift', n: l.n }))] }), [resort]);
  const tr = useMemo(() => (track?.length ? { type: 'FeatureCollection' as const, features: speedRuns(track).map((r) => line(r.pts.map((p) => [p.lon, p.lat]), { color: r.color })) } : null), [track]);
  const style = useMemo(() => winterStyle(t.dark), [t.dark]), halo = t.dark ? '#0B2743' : '#fff', text = { textFont: ['Noto Sans Bold'], textHaloColor: halo, textHaloWidth: 1.5 };
  return <View style={{ flex: 1 }}><Map style={{ flex: 1 }} mapStyle={style} logo={false} compass={false} attribution attributionPosition={{ bottom: inset[1] + 6, left: 8 }} onRegionDidChange={(e) => { zoom.current = e.nativeEvent.zoom; center.current = e.nativeEvent.center as [number, number]; }} onLongPress={(e) => { const [lon, lat] = e.nativeEvent.lngLat; onLongPress?.(lat, lon); }}>
    <Camera ref={cam} initialViewState={{ bounds: b, padding }} minZoom={7} maxZoom={18} />
    <GeoJSONSource id="ski" data={geo}>
      <Layer id="lift" type="line" filter={['==', ['get', 'k'], 'lift']} style={{ lineColor: t.dark ? '#C6E9FA' : '#17385C', lineWidth: 1.8, lineDasharray: [3, 1.6], lineOpacity: track ? 0.45 : 1 }} />
      <Layer id="piste-h" type="line" filter={['==', ['get', 'k'], 'piste']} style={{ lineColor: '#fff', lineWidth: 6, lineOpacity: track ? 0.3 : 0.8, lineCap: 'round', lineJoin: 'round' }} />
      <Layer id="piste" type="line" filter={['==', ['get', 'k'], 'piste']} style={{ lineColor: ['get', 'color'], lineWidth: 3.2, lineOpacity: track ? 0.35 : 1, lineCap: 'round', lineJoin: 'round' }} />
      <Layer id="ski-n" type="symbol" minzoom={13.5} filter={['!=', ['get', 'n'], '']} style={{ ...text, symbolPlacement: 'line-center', textField: ['get', 'n'], textSize: 11.5, textColor: t.navy }} />
    </GeoJSONSource>
    {tr ? <GeoJSONSource id="track" data={tr}><Layer id="track-h" type="line" style={{ lineColor: '#fff', lineWidth: 9, lineCap: 'round', lineJoin: 'round' }} /><Layer id="track-l" type="line" style={{ lineColor: ['get', 'color'], lineWidth: 5, lineCap: 'round', lineJoin: 'round' }} /></GeoJSONSource> : null}
    {me ? <Marker id="me" lngLat={[me.lon, me.lat]} anchor="center"><View><Dot size={26} /></View></Marker> : null}
    {meetings.map((m) => <Marker key={m.id} id={m.id} lngLat={[m.lon, m.lat]} anchor="bottom"><View><MeetPin m={m} /></View></Marker>)}
    {people.map((p) => <Marker key={p.id} id={p.id} lngLat={[p.lon, p.lat]} anchor="bottom-left" offset={[-21, 8]}><Pressable accessibilityRole="button" onPress={() => onPerson?.(p.id)}><PersonPin p={p} /></Pressable></Marker>)}
    {cursor ? <Marker id="cursor" lngLat={[cursor.lon, cursor.lat]} anchor="center"><View><Dot /></View></Marker> : null}
  </Map></View>;
}
