import { toGpx } from '../../src/core/gpx';
import { simulateDay } from '../../src/core/simulator';
import { resortById } from '../../src/services/resorts';
/** Dzień na nartach jako plik GPX dla testu w przeglądarce. */
export const gpx = () => toGpx('d', [{ name: 'd', points: simulateDay(resortById('bialka')!, Date.now() - 30 * 3600_000, 3, { seed: 11, skill: 0.6 }).points }]);
/** Ten sam dzień jako surowe punkty (dla śladu z Overland), co 2 s. */
export const track = () => simulateDay(resortById('bialka')!, Date.now() - 30 * 3600_000, 2, { seed: 12, skill: 0.6 }).points.filter((_, i) => i % 2 === 0);
