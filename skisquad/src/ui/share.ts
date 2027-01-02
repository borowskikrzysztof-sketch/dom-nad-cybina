import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { toGpx } from '../core/gpx';
import type { GpsPoint } from '../core/types';
const safe = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^\w-]+/g, '_').slice(0, 60);
export async function shareText(name: string, text: string, mimeType: string, UTI?: string) {
  if (Platform.OS === 'web') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mimeType })); a.download = name; a.click(); return; }
  const f = new File(Paths.cache, name); if (f.exists) f.delete(); f.create(); f.write(text); await Sharing.shareAsync(f.uri, { mimeType, UTI });
}
export const shareGpx = (name: string, tracks: { name: string; points: readonly GpsPoint[] }[]) => shareText(`SkiSquad_${safe(name)}.gpx`, toGpx(name, tracks), 'application/gpx+xml', 'com.topografix.gpx');
