import { expect, test } from 'vitest';
import { analyze } from '../../src/core/engine';
import { fromGpx, toGpx } from '../../src/core/gpx';
import { simulateDay } from '../../src/core/simulator';
import { resortById } from '../../src/services/resorts';
const r = resortById('bialka')!, day = simulateDay(r, Date.UTC(2026, 11, 20, 8), 4, { seed: 5, skill: 0.6 }), real = day.truth.filter((x) => x.type === 'run');
test('GPX z innej aplikacji (bez prędkości) daje te same zjazdy', () => {
  const xml = toGpx('x', [{ name: 'a', points: day.points }]).replace(/<extensions>.*?<\/extensions>/g, ''), p = fromGpx(xml), a = analyze(p, r);
  expect(p.length).toBe(day.points.length); expect(a.runs.length).toBe(real.length);
  const d = a.runs.reduce((s, x) => s + x.distance, 0), t = real.reduce((s, x) => s + x.distance, 0); expect(Math.abs(d / t - 1)).toBeLessThan(0.15);
  for (const x of a.runs) expect(x.maxSpeed).toBeLessThan(35);
});
test('czyta różne zapisy, pomija punkty bez czasu i śmieci', () => {
  const p = fromGpx(`<gpx><trk><trkseg><trkpt lon='20.1' lat='49.4'><ele>900</ele><time>2026-12-20T10:00:01Z</time><hdop>1.5</hdop></trkpt><trkpt lat="49.4" lon="20.1"><ele>900</ele></trkpt><trkpt lat="149" lon="20"><time>2026-12-20T10:00:02Z</time></trkpt><trkpt lat="49.41" lon="20.1"><time>2026-12-20T10:00:00.000+00:00</time><extensions><ns3:speed>7.5</ns3:speed></extensions></trkpt></trkseg></trk></gpx>`);
  expect(p).toMatchObject([{ lat: 49.41, spd: 7.5, alt: null, acc: 8 }, { lat: 49.4, alt: 900, acc: 6, spd: null }]); expect(fromGpx('to nie jest gpx')).toEqual([]);
});
