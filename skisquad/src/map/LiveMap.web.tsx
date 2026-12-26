import type { Ref } from 'react';
import { CanvasMap } from './CanvasMap';
import type { MapHandle, MapProps } from './types';
/** Podgląd w przeglądarce nie ma natywnego MapLibre – pokazuje plan ośrodka rysowany lokalnie. */
export const LiveMap = (p: MapProps & { ref?: Ref<MapHandle> }) => <CanvasMap {...p} view="flat" />;
