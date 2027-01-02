import { expect, it } from 'vitest';
import { isAbandoned } from '../../src/core/chunks';

it('wznowienie po zabiciu procesu: krótka przerwa bez pytania, długa z pytaniem', () => {
  const M = 60_000, s = { startedAt: 0, pauses: [] as [number, number | null][] };
  expect(isAbandoned(60 * M, s, 65 * M)).toBe(false); expect(isAbandoned(60 * M, s, 71 * M)).toBe(true);
  expect(isAbandoned(null, s, 5 * M)).toBe(false); expect(isAbandoned(null, s, 11 * M)).toBe(true);
  expect(isAbandoned(60 * M, { ...s, pauses: [[61 * M, 120 * M]] }, 125 * M)).toBe(false);
});
