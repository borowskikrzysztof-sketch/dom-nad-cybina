import type { GpsPoint, Run, Session } from '../core/types';

/** Lokalny magazyn danych jednego konta (offline-first). Każde konto i tryb demo mają OSOBNY plik bazy. */
export interface LocalStore {
  addPoints(sessionId: string, p: readonly GpsPoint[]): Promise<void>;
  points(sessionId: string, from?: number, to?: number): Promise<GpsPoint[]>;
  saveSession(s: Session): Promise<void>;
  session(id: string): Promise<Session | null>;
  sessions(): Promise<Session[]>;
  deleteSession(id: string): Promise<void>;
  replaceRuns(sessionId: string, runs: readonly Run[]): Promise<void>;
  runs(from?: number, to?: number): Promise<Run[]>;
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  enqueue(kind: string, key: string, payload: unknown): Promise<void>;
  queue(now?: number): Promise<QueueItem[]>;
  queueSize(): Promise<number>;
  dequeue(id: number, rev: number): Promise<void>;
  postpone(id: number, attempts: number, nextAt: number, error: string): Promise<void>;
  wipe(): Promise<void>;
}
export type QueueItem = { id: number; rev: number; kind: string; key: string; payload: any; attempts: number; error: string | null };

export interface Sql {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: unknown[]): Promise<void>;
  all<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  tx(f: () => Promise<void>): Promise<void>;
}
const MIGRATIONS = [`
create table points(session_id text not null, t integer not null, lat real not null, lon real not null, alt real, acc real not null, spd real, hdg real, baro real, mock integer not null default 0, primary key(session_id,t)) without rowid;
create table sessions(id text primary key, started_at integer not null, json text not null);
create table runs(id text primary key, session_id text not null, started_at integer not null, json text not null);
create index runs_t on runs(started_at); create index runs_s on runs(session_id);
create table kv(k text primary key, v text not null) without rowid;
create table outbox(id integer primary key autoincrement, rev integer not null default 1, kind text not null, key text not null, payload text not null, attempts integer not null default 0, next_at integer not null default 0, error text, unique(kind,key));
`];

export class SqlStore implements LocalStore {
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private db: Sql) {}
  static async open(db: Sql) {
    // WAL + synchronous=NORMAL: zapisane pomiary przetrwają zabicie procesu, a bateria nie cierpi od fsync co sekundę
    await db.exec('pragma journal_mode=WAL; pragma synchronous=NORMAL; pragma foreign_keys=on;');
    const v = (await db.all<{ user_version: number }>('pragma user_version'))[0].user_version;
    for (let i = v; i < MIGRATIONS.length; i++) await db.tx(async () => { await db.exec(MIGRATIONS[i]); await db.exec(`pragma user_version=${i + 1}`); });
    return new SqlStore(db);
  }
  /** Transakcje na jednym połączeniu muszą iść po kolei. */
  private lock<T>(f: () => Promise<T>): Promise<T> { const r = this.chain.then(f, f); this.chain = r.catch(() => {}); return r; }
  addPoints(sid: string, p: readonly GpsPoint[]) {
    if (!p.length) return Promise.resolve();
    return this.lock(() => this.db.tx(async () => {
      for (let i = 0; i < p.length; i += 80) {
        const c = p.slice(i, i + 80);
        await this.db.run(`insert or ignore into points values ${c.map(() => '(?,?,?,?,?,?,?,?,?,?)').join(',')}`, c.flatMap((q) => [sid, q.t, q.lat, q.lon, q.alt, q.acc, q.spd, q.hdg ?? null, q.baro ?? null, q.mock ? 1 : 0]));
      }
    }));
  }
  async points(sid: string, from = 0, to = 9e15) {
    return (await this.db.all('select * from points where session_id=? and t between ? and ? order by t', [sid, from, to])).map((r) => ({ t: r.t, lat: r.lat, lon: r.lon, alt: r.alt, acc: r.acc, spd: r.spd, hdg: r.hdg, baro: r.baro, ...(r.mock ? { mock: true } : {}) }));
  }
  saveSession(s: Session) { return this.lock(() => this.db.run('insert into sessions values(?,?,?) on conflict(id) do update set started_at=excluded.started_at, json=excluded.json', [s.id, s.startedAt, JSON.stringify(s)])); }
  async session(id: string) { const r = await this.db.all('select json from sessions where id=?', [id]); return r[0] ? JSON.parse(r[0].json) : null; }
  async sessions() { return (await this.db.all('select json from sessions order by started_at desc')).map((r) => JSON.parse(r.json)); }
  deleteSession(id: string) { return this.lock(() => this.db.tx(async () => { for (const t of ['points', 'runs']) await this.db.run(`delete from ${t} where session_id=?`, [id]); await this.db.run('delete from sessions where id=?', [id]); await this.db.run("delete from outbox where kind='session' and key=?", [id]); })); }
  replaceRuns(sid: string, runs: readonly Run[]) { return this.lock(() => this.db.tx(async () => { await this.db.run('delete from runs where session_id=?', [sid]); for (const r of runs) await this.db.run('insert or replace into runs values(?,?,?,?)', [r.id, sid, r.start, JSON.stringify(r)]); })); }
  async runs(from = 0, to = 9e15) { return (await this.db.all('select json from runs where started_at>=? and started_at<? order by started_at desc', [from, to])).map((r) => JSON.parse(r.json)); }
  async get(k: string) { const r = await this.db.all('select v from kv where k=?', [k]); return r[0] ? JSON.parse(r[0].v) : null; }
  set(k: string, v: unknown) { return this.lock(() => (v === undefined || v === null ? this.db.run('delete from kv where k=?', [k]) : this.db.run('insert into kv values(?,?) on conflict(k) do update set v=excluded.v', [k, JSON.stringify(v)]))); }
  enqueue(kind: string, key: string, p: unknown) { return this.lock(() => this.db.run('insert into outbox(kind,key,payload) values(?,?,?) on conflict(kind,key) do update set payload=excluded.payload, rev=rev+1, attempts=0, next_at=0', [kind, key, JSON.stringify(p)])); }
  async queue(now = Date.now()) { return (await this.db.all('select * from outbox where next_at<=? order by id', [now])).map((r) => ({ id: r.id, rev: r.rev, kind: r.kind, key: r.key, payload: JSON.parse(r.payload), attempts: r.attempts, error: r.error })); }
  async queueSize() { return (await this.db.all('select count(*) n from outbox'))[0].n; }
  /** Usuwa tylko, jeśli w trakcie wysyłki nie doszła nowsza wersja. */
  dequeue(id: number, rev: number) { return this.lock(() => this.db.run('delete from outbox where id=? and rev=?', [id, rev])); }
  postpone(id: number, a: number, next: number, e: string) { return this.lock(() => this.db.run('update outbox set attempts=?, next_at=?, error=? where id=?', [a, next, e, id])); }
  wipe() { return this.lock(() => this.db.tx(async () => { for (const t of ['points', 'runs', 'sessions', 'kv', 'outbox']) await this.db.run(`delete from ${t}`); })); }
}

/** Wersja w pamięci: podgląd w przeglądarce i testy. */
export class MemoryStore implements LocalStore {
  protected p = new Map<string, Map<number, GpsPoint>>(); protected s = new Map<string, Session>(); protected r: Run[] = []; protected kv = new Map<string, string>(); protected q: (QueueItem & { next: number })[] = []; protected n = 1;
  async addPoints(sid: string, p: readonly GpsPoint[]) { let m = this.p.get(sid); if (!m) this.p.set(sid, (m = new Map())); for (const q of p) if (!m.has(q.t)) m.set(q.t, q); }
  async points(sid: string, a = 0, b = 9e15) { return [...(this.p.get(sid)?.values() ?? [])].filter((q) => q.t >= a && q.t <= b).sort((x, y) => x.t - y.t); }
  async saveSession(s: Session) { this.s.set(s.id, JSON.parse(JSON.stringify(s))); }
  async session(id: string) { return this.s.get(id) ?? null; }
  async sessions() { return [...this.s.values()].sort((a, b) => b.startedAt - a.startedAt); }
  async deleteSession(id: string) { this.p.delete(id); this.s.delete(id); this.r = this.r.filter((x) => x.sessionId !== id); this.q = this.q.filter((x) => !(x.kind === 'session' && x.key === id)); }
  async replaceRuns(sid: string, runs: readonly Run[]) { this.r = [...this.r.filter((x) => x.sessionId !== sid), ...runs]; }
  async runs(a = 0, b = 9e15) { return this.r.filter((x) => x.start >= a && x.start < b).sort((x, y) => y.start - x.start); }
  async get(k: string) { const v = this.kv.get(k); return v ? JSON.parse(v) : null; }
  async set(k: string, v: unknown) { if (v === undefined || v === null) this.kv.delete(k); else this.kv.set(k, JSON.stringify(v)); }
  async enqueue(kind: string, key: string, payload: unknown) { const e = this.q.find((x) => x.kind === kind && x.key === key); payload = JSON.parse(JSON.stringify(payload)); if (e) Object.assign(e, { payload, rev: e.rev + 1, attempts: 0, next: 0 }); else this.q.push({ id: this.n++, rev: 1, kind, key, payload, attempts: 0, error: null, next: 0 }); }
  async queue(now = Date.now()) { return this.q.filter((x) => x.next <= now).map((x) => ({ ...x })); }
  async queueSize() { return this.q.length; }
  async dequeue(id: number, rev: number) { this.q = this.q.filter((x) => !(x.id === id && x.rev === rev)); }
  async postpone(id: number, attempts: number, next: number, error: string) { const e = this.q.find((x) => x.id === id); if (e) Object.assign(e, { attempts, next, error }); }
  async wipe() { this.p.clear(); this.s.clear(); this.r = []; this.kv.clear(); this.q = []; }
}
