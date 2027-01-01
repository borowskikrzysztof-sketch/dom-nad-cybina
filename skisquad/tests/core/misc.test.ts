import { readFileSync } from 'node:fs';
import { newYear } from '../../src/core/greeting';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../../src/core/achievements';
import { balances, settle, splitEven, type Expense } from '../../src/core/expenses';
import * as f from '../../src/core/format';
import { toGpx } from '../../src/core/gpx';
import { makeProjector } from '../../src/core/projection';
import { bialka, T0 } from './helpers';

const ex = (o: Partial<Expense>): Expense => ({ id: 'x', tripId: 't', title: 'x', amount: 0, currency: 'PLN', paidBy: 'a', createdBy: 'a', settlement: false, createdAt: 0, shares: [], ...o });
describe('rozliczenia', () => {
  it('podział co do grosza', () => { for (const [n, c] of [[3, 10000], [7, 9999], [4, 1]]) expect(splitEven(c, Array.from({ length: n }, (_, i) => `${i}`)).reduce((a, x) => a + x.cents, 0)).toBe(c); });
  it('przelewy zerują salda', () => {
    const u = ['a', 'b', 'c', 'd'], b = balances([ex({ amount: 40001, shares: splitEven(40001, u) }), ex({ amount: 12000, paidBy: 'b', shares: splitEven(12000, ['b', 'c', 'd']) })]);
    expect([...b.values()].reduce((x, y) => x + y, 0)).toBe(0);
    const s = settle(new Map(b)); expect(s.length).toBeLessThanOrEqual(3);
    for (const t of s) { b.set(t.from, b.get(t.from)! + t.cents); b.set(t.to, b.get(t.to)! - t.cents); }
    expect([...b.values()].every((v) => v === 0)).toBe(true);
  });
});
describe('formatowanie', () => {
  it('liczby i odmiana', () => { expect(f.speed(19)).toBe('68,4'); expect(f.num(12345.6)).toBe('12 345,6'); expect(f.clock(5076)).toBe('01:24:36'); expect([1, 2, 5, 12, 22, 24, 98].map(f.runsWord)).toEqual(['zjazd', 'zjazdy', 'zjazdów', 'zjazdów', 'zjazdy', 'zjazdy', 'zjazdów']); });
  it('sezon', () => { expect(f.seasonOf(new Date(2026, 0, 5))).toBe(2025); expect(f.seasonOf(new Date(2026, 11, 5))).toBe(2026); expect(f.seasonLabel(2025)).toBe('2025/26'); expect(f.dateRange('2026-01-30', '2026-02-02')).toBe('30 stycznia – 2 lutego 2026'); });
});
it('GPX jest poprawny i ucieka znaki specjalne', () => { const g = toGpx('A & <B>', [{ name: 'Zjazd 1', points: [{ t: T0, lat: 49, lon: 20, alt: 900, acc: 5, spd: 10 }] }]); expect(g).toContain('A &#38; &#60;B&#62;'); expect(g).toContain('<ele>900.0</ele><time>2026-01-17T08:00:00.000Z</time>'); });
it('panorama: szczyt Kotelnicy leży na obrazie wyżej niż dolna stacja', () => {
  const p = makeProjector(JSON.parse(readFileSync(new URL('../../assets/data/bialka-camera.json', import.meta.url), 'utf8')));
  const l = bialka.lifts.filter((x) => x.t === 'chair_lift' && p.contains(x.c[0][1], x.c[0][0]) && x.c[0][0] > 20.084); let seen = 0;
  for (const x of l) { const a = p.project(x.c[0][1], x.c[0][0])!, b = p.project(x.c[x.c.length - 1][1], x.c[x.c.length - 1][0])!; if (a && b && a.x > 0 && a.x < p.width && a.y < p.height) { seen++; expect(b.y).toBeLessThan(a.y); } }
  expect(seen).toBeGreaterThan(0); expect(p.elevation(49.384, 20.081)).toBeGreaterThan(880);
});
it('katalog osiągnięć w aplikacji i w SQL jest identyczny', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261226100000_schema.sql', import.meta.url), 'utf8');
  for (const a of ACHIEVEMENTS) expect(sql).toContain(`('${a.id}','${a.title}','${a.description}','${a.metric}',${a.threshold},`);
});
it('życzenia noworoczne tylko od 1 do 6 stycznia', () => {
  const at = (m: number, d: number, h = 0) => newYear(new Date(2027, m, d, h).getTime());
  expect(at(0, 1)).toBe(2027); expect(at(0, 6, 23)).toBe(2027); expect(at(0, 7)).toBe(null); expect(at(11, 31, 23)).toBe(null);
});
