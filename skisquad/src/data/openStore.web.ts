import type { GpsPoint, Run, Session } from '../core/types';
import { MemoryStore, type LocalStore } from './store';
/** Ustawienia urządzenia: localStorage. */
class WebDeviceStore extends MemoryStore {
  async get(k: string) { try { const v = localStorage.getItem('skisquad:' + k); return v ? JSON.parse(v) : null; } catch { return null; } }
  async set(k: string, v: unknown) { try { if (v == null) localStorage.removeItem('skisquad:' + k); else localStorage.setItem('skisquad:' + k, JSON.stringify(v)); } catch {} }
}
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** Konto w przeglądarce: praca w pamięci, każda zmiana od razu w IndexedDB – jazda przetrwa zamknięcie karty. */
export class WebStore extends MemoryStore {
  private constructor(private db: IDBDatabase) { super(); }
  static async open(scope: string) {
    const rq = indexedDB.open(`skisquad-${scope}`, 1); rq.onupgradeneeded = () => { rq.result.createObjectStore('d'); };
    const st = new WebStore(await done(rq)), os = st.db.transaction('d').objectStore('d'), [keys, vals] = await Promise.all([done(os.getAllKeys()), done(os.getAll())]);
    for (let i = 0; i < keys.length; i++) {
      const k = String(keys[i]), v = vals[i];
      if (k.startsWith('p:')) await MemoryStore.prototype.addPoints.call(st, k.split(':')[1], v);
      else if (k === 's') for (const x of v) st.s.set(x.id, x); else if (k === 'r') st.r = v; else if (k === 'kv') st.kv = new Map(v); else if (k === 'q') { st.q = v; st.n = 1 + Math.max(0, ...v.map((x: { id: number }) => x.id)); }
    }
    return st;
  }
  private write(f: (o: IDBObjectStore) => void) { return new Promise<void>((ok, no) => { const t = this.db.transaction('d', 'readwrite'); f(t.objectStore('d')); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(new Error('Brak miejsca w pamięci przeglądarki')); }); }
  private save(...w: ('s' | 'r' | 'kv' | 'q')[]) { return this.write((o) => { for (const k of w) o.put(k === 's' ? [...this.s.values()] : k === 'kv' ? [...this.kv] : this[k], k); }); }
  async addPoints(sid: string, p: readonly GpsPoint[]) { if (!p.length) return; await super.addPoints(sid, p); await this.write((o) => { for (let i = 0; i < p.length; i += 500) o.put(p.slice(i, i + 500), `p:${sid}:${p[i].t}`); }); }
  async saveSession(s: Session) { await super.saveSession(s); await this.save('s'); }
  async deleteSession(id: string) { await super.deleteSession(id); await this.write((o) => { o.delete(IDBKeyRange.bound(`p:${id}:`, `p:${id}:~`)); }); await this.save('s', 'r', 'q'); }
  async replaceRuns(sid: string, runs: readonly Run[]) { await super.replaceRuns(sid, runs); await this.save('r'); }
  async set(k: string, v: unknown) { await super.set(k, v); await this.save('kv'); }
  async enqueue(kind: string, key: string, p: unknown) { await super.enqueue(kind, key, p); await this.save('q'); }
  async dequeue(id: number, rev: number) { await super.dequeue(id, rev); await this.save('q'); }
  async postpone(id: number, a: number, n: number, e: string) { await super.postpone(id, a, n, e); await this.save('q'); }
  async wipe() { await super.wipe(); await this.write((o) => { o.clear(); }); }
}
const m = new Map<string, Promise<LocalStore>>();
export function openStore(scope: string): Promise<LocalStore> {
  let s = m.get(scope); if (s) return s;
  // demo jest zawsze świeże; tryb prywatny bez IndexedDB → pamięć (dane i tak trafiają na serwer)
  s = scope === 'device' ? Promise.resolve(new WebDeviceStore()) : scope === 'demo' || typeof indexedDB === 'undefined' ? Promise.resolve(new MemoryStore()) : WebStore.open(scope).catch(() => new MemoryStore());
  m.set(scope, s); return s;
}
