import type { Run } from '../core/types';
import type { Backend } from './backend';
import type { LocalStore } from './store';
/** Zjazdy wpisane na serwerze z innego źródła (np. trening Apple Watch) są ważniejsze niż rozpoznane z GPS w tych samych godzinach. */
const isAdded = (r: Run) => r.flags.includes('added');
export const uncovered = <T extends { start: number; end: number }>(runs: T[], all: readonly Run[]): T[] => { const a = all.filter(isAdded); return a.length ? runs.filter((r) => !a.some((x) => x.start < r.end && x.end > r.start)) : runs; };
/** Po pobraniu historii: usuwa z telefonu zdublowane zjazdy z GPS. Sam ślad zostaje. */
export async function dropCovered(st: LocalStore) {
  const all = await st.runs(), gps = all.filter((r) => !isAdded(r)), keep = new Set(uncovered(gps, all)), ids = new Set(gps.filter((r) => !keep.has(r)).map((r) => r.sessionId));
  for (const id of ids) await st.replaceRuns(id, all.filter((r) => r.sessionId === id && (isAdded(r) || keep.has(r))));
}
/**
 * Dociąga z serwera jazdy, których nie ma w telefonie, oraz odświeża dopisane (bez śladu), bo te zmieniają się tylko na serwerze.
 * Zwraca true, gdy coś się zmieniło.
 */
export async function pullServer(b: Backend, st: LocalStore): Promise<boolean> {
  const runs = await st.runs(), known: string[] = [];
  for (const s of await st.sessions()) { const own = runs.filter((r) => r.sessionId === s.id); if (!own.length || !own.every(isAdded) || (await st.points(s.id)).length) known.push(s.id); }
  const got = await b.pullHistory(known), gone = new Set((await st.queue(9e15)).filter((q) => q.kind === 'session-delete').map((q) => q.key)); let changed = false;
  const sig = (r: readonly Run[]) => JSON.stringify([...r].sort((x, y) => x.start - y.start).map((x) => [x.id, x.start, x.end, x.distance, x.maxSpeed, x.verified, x.flags]));
  for (const h of got) {
    const id = h.session.id; if (gone.has(id)) continue; // usunięta w telefonie, serwer jeszcze o tym nie wie
    if ((await st.session(id)) && sig((await st.runs()).filter((r) => r.sessionId === id)) === sig(h.runs)) continue;
    await st.addPoints(id, h.points); await st.saveSession(h.session); await st.replaceRuns(id, h.runs); changed = true;
  }
  if (changed) await dropCovered(st); return changed;
}
/** Serwer odrzucił zjazd z powodu innego w tych samych godzinach: zwykle dopisanego z zegarka, którego telefon jeszcze nie zna. */
export const hasOverlap = async (st: LocalStore) => (await st.runs(Date.now() - 48 * 3600_000)).some((r) => r.flags.includes('overlap'));
