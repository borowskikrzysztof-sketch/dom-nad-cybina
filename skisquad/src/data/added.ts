import type { Run } from '../core/types';
import type { LocalStore } from './store';
/** Zjazdy wpisane na serwerze z innego źródła (np. trening Apple Watch) są ważniejsze niż rozpoznane z GPS w tych samych godzinach. */
const isAdded = (r: Run) => r.flags.includes('added');
export const uncovered = <T extends { start: number; end: number }>(runs: T[], all: readonly Run[]): T[] => { const a = all.filter(isAdded); return a.length ? runs.filter((r) => !a.some((x) => x.start < r.end && x.end > r.start)) : runs; };
/** Po pobraniu historii: usuwa z telefonu zdublowane zjazdy z GPS. Sam ślad zostaje. */
export async function dropCovered(st: LocalStore) {
  const all = await st.runs(), gps = all.filter((r) => !isAdded(r)), keep = new Set(uncovered(gps, all)), ids = new Set(gps.filter((r) => !keep.has(r)).map((r) => r.sessionId));
  for (const id of ids) await st.replaceRuns(id, all.filter((r) => r.sessionId === id && (isAdded(r) || keep.has(r))));
}
