import type { Run } from '../core/types';
import type { Expense } from '../core/expenses';
import { analyze } from '../core/engine';
import { repairAltitude } from '../core/filter';
import { thinForUpload } from '../core/stats';
import type { MapContext } from '../core/classify';
import type { Backend } from './backend';
import type { LocalStore } from './store';

export type SyncResult = { sent: number; failed: number; left: number };
/** Rosnące odstępy ponowień: 15 s, 30 s, 1 min … maks. 30 min. */
export const backoff = (attempt: number) => Math.min(1_800_000, 15_000 * 2 ** Math.min(attempt, 7));
const PERMANENT = /Brak dostępu|przyszłości|Suma udziałów|spoza ekipy|Za dużo/;

let running: Promise<SyncResult> | null = null;
/** Opróżnia kolejkę offline. Jednocześnie działa najwyżej jedna synchronizacja. */
export function syncAll(store: LocalStore, backend: Backend, ctxFor: (resortId: string | null) => MapContext, force = false): Promise<SyncResult> {
  return (running ??= run(store, backend, ctxFor, force).finally(() => { running = null; }));
}
async function run(store: LocalStore, backend: Backend, ctxFor: (id: string | null) => MapContext, force: boolean): Promise<SyncResult> {
  let sent = 0, failed = 0;
  for (const q of await store.queue(force ? 9e15 : Date.now())) {
    try {
      if (q.kind === 'session') await syncOne(store, backend, q.key, ctxFor);
      else if (q.kind === 'session-delete') await backend.deleteSession(q.key);
      else if (q.kind === 'expense') await backend.addExpense(q.payload as Expense);
      await store.dequeue(q.id, q.rev); sent++;
    } catch (e: any) {
      const msg = String(e?.message ?? e), a = q.attempts + 1;
      failed++;
      await store.postpone(q.id, a, Date.now() + (PERMANENT.test(msg) ? 86_400_000 : backoff(a)), msg);
    }
  }
  return { sent, failed, left: await store.queueSize() };
}
async function syncOne(store: LocalStore, backend: Backend, id: string, ctxFor: (id: string | null) => MapContext) {
  const s = await store.session(id);
  if (!s || s.status !== 'finished') return;
  const ctx = ctxFor(s.resortId), pts = repairAltitude(await store.points(id), ctx), a = analyze(pts, ctx, s.overrides);
  const local = (await store.runs()).filter((r) => r.sessionId === id);
  const res = await backend.syncSession(s, thinForUpload(pts, a.segments), local, a.segments);
  const by = new Map(res.map((r) => [r.id, r]));
  // odczyt po wysyłce: użytkownik mógł w międzyczasie zmienić klasyfikację
  const now: Run[] = (await store.runs()).filter((r) => r.sessionId === id);
  await store.replaceRuns(id, now.map((r) => { const v = by.get(r.id); return v ? { ...r, verified: v.verified, flags: v.flags } : r; }));
  const cur = await store.session(id);
  if (cur) await store.saveSession({ ...cur, synced: true });
}
