import { expect, test } from 'vitest';
import { mergeCoarse } from '../../src/core/coarse';
// 10 minut pod górę i 4 minuty w dół przy słabym zasięgu: co trzeci pomiar z nadajników
const track = (length: number, drop: number) => Array.from({ length: 169 }, (_, i) => { const t = i * 5, k = t <= 600 ? t / 600 : 1 - (t - 600) / 240, bad = i % 3 === 0; return { t: 1_800_000_000_000 + t * 1000, lat: 49.2 + ((1 - k) * length) / 111195, lon: 20.2, alt: 800 + drop * k, acc: bad ? 300 : 15, spd: bad ? null : 10 }; });
const runs = (length: number, drop: number) => mergeCoarse([], track(length, drop)).filter((s) => s.type === 'run').length;
test('przy słabym GPS droga w dół to nie zjazd, a łagodna niebieska trasa tak', () => { expect(runs(2200, 128)).toBe(0); expect(runs(2200, 310)).toBe(1); expect(runs(900, 140)).toBe(1); });
