import { expect, test } from 'vitest';
import { newDay, places } from '../../src/core/places';
const H = 3600_000, d0 = new Date(2027, 0, 1, 16).getTime(), at = (h: number, lat: number) => ({ t: d0 + h * H, lat, lon: 20, alt: 700, acc: 5, spd: 0 });
const near = (q: { lat: number }, cur: string | null) => (cur === 'A' && q.lat < 2 ? 'A' : q.lat < 1 ? 'A' : q.lat < 3 ? 'B' : null);
test('ślad przez całą dobę: osobno każdy dzień i każda góra, dojazd odpada', () => {
  const p = [...Array.from({ length: 160 }, (_, i) => at(i / 10, 0.5)), at(16.1, 9), at(16.2, 9), ...Array.from({ length: 20 }, (_, i) => at(16.3 + i / 10, 2.5))], r = places(p, near);
  expect(r.map((x) => [x.resort, new Date(x.points[0].t).getHours()])).toEqual([['A', 16], ['A', 4], ['B', 8]]); expect(r.reduce((n, x) => n + x.points.length, 0)).toBe(p.length - 2);
});
test('sąsiedni ośrodek nie przerywa jazdy, przerwa ponad pół godziny tak, a krótkiej nocnej jazdy nie dzielimy', () => {
  expect(places([at(0, 0.5), at(0.1, 1.5), at(0.2, 0.5)], near)).toHaveLength(1); expect(places([at(0, 0.5), at(1, 0.5)], near)).toHaveLength(2); expect(places([at(0, 0.5), at(1, 0.5)], near, Infinity)).toHaveLength(1);
  const n = new Date(2027, 0, 2, 3).getTime(); expect(newDay(n, n + 2 * H)).toBe(false); expect(newDay(n, n + 5 * H)).toBe(true);
});
test('ośrodek mijany po drodze nie zakłada jazdy', () => {
  const p = [...Array.from({ length: 20 }, (_, i) => at(i / 10, 0.5)), at(2.2, 2.5), at(2.3, 2.5), ...Array.from({ length: 20 }, (_, i) => at(2.4 + i / 10, 0.5))];
  expect(places(p, near).map((x) => x.resort)).toEqual(['A', 'A']); expect(places(p.slice(0, 22), near).map((x) => x.resort)).toEqual(['A', 'B']); // jeszcze nie wiadomo, czy to tylko przejazd
});
