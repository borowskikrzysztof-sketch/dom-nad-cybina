import type { StyleSpecification } from '@maplibre/maplibre-react-native';
/** Zimowy styl mapy: dane OpenFreeMap (bez klucza i opłat) + rzeźba terenu z AWS Terrain Tiles. */
export const OFM_STYLE = 'https://tiles.openfreemap.org/styles/positron';
export function winterStyle(dark: boolean): StyleSpecification {
  const c = dark ? { bg: '#0B2743', wood: '#123B58', water: '#0A3E66', road: '#2C5674', text: '#D9EEFA', halo: '#0B2743', build: '#1A4362', sh: '#02101F', hl: '#5E8FB2' } : { bg: '#F2F9FE', wood: '#C9E0EA', water: '#9BD0EE', road: '#FFFFFF', text: '#164E75', halo: '#FFFFFF', build: '#DCE9F2', sh: '#3E6C93', hl: '#FFFFFF' };
  const name: any = ['coalesce', ['get', 'name:pl'], ['get', 'name']];
  return {
    version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { ofm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Mapzen, SRTM, EU-DEM' } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': c.bg } },
      { id: 'wood', type: 'fill', source: 'ofm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': c.wood, 'fill-opacity': 0.85 } },
      { id: 'hills', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.55, 'hillshade-shadow-color': c.sh, 'hillshade-highlight-color': c.hl, 'hillshade-accent-color': c.sh } },
      { id: 'water', type: 'fill', source: 'ofm', 'source-layer': 'water', paint: { 'fill-color': c.water } },
      { id: 'stream', type: 'line', source: 'ofm', 'source-layer': 'waterway', paint: { 'line-color': c.water, 'line-width': 1.2 } },
      { id: 'build', type: 'fill', source: 'ofm', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': c.build } },
      { id: 'road', type: 'line', source: 'ofm', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 15, 4] } },
      { id: 'peak', type: 'symbol', source: 'ofm', 'source-layer': 'mountain_peak', minzoom: 11, layout: { 'text-field': ['format', name, {}, '\n', {}, ['concat', ['to-string', ['get', 'ele']], ' m'], { 'font-scale': 0.85 }], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.4 } },
      { id: 'place', type: 'symbol', source: 'ofm', 'source-layer': 'place', layout: { 'text-field': name, 'text-font': ['Noto Sans Bold'], 'text-size': 13 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.6 } },
    ],
  } as StyleSpecification;
}
