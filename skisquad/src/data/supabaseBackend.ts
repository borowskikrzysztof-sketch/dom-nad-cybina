import type { RealtimeChannel } from '@supabase/supabase-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'base64-arraybuffer';
import type { Expense } from '../core/expenses';
import type { GpsPoint, Run, Session } from '../core/types';
import type { Backend, Group, Live, Meeting, Member, Notice, PersonStats, Photo, Profile, Ranking, Scope, Skipass, Trip, VerifiedRun } from './backend';
import { plError, supabase as sb } from './supabase';

const ms = (s: string | null | undefined) => (s ? Date.parse(s) : null);
async function ok<T>(p: PromiseLike<{ data: T; error: any }>): Promise<NonNullable<T>> { const { data, error } = await p; if (error) throw new Error(plError(error)); return data as NonNullable<T>; }
const signed = new Map<string, { url: string; exp: number }>();
async function sign(bucket: string, paths: (string | null)[]): Promise<Map<string, string>> {
  const now = Date.now(), need = [...new Set(paths.filter((p): p is string => !!p))].filter((p) => (signed.get(`${bucket}/${p}`)?.exp ?? 0) < now);
  if (need.length) { const { data } = await sb.storage.from(bucket).createSignedUrls(need, 7200); for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(`${bucket}/${d.path}`, { url: d.signedUrl, exp: now + 6_600_000 }); }
  return new Map(paths.flatMap((p) => { const s = p && signed.get(`${bucket}/${p}`); return s ? [[p, s.url]] : []; }));
}
/** Zmniejsza zdjęcie i usuwa EXIF (w tym współrzędne GPS) przed wysłaniem. */
async function upload(bucket: string, path: string, uri: string, size: number) {
  const ref = await ImageManipulator.manipulate(uri).resize({ width: size }).renderAsync(), img = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true });
  const { error } = await sb.storage.from(bucket).upload(path, decode(img.base64!), { contentType: 'image/jpeg', upsert: false }); if (error) throw new Error(plError(error));
  return path;
}
const scopeArgs = (g: string, s: Scope) => ({ p_group: g, p_scope: s.scope, p_day: s.day ?? null, p_trip: s.tripId ?? null, p_season: s.season ?? null });

export class SupabaseBackend implements Backend {
  readonly mode = 'live' as const;
  constructor(readonly userId: string) {}
  async profile(): Promise<Profile> { const r = await ok(sb.from('profiles').select('*').eq('id', this.userId).single()); const u = await sign('avatars', [r.avatar_path]); return { id: r.id, name: r.display_name, nickname: r.nickname, avatar: u.get(r.avatar_path) ?? null, sport: r.sport, level: r.level, visibility: r.stats_visibility }; }
  async updateProfile(p: Parameters<Backend['updateProfile']>[0]) { const m: Record<string, unknown> = { updated_at: new Date().toISOString() }; if (p.name !== undefined) m.display_name = p.name.trim(); if (p.nickname !== undefined) m.nickname = p.nickname?.trim() || null; if (p.sport) m.sport = p.sport; if (p.level) m.level = p.level; if (p.visibility) m.stats_visibility = p.visibility; await ok(sb.from('profiles').update(m).eq('id', this.userId).select('id')); }
  async setAvatar(uri: string) { const old = (await ok(sb.from('profiles').select('avatar_path').eq('id', this.userId).single())).avatar_path; const path = await upload('avatars', `${this.userId}/${Date.now()}.jpg`, uri, 512); await ok(sb.from('profiles').update({ avatar_path: path }).eq('id', this.userId).select('id')); if (old) await sb.storage.from('avatars').remove([old]); }
  async groups(): Promise<Group[]> { const r = await ok(sb.from('groups').select('id,name,photo_path,created_by,group_members(count)').order('created_at')); const u = await sign('group-photos', r.map((g) => g.photo_path)); return r.map((g: any) => ({ id: g.id, name: g.name, photo: u.get(g.photo_path) ?? null, createdBy: g.created_by, members: g.group_members?.[0]?.count ?? 1 })); }
  createGroup(name: string) { return ok(sb.rpc('create_group', { p_name: name })) as Promise<string>; }
  async updateGroup(id: string, p: { name?: string; photoUri?: string }) { const m: Record<string, string> = {}; if (p.name) m.name = p.name.trim(); if (p.photoUri) m.photo_path = await upload('group-photos', `${id}/${Date.now()}.jpg`, p.photoUri, 800); await ok(sb.from('groups').update(m).eq('id', id).select('id')); }
  async deleteGroup(id: string) { await ok(sb.from('groups').delete().eq('id', id).select('id')); }
  invite(g: string) { return ok(sb.rpc('create_invitation', { p_group: g })) as Promise<string>; }
  join(code: string) { return ok(sb.rpc('join_group', { p_code: code })) as Promise<string>; }
  async members(g: string): Promise<Member[]> { const r = await ok(sb.from('group_members').select('user_id,role,share_location,share_until,profiles(display_name,nickname,avatar_path,sport)').eq('group_id', g).order('joined_at')); const u = await sign('avatars', r.map((m: any) => m.profiles?.avatar_path)); return r.map((m: any) => ({ userId: m.user_id, role: m.role, name: m.profiles?.display_name || m.profiles?.nickname || 'Ktoś', avatar: u.get(m.profiles?.avatar_path) ?? null, sport: m.profiles?.sport ?? 'ski', sharing: m.share_location && (!m.share_until || Date.parse(m.share_until) > Date.now()), shareUntil: ms(m.share_until) })); }
  async setRole(g: string, u: string, role: Member['role']) { await ok(sb.from('group_members').update({ role }).eq('group_id', g).eq('user_id', u).select('role')); }
  async removeMember(g: string, u: string) { await ok(sb.from('group_members').delete().eq('group_id', g).eq('user_id', u)); }
  async setSharing(g: string, on: boolean, until?: number | null) { await ok(sb.from('group_members').update({ share_location: on, share_until: until ? new Date(until).toISOString() : null }).eq('group_id', g).eq('user_id', this.userId).select('role')); }
  async stopSharing() { await ok(sb.rpc('stop_sharing')); }
  async trips(g?: string): Promise<Trip[]> { let q = sb.from('trips').select('*,trip_members(user_id)').order('starts_on', { ascending: false }); if (g) q = q.eq('group_id', g); return (await ok(q)).map((t: any) => ({ id: t.id, groupId: t.group_id, name: t.name, resortId: t.resort_id, startsOn: t.starts_on, endsOn: t.ends_on, createdBy: t.created_by, members: t.trip_members.map((m: any) => m.user_id) })); }
  async createTrip(t: Parameters<Backend['createTrip']>[0]) { return (await ok(sb.from('trips').insert({ group_id: t.groupId, name: t.name.trim(), resort_id: t.resortId, starts_on: t.startsOn, ends_on: t.endsOn, created_by: this.userId }).select('id').single())).id as string; }
  async deleteTrip(id: string) { await ok(sb.from('trips').delete().eq('id', id)); }
  async setTripMember(id: string, on: boolean) { if (on) { const { error } = await sb.from('trip_members').insert({ trip_id: id, user_id: this.userId }); if (error && error.code !== '23505') throw new Error(plError(error)); } else await ok(sb.from('trip_members').delete().eq('trip_id', id).eq('user_id', this.userId)); }
  async ranking(g: string, s: Scope): Promise<Ranking> { const r = await ok(sb.rpc('group_ranking', scopeArgs(g, s))) as any[]; const u = await sign('avatars', r.map((x) => x.avatar_path)); const f = (m: string) => r.filter((x) => x.metric === m).map((x) => ({ place: Number(x.place), userId: x.user_id, name: x.name, avatar: u.get(x.avatar_path) ?? null, value: x.value, manual: x.manual })); return { speed: f('speed'), distance: f('distance') }; }
  async people(g: string, s: Scope, user?: string): Promise<PersonStats[]> { const r = await ok(sb.rpc('people_stats', { ...scopeArgs(g, s), p_user: user ?? null })) as any[]; const u = await sign('avatars', r.map((x) => x.avatar_path)); return r.map((x) => ({ userId: x.user_id, name: x.name, avatar: u.get(x.avatar_path) ?? null, runs: Number(x.runs), distance: x.distance_m, maxSpeed: x.max_speed_ms, drop: x.drop_m, days: Number(x.days), resorts: Number(x.resorts) })); }
  async publishLocation(l: Parameters<Backend['publishLocation']>[0]) { await ok(sb.rpc('publish_location', { p: l })); }
  async live(g: string): Promise<Live[]> { return (await ok(sb.from('live_locations').select('*').eq('group_id', g))).map((l) => ({ userId: l.user_id, lat: l.lat, lon: l.lon, alt: l.alt, speed: l.speed_ms ?? 0, heading: l.heading, battery: l.battery, activity: l.activity, updatedAt: Date.parse(l.updated_at) })); }
  private channel(name: string, f: (c: RealtimeChannel) => RealtimeChannel) { const c = f(sb.channel(`${name}:${Math.random().toString(36).slice(2)}`)); c.subscribe(); return () => { sb.removeChannel(c); }; }
  onLive(g: string, cb: () => void) {
    return this.channel(`live:${g}`, (c) => c.on('postgres_changes', { event: '*', schema: 'public', table: 'live_locations', filter: `group_id=eq.${g}` }, cb).on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'live_locations' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meeting_points', filter: `group_id=eq.${g}` }, cb).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'group_members', filter: `group_id=eq.${g}` }, cb));
  }
  async meetings(g: string): Promise<Meeting[]> { return (await ok(sb.from('meeting_points').select('*').eq('group_id', g).gte('created_at', new Date(Date.now() - 86_400_000).toISOString()).order('created_at', { ascending: false }))).map((m) => ({ id: m.id, label: m.label, lat: m.lat, lon: m.lon, at: ms(m.meet_at), by: m.created_by })); }
  async addMeeting(g: string, m: Omit<Meeting, 'id' | 'by'>) { const { error } = await sb.from('meeting_points').insert({ group_id: g, label: m.label, lat: m.lat, lon: m.lon, meet_at: m.at ? new Date(m.at).toISOString() : null, created_by: this.userId }); if (error) throw new Error(plError(error)); }
  async removeMeeting(id: string) { await ok(sb.from('meeting_points').delete().eq('id', id)); }
  async expenses(t: string): Promise<Expense[]> { return (await ok(sb.from('expenses').select('*,expense_participants(user_id,share_cents)').eq('trip_id', t).order('created_at', { ascending: false }))).map((e: any) => ({ id: e.id, tripId: e.trip_id, title: e.title, amount: Number(e.amount_cents), currency: e.currency, paidBy: e.paid_by, createdBy: e.created_by, settlement: e.settlement, createdAt: Date.parse(e.created_at), shares: e.expense_participants.map((p: any) => ({ userId: p.user_id, cents: Number(p.share_cents) })) })); }
  async addExpense(e: Expense) { await ok(sb.rpc('add_expense', { p: { id: e.id, trip_id: e.tripId, title: e.title, amount_cents: e.amount, currency: e.currency, paid_by: e.paidBy, settlement: e.settlement, participants: e.shares.map((s) => ({ user_id: s.userId, share_cents: s.cents })) } })); }
  async removeExpense(id: string) { await ok(sb.from('expenses').delete().eq('id', id)); }
  async photos(t: string): Promise<Photo[]> { const r = await ok(sb.from('photos').select('*').eq('trip_id', t).order('created_at', { ascending: false })); const u = await sign('trip-photos', r.map((p) => p.path)); return r.filter((p) => u.has(p.path)).map((p) => ({ id: p.id, tripId: t, userId: p.user_id, url: u.get(p.path)!, caption: p.caption, createdAt: Date.parse(p.created_at) })); }
  async addPhoto(t: string, uri: string, caption?: string) { const path = await upload('trip-photos', `${t}/${this.userId}/${Date.now()}.jpg`, uri, 1600); const { error } = await sb.from('photos').insert({ trip_id: t, user_id: this.userId, path, caption: caption || null }); if (error) { await sb.storage.from('trip-photos').remove([path]); throw new Error(plError(error)); } }
  async removePhoto(p: Photo) { const r = await ok(sb.from('photos').delete().eq('id', p.id).select('path')); if (r[0]) await sb.storage.from('trip-photos').remove([r[0].path]); }
  async skipasses(): Promise<Skipass[]> { return (await ok(sb.from('skipasses').select('*').order('created_at', { ascending: false }))).map((s) => ({ id: s.id, resortId: s.resort_id, label: s.label, code: s.code, from: s.valid_from, to: s.valid_to })); }
  async saveSkipass(s: Omit<Skipass, 'id'> & { id?: string }) { await ok(sb.from('skipasses').upsert({ ...(s.id ? { id: s.id } : {}), user_id: this.userId, resort_id: s.resortId, label: s.label, code: s.code, valid_from: s.from, valid_to: s.to }).select('id')); }
  async removeSkipass(id: string) { await ok(sb.from('skipasses').delete().eq('id', id)); }
  async notices(): Promise<Notice[]> { return (await ok(sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60))).map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, readAt: ms(n.read_at), createdAt: Date.parse(n.created_at) })); }
  async markRead() { await ok(sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null).eq('user_id', this.userId)); }
  onNotice(cb: () => void) { return this.channel('notices', (c) => c.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${this.userId}` }, cb)); }
  async achievements(u: string) { return Object.fromEntries((await ok(sb.from('user_achievements').select('*').eq('user_id', u))).map((a) => [a.achievement_id, Date.parse(a.earned_at)])); }
  async syncSession(s: Session, pts: GpsPoint[], runs: Run[], segments: unknown): Promise<VerifiedRun[]> {
    const iso = (t: number) => new Date(t).toISOString();
    await ok(sb.rpc('upsert_session', { p: { id: s.id, resort_id: s.resortId, trip_id: s.tripId ?? '', started_at: iso(s.startedAt), ended_at: s.endedAt ? iso(s.endedAt) : null, totals: s.totals, segments, rev: 1 + s.overrides.length } }));
    for (let i = 0; i < pts.length; i += 2000) await ok(sb.rpc('push_points', { p_session: s.id, p: pts.slice(i, i + 2000).map((p) => [p.t, +p.lat.toFixed(6), +p.lon.toFixed(6), p.alt == null ? null : +p.alt.toFixed(1), +p.acc.toFixed(1), p.spd == null ? null : +p.spd.toFixed(2), p.hdg == null ? null : Math.round(p.hdg), p.mock ? 1 : 0]) }));
    return (await ok(sb.rpc('finalize_session', { p_session: s.id, p_runs: runs.filter((r) => !r.hidden).map((r) => ({ id: r.id, started_at: iso(r.start), ended_at: iso(r.end), manual: r.manual })) }))) as VerifiedRun[];
  }
  async deleteSession(id: string) { await ok(sb.from('tracking_sessions').delete().eq('id', id)); }
  async pullHistory(known: string[]) {
    const have = new Set(known), all = await ok(sb.from('tracking_sessions').select('id,resort_id,trip_id,started_at,ended_at,totals').not('finalized_at', 'is', null).order('started_at', { ascending: false }).limit(200));
    const out: { session: Session; runs: Run[]; points: GpsPoint[] }[] = [];
    for (const s of all.filter((x) => !have.has(x.id))) {
      const rs = await ok(sb.from('runs').select('*').eq('session_id', s.id)), pts: GpsPoint[] = [];
      for (let from = 0; ; from += 1000) { const p = await ok(sb.from('gps_points').select('*').eq('session_id', s.id).order('t').range(from, from + 999)); pts.push(...p.map((q) => ({ t: Date.parse(q.t), lat: q.lat, lon: q.lon, alt: q.alt, acc: q.acc, spd: q.spd, hdg: q.hdg, ...(q.mock ? { mock: true } : {}) }))); if (p.length < 1000) break; }
      out.push({ session: { id: s.id, resortId: s.resort_id, tripId: s.trip_id, startedAt: Date.parse(s.started_at), endedAt: ms(s.ended_at), status: 'finished', pauses: [], totals: s.totals, overrides: [], synced: true }, points: pts,
        runs: rs.map((r) => ({ id: r.id, sessionId: s.id, resortId: r.resort_id, start: Date.parse(r.started_at), end: Date.parse(r.ended_at), distance: r.distance_m, duration: (Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000, movingTime: r.avg_speed_ms ? r.distance_m / r.avg_speed_ms : 0, maxSpeed: r.max_speed_ms, avgSpeed: r.avg_speed_ms, altStart: r.alt_start, altEnd: r.alt_end, drop: r.drop_m, manual: r.manual, verified: r.verified, flags: r.flags })) });
    }
    return out;
  }
  exportData() { return ok(sb.rpc('export_my_data')); }
  async deleteAccount() {
    // pliki usuwa klient przez Storage API, resztę kaskadowo baza
    const mine = await ok(sb.from('photos').select('path').eq('user_id', this.userId)); if (mine.length) await sb.storage.from('trip-photos').remove(mine.map((p) => p.path));
    for (const b of ['avatars', 'skipasses']) { const { data } = await sb.storage.from(b).list(this.userId); if (data?.length) await sb.storage.from(b).remove(data.map((f) => `${this.userId}/${f.name}`)); }
    await ok(sb.rpc('delete_my_account'));
  }
}
