import { OfflineManager } from '@maplibre/maplibre-react-native';
import type { Resort } from '../core/types';
import { OFM_STYLE } from './style';
/** Pakiet offline jednego ośrodka (ok. 5–20 MB): kafle wektorowe OpenFreeMap © OpenStreetMap contributors. */
export async function downloadResort(r: Resort, onProgress: (p: number) => void) {
  await removeResort(r.id); const m = 0.02;
  return new Promise<void>((ok, fail) => { OfflineManager.createPack({ mapStyle: OFM_STYLE, bounds: [r.bbox[0] - m, r.bbox[1] - m, r.bbox[2] + m, r.bbox[3] + m], minZoom: 8, maxZoom: 14, metadata: { resort: r.id } }, (_p, s) => { onProgress(Math.min(1, (s.percentage ?? 0) / 100)); if ((s.percentage ?? 0) >= 100) ok(); }, (_p, e) => fail(new Error(e.message))).catch(fail); });
}
export async function removeResort(id: string) { for (const p of await OfflineManager.getPacks()) if (p.metadata?.resort === id) await OfflineManager.deletePack(p.id); }
export async function isDownloaded(id: string) { return (await OfflineManager.getPacks()).some((p) => p.metadata?.resort === id); }
export const offlineSupported = true;
