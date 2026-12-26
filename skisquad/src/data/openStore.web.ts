import { MemoryStore, type LocalStore } from './store';
/** Podgląd w przeglądarce: dane w pamięci, ustawienia urządzenia w localStorage. */
class WebDeviceStore extends MemoryStore {
  async get(k: string) { try { const v = localStorage.getItem('skisquad:' + k); return v ? JSON.parse(v) : null; } catch { return null; } }
  async set(k: string, v: unknown) { try { if (v == null) localStorage.removeItem('skisquad:' + k); else localStorage.setItem('skisquad:' + k, JSON.stringify(v)); } catch {} }
}
const m = new Map<string, LocalStore>();
export async function openStore(scope: string): Promise<LocalStore> { let s = m.get(scope); if (!s) m.set(scope, (s = scope === 'device' ? new WebDeviceStore() : new MemoryStore())); return s; }
