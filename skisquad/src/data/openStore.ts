import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { SqlStore, type LocalStore, type Sql } from './store';

const wrap = (d: SQLiteDatabase): Sql => ({
  exec: (s) => d.execAsync(s),
  run: async (s, p = []) => { await d.runAsync(s, p as any[]); },
  all: (s, p = []) => d.getAllAsync(s, p as any[]) as Promise<any[]>,
  tx: (f) => d.withTransactionAsync(f),
});
const open = new Map<string, Promise<LocalStore>>();
/** scope: 'demo' | id użytkownika | 'device' (ustawienia urządzenia, aktywna sesja). */
export function openStore(scope: string): Promise<LocalStore> {
  let s = open.get(scope);
  if (!s) {
    s = openDatabaseAsync(`skisquad-${scope.replace(/[^a-z0-9-]/gi, '')}.db`).then((d) => SqlStore.open(wrap(d)));
    s.catch(() => open.delete(scope));
    open.set(scope, s);
  }
  return s;
}
