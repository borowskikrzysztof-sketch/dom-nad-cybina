import { analyze } from '../core/engine';
import type { Expense } from '../core/expenses';
import { splitEven } from '../core/expenses';
import { filterPoints } from '../core/filter';
import { addDays, dayKey, parseDay, seasonOf } from '../core/format';
import { rng, simulateDay } from '../core/simulator';
import type { Resort, Run, Session } from '../core/types';
import type { Backend, Group, Live, Meeting, Member, Notice, PersonStats, Photo, Profile, RankRow, Ranking, Scope, Skipass, Trip } from './backend';
import type { LocalStore } from './store';

/**
 * TRYB DEMONSTRACYJNY – całkowicie odcięty od sieci i prawdziwych danych: osobna baza (skisquad-demo.db),
 * identyfikatory z prefiksem „demo-" i brak jakiegokolwiek odwołania do Supabase.
 */
export const ME = 'demo-krzysztof';
export const DEMO_USERS = [
  { id: ME, name: 'Krzysztof', nickname: 'Kris', sport: 'ski', level: 'advanced', skill: 0.82 },
  { id: 'demo-patrycja', name: 'Patrycja', nickname: 'Pati', sport: 'ski', level: 'advanced', skill: 0.72 },
  { id: 'demo-michal', name: 'Michał', nickname: null, sport: 'snowboard', level: 'intermediate', skill: 0.66 },
  { id: 'demo-mateusz', name: 'Mateusz', nickname: 'Mati', sport: 'snowboard', level: 'beginner', skill: 0.4 },
] as const;
const GROUP = 'demo-ekipa';
/** Stok Kotelnicy widoczny na panoramie 3D. */
export const KOTELNICA: [number, number, number, number] = [20.0785, 49.3822, 20.1005, 49.3925];
type DemoRun = { user: string; t: number; distance: number; maxSpeed: number; drop: number; resort: string };
type State = { profile: Profile; groups: (Group & { ids: string[] })[]; roles: Record<string, Member['role']>; sharing: Record<string, boolean>; shareUntil: Record<string, number | null>; trips: Trip[]; meetings: (Meeting & { group: string })[]; expenses: Expense[]; photos: Photo[]; skipasses: Skipass[]; notices: Notice[]; achieved: Record<string, number> };
const uid = () => `demo-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export class DemoBackend implements Backend {
  readonly mode = 'demo' as const; readonly userId = ME;
  private st!: State; private friends: DemoRun[] = [];
  private constructor(private store: LocalStore, private resorts: Resort[], private now: () => number) {}
  static async open(store: LocalStore, resorts: Resort[], now = Date.now) {
    const d = new DemoBackend(store, resorts, now); const today = dayKey(now());
    d.st = (await store.get<State>('demo-state')) ?? d.seed(today);
    if ((await store.get('demo-day')) !== today) { d.st = d.seed(today); await d.seedHistory(today); await store.set('demo-day', today); await d.save(); }
    d.friends = d.seedFriends(today); return d;
  }
  private save() { return this.store.set('demo-state', this.st); }
  private seed(today: string): State {
    const t0 = this.now(), ids = DEMO_USERS.map((u) => u.id), trip = 'demo-wyjazd', start = addDays(today, -2);
    const e = (id: string, title: string, amount: number, by: string, h: number): Expense => ({ id, tripId: trip, title, amount, currency: 'PLN', paidBy: by, createdBy: by, settlement: false, createdAt: t0 - h * 3600_000, shares: splitEven(amount, ids) });
    return {
      profile: { id: ME, name: 'Krzysztof', nickname: 'Kris', avatar: 'demo:krzysztof', sport: 'ski', level: 'advanced', visibility: 'groups' },
      groups: [{ id: GROUP, name: 'Ekipa ICE', photo: null, createdBy: ME, members: 4, ids }], roles: { [ME]: 'admin' }, sharing: Object.fromEntries(ids.map((i) => [i, true])), shareUntil: {},
      trips: [{ id: trip, groupId: GROUP, name: `Białka Tatrzańska ${parseDay(today).getFullYear()}`, resortId: 'bialka', startsOn: start, endsOn: addDays(today, 2), createdBy: ME, members: ids },
        { id: 'demo-wyjazd-2', groupId: GROUP, name: 'Szczyrk – weekend', resortId: 'szczyrk', startsOn: addDays(today, -24), endsOn: addDays(today, -23), createdBy: ids[1], members: ids.slice(0, 3) }],
      meetings: [{ id: 'demo-m1', group: GROUP, label: 'Karczma przy dolnej stacji', lat: 49.38905, lon: 20.0971, at: parseDay(today).getTime() + 13 * 3600_000, by: ids[1] }],
      expenses: [e('demo-e1', 'Apartament – 4 noce', 184000, ME, 50), e('demo-e2', 'Paliwo', 32000, ids[2], 47), e('demo-e3', 'Zakupy spożywcze', 21450, ids[1], 30), e('demo-e4', 'Kolacja w karczmie', 28600, ids[3], 6)],
      photos: [['Widok z góry', 'demo:tatry', ids[1], 26], ['Pierwszy zjazd dnia', 'demo:stok', ME, 5]].map(([caption, url, u, h], i) => ({ id: `demo-f${i}`, tripId: trip, userId: u as string, url: url as string, caption: caption as string, createdAt: t0 - Number(h) * 3600_000 })),
      skipasses: [{ id: 'demo-s1', resortId: 'bialka', label: 'Karnet 5-dniowy', code: '7340 1182 0095', from: start, to: addDays(today, 2) }],
      notices: [{ id: 'demo-n1', type: 'meeting_point', title: 'Miejsce spotkania: Karczma przy dolnej stacji', body: 'Patrycja – godz. 13:00', data: { group_id: GROUP }, readAt: null, createdAt: t0 - 25 * 60_000 }, { id: 'demo-n2', type: 'expense', title: 'Nowy wydatek: Kolacja w karczmie', body: 'Mateusz dodaje 286,00 zł', data: { trip_id: trip }, readAt: null, createdAt: t0 - 6 * 3600_000 }, { id: 'demo-n3', type: 'achievement', title: 'Nowe osiągnięcie', body: 'Pierwsze 10 km', data: {}, readAt: t0 - 7200_000, createdAt: t0 - 28 * 3600_000 }],
      achieved: {},
    };
  }
  /** Własna historia: pełne symulowane ślady GPS przepuszczone przez PRAWDZIWY algorytm rozpoznawania. */
  private async seedHistory(today: string) {
    for (const s of await this.store.sessions()) if (s.id.startsWith('demo-h')) await this.store.deleteSession(s.id);
    const days: [string, number, number][] = [['bialka', 0, 14], ['bialka', -1, 10], ['bialka', -2, 8], ['szczyrk', -23, 7], ['szczyrk', -24, 6], ['jaworzyna', -38, 9]];
    for (const [rid, d, n] of days) {
      const r = this.resorts.find((x) => x.id === rid)!, id = `demo-h${d}`, start = parseDay(addDays(today, d)).getTime() + (8.6 + (d % 3) * 0.1) * 3600_000;
      const p = filterPoints(simulateDay(r, start, n, { seed: 100 - d, skill: 0.5, baro: true, area: rid === 'bialka' ? KOTELNICA : undefined }).points), a = analyze(p, r);
      const s: Session = { id, resortId: rid, tripId: d > -3 ? 'demo-wyjazd' : d > -30 ? 'demo-wyjazd-2' : null, startedAt: p[0].t, endedAt: p[p.length - 1].t, status: 'finished', pauses: [], totals: a.totals, overrides: [], synced: true };
      await this.store.addPoints(id, p); await this.store.saveSession(s);
      await this.store.replaceRuns(id, a.runs.map((x, i): Run => ({ ...x, id: `${id}-r${i}`, sessionId: id, resortId: rid, verified: true, flags: [] })));
      // oddaj wątek interfejsowi
      await new Promise((f) => setTimeout(f, 0));
    }
  }
  private seedFriends(today: string): DemoRun[] {
    const out: DemoRun[] = [];
    DEMO_USERS.slice(1).forEach((u, k) => { const r = rng(77 + k * 13); for (const [d, n, res] of [[0, 13 - k * 2, 'bialka'], [-1, 9 + k, 'bialka'], [-2, 7, 'bialka'], [-23, 6, 'szczyrk'], [-24, 5, 'szczyrk']] as const) { if (d < -20 && k === 2) continue; for (let i = 0; i < n; i++) out.push({ user: u.id, t: parseDay(addDays(today, d)).getTime() + (9 + i * 0.45) * 3600_000, distance: 900 + r() * 900 + u.skill * 250, maxSpeed: (30 + u.skill * 38 + r() * 9 - 4) / 3.6, drop: 120 + r() * 90, resort: res }); } });
    return out;
  }
  private name(id: string) { return id === ME ? this.st.profile.name : (DEMO_USERS.find((u) => u.id === id)?.name ?? 'Ktoś'); }
  private avatar(id: string) { return id === ME ? this.st.profile.avatar : `demo:${id.slice(5)}`; }
  async profile() { return { ...this.st.profile }; }
  async updateProfile(p: any) { Object.assign(this.st.profile, p); await this.save(); }
  async setAvatar(uri: string) { this.st.profile.avatar = uri; await this.save(); }
  async groups() { return this.st.groups.map(({ ids, ...g }) => ({ ...g, members: ids.length })); }
  async createGroup(name: string) { const id = uid(); this.st.groups.push({ id, name: name.trim(), photo: null, createdBy: ME, members: 1, ids: [ME] }); await this.save(); return id; }
  async updateGroup(id: string, p: { name?: string; photoUri?: string }) { const g = this.st.groups.find((x) => x.id === id)!; if (p.name) g.name = p.name; if (p.photoUri) g.photo = p.photoUri; await this.save(); }
  async deleteGroup(id: string) { this.st.groups = this.st.groups.filter((g) => g.id !== id); await this.save(); }
  async invite() { return 'ICEDEMQ2'; }
  async join(code: string) { if (code.replace(/\W/g, '').toUpperCase() !== 'ICEDEMQ2') throw new Error('W trybie demo działa tylko kod ICED-EMQ2'); return GROUP; }
  async members(g: string): Promise<Member[]> { return (this.st.groups.find((x) => x.id === g)?.ids ?? []).map((id) => { const u = DEMO_USERS.find((x) => x.id === id); return { userId: id, name: this.name(id), avatar: this.avatar(id), role: this.st.roles[id] ?? 'member', sport: id === ME ? this.st.profile.sport : u?.sport ?? 'ski', sharing: !!this.st.sharing[id] && (this.st.shareUntil[id] ?? Infinity) > this.now(), shareUntil: this.st.shareUntil[id] ?? null }; }); }
  async setRole(_: string, u: string, role: Member['role']) { this.st.roles[u] = role; await this.save(); }
  async removeMember(g: string, u: string) { const x = this.st.groups.find((y) => y.id === g); if (x) x.ids = x.ids.filter((i) => i !== u); if (u === ME || !x?.ids.length) this.st.groups = this.st.groups.filter((y) => y.id !== g); await this.save(); }
  async setSharing(_: string, on: boolean, until?: number | null) { this.st.sharing[ME] = on; this.st.shareUntil[ME] = until ?? null; await this.save(); this.liveCb.forEach((f) => f()); }
  async stopSharing() { await this.setSharing('', false); }
  async trips(g?: string) { return this.st.trips.filter((t) => !g || t.groupId === g).sort((a, b) => b.startsOn.localeCompare(a.startsOn)); }
  async createTrip(t: Omit<Trip, 'id' | 'createdBy' | 'members'>) { const id = uid(); this.st.trips.push({ ...t, id, createdBy: ME, members: this.st.groups.find((g) => g.id === t.groupId)?.ids ?? [ME] }); await this.save(); return id; }
  async deleteTrip(id: string) { this.st.trips = this.st.trips.filter((t) => t.id !== id); await this.save(); }
  async setTripMember(id: string, on: boolean) { const t = this.st.trips.find((x) => x.id === id); if (t) t.members = on ? [...new Set([...t.members, ME])] : t.members.filter((m) => m !== ME); await this.save(); }
  private async pick(g: string, s: Scope, user?: string) {
    const me: DemoRun[] = (await this.store.runs()).filter((r) => !r.hidden && r.verified !== false).map((r) => ({ user: ME, t: r.start, distance: r.distance, maxSpeed: r.maxSpeed, drop: r.drop, resort: r.resortId ?? '' }));
    const trip = s.scope === 'trip' ? this.st.trips.find((t) => t.id === s.tripId) : undefined, ids = this.st.groups.find((x) => x.id === g)?.ids ?? [], season = s.season ?? seasonOf(this.now()), day = s.day ?? dayKey(this.now());
    return [...me, ...this.friends].filter((r) => { const k = dayKey(r.t); return ids.includes(r.user) && (!user || r.user === user) && (s.scope === 'all' || (s.scope === 'season' && seasonOf(r.t) === season) || (s.scope === 'day' && k === day) || (!!trip && trip.members.includes(r.user) && k >= trip.startsOn && k <= trip.endsOn)); });
  }
  async ranking(g: string, s: Scope): Promise<Ranking> {
    const r = await this.pick(g, s), users = [...new Set(r.map((x) => x.user))];
    const f = (v: (u: string) => number): RankRow[] => { const l = users.map((u) => ({ u, v: v(u) })).sort((a, b) => b.v - a.v); return l.map((x) => ({ place: l.findIndex((y) => y.v === x.v) + 1, userId: x.u, name: this.name(x.u), avatar: this.avatar(x.u), value: x.v, manual: false })); };
    return { speed: f((u) => Math.max(...r.filter((x) => x.user === u).map((x) => x.maxSpeed)) * 3.6), distance: f((u) => r.filter((x) => x.user === u).reduce((a, x) => a + x.distance, 0)) };
  }
  async people(g: string, s: Scope, user?: string): Promise<PersonStats[]> {
    const r = await this.pick(g, s, user), ids = (this.st.groups.find((x) => x.id === g)?.ids ?? []).filter((i) => !user || i === user);
    return ids.map((u) => { const m = r.filter((x) => x.user === u); return { userId: u, name: this.name(u), avatar: this.avatar(u), runs: m.length, distance: m.reduce((a, x) => a + x.distance, 0), maxSpeed: Math.max(0, ...m.map((x) => x.maxSpeed)), drop: m.reduce((a, x) => a + x.drop, 0), days: new Set(m.map((x) => dayKey(x.t))).size, resorts: new Set(m.map((x) => x.resort)).size }; }).sort((a, b) => b.distance - a.distance);
  }
  // ----- znajomi „jeżdżą" po prawdziwych trasach Białki w pętli zależnej od zegara -----
  private mine: Live | null = null; private liveCb = new Set<() => void>(); private timer: ReturnType<typeof setInterval> | null = null; private tracks: { user: string; pts: (ReturnType<typeof simulateDay>['points'][number] & { type: 'run' | 'lift' })[] }[] | null = null;
  async publishLocation(l: any) { if (this.st.sharing[ME]) this.mine = { ...l, userId: ME, updatedAt: this.now() }; }
  async live(g: string): Promise<Live[]> {
    if (g !== GROUP) return []; const b = this.resorts.find((r) => r.id === 'bialka')!;
    // postoje pomijamy, żeby na mapie demo stale coś się działo (1 punkt = 1 s)
    this.tracks ??= DEMO_USERS.slice(1, 3).map((u, i) => { const { points, truth } = simulateDay(b, 0, 6, { seed: 21 + i * 4, skill: u.skill, noise: 1.5, area: KOTELNICA }); return { user: u.id, pts: points.flatMap((p) => { const type = truth.find((x) => p.t >= x.start && p.t < x.end)?.type; return type === 'run' || type === 'lift' ? [{ ...p, type }] : []; }) }; });
    const now = this.now(), out: Live[] = this.tracks.map((t, i) => { const p = t.pts[Math.floor(now / 1000 + i * 260) % t.pts.length]; return { userId: t.user, lat: p.lat, lon: p.lon, alt: p.alt, speed: p.spd ?? 0, heading: p.hdg ?? null, battery: 0.72 - i * 0.2, activity: p.type, updatedAt: now - 2000 - i * 3000 }; });
    out.push({ userId: 'demo-mateusz', lat: 49.38905, lon: 20.0971, alt: 715, speed: 0, heading: null, battery: 0.18, activity: 'rest', updatedAt: now - 11 * 60_000 });
    if (this.mine && this.st.sharing[ME] && now - this.mine.updatedAt < 60_000) out.push(this.mine);
    return out;
  }
  onLive(_: string, cb: () => void) { this.liveCb.add(cb); this.timer ??= setInterval(() => this.liveCb.forEach((f) => f()), 2000); return () => { this.liveCb.delete(cb); if (!this.liveCb.size && this.timer) { clearInterval(this.timer); this.timer = null; } }; }
  async meetings(g: string) { return this.st.meetings.filter((m) => m.group === g); }
  async addMeeting(group: string, m: Omit<Meeting, 'id' | 'by'>) { this.st.meetings.unshift({ ...m, id: uid(), by: ME, group }); await this.save(); this.liveCb.forEach((f) => f()); }
  async removeMeeting(id: string) { this.st.meetings = this.st.meetings.filter((m) => m.id !== id); await this.save(); }
  async expenses(t: string) { return this.st.expenses.filter((e) => e.tripId === t).sort((a, b) => b.createdAt - a.createdAt); }
  async addExpense(e: Expense) { if (!this.st.expenses.some((x) => x.id === e.id)) this.st.expenses.push(e); await this.save(); }
  async removeExpense(id: string) { this.st.expenses = this.st.expenses.filter((e) => e.id !== id); await this.save(); }
  async photos(t: string) { return this.st.photos.filter((p) => p.tripId === t).sort((a, b) => b.createdAt - a.createdAt); }
  async addPhoto(tripId: string, url: string, caption?: string) { this.st.photos.push({ id: uid(), tripId, userId: ME, url, caption: caption ?? null, createdAt: this.now() }); await this.save(); }
  async removePhoto(p: Photo) { this.st.photos = this.st.photos.filter((x) => x.id !== p.id); await this.save(); }
  async skipasses() { return [...this.st.skipasses]; }
  async saveSkipass(s: any) { this.st.skipasses = [{ ...s, id: s.id ?? uid() }, ...this.st.skipasses.filter((x) => x.id !== s.id)]; await this.save(); }
  async removeSkipass(id: string) { this.st.skipasses = this.st.skipasses.filter((x) => x.id !== id); await this.save(); }
  async notices() { return [...this.st.notices]; }
  async markRead() { this.st.notices.forEach((n) => (n.readAt ??= this.now())); await this.save(); }
  onNotice() { return () => {}; }
  async achievements(): Promise<Record<string, number>> { return {}; }
  async syncSession(_s: Session, _p: unknown, runs: Run[]) { return runs.map((r) => ({ id: r.id, verified: r.distance > 80 && r.drop >= 10, flags: [] })); }
  async deleteSession() {}
  async pullHistory() { return []; }
  async exportData() { return { demo: true, state: this.st, runs: await this.store.runs() }; }
  async deleteAccount() { await this.store.wipe(); }
}
