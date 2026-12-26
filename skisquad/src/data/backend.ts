import type { Expense } from '../core/expenses';
import type { GpsPoint, Run, Session } from '../core/types';

export type Sport = 'ski' | 'snowboard';
export type Level = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type Profile = { id: string; name: string; nickname: string | null; avatar: string | null; sport: Sport; level: Level; visibility: 'groups' | 'private' };
export type Group = { id: string; name: string; photo: string | null; createdBy: string | null; members: number };
export type Member = { userId: string; name: string; avatar: string | null; role: 'admin' | 'member'; sport: Sport; sharing: boolean; shareUntil: number | null };
export type Trip = { id: string; groupId: string; name: string; resortId: string | null; startsOn: string; endsOn: string; createdBy: string | null; members: string[] };
export type Scope = { scope: 'day' | 'trip' | 'season' | 'all'; day?: string; tripId?: string; season?: number };
export type RankRow = { place: number; userId: string; name: string; avatar: string | null; value: number; manual: boolean };
export type Ranking = { speed: RankRow[]; distance: RankRow[] };
export type PersonStats = { userId: string; name: string; avatar: string | null; runs: number; distance: number; maxSpeed: number; drop: number; days: number; resorts: number };
export type Live = { userId: string; lat: number; lon: number; alt: number | null; speed: number; heading: number | null; battery: number | null; activity: string; updatedAt: number };
export type Meeting = { id: string; label: string; lat: number; lon: number; at: number | null; by: string | null };
export type Photo = { id: string; tripId: string; userId: string; url: string; caption: string | null; createdAt: number };
export type Skipass = { id: string; resortId: string | null; label: string; code: string | null; from: string | null; to: string | null };
export type Notice = { id: string; type: string; title: string; body: string; data: Record<string, any>; readAt: number | null; createdAt: number };
export type VerifiedRun = { id: string; verified: boolean; flags: string[] };
export type Unsub = () => void;

/** Jedyny punkt styku UI z danymi zdalnymi. Dwie implementacje: Supabase i odizolowane Demo. */
export interface Backend {
  readonly mode: 'live' | 'demo';
  readonly userId: string;
  profile(): Promise<Profile>;
  updateProfile(p: Partial<Omit<Profile, 'id' | 'avatar'>>): Promise<void>;
  setAvatar(uri: string): Promise<void>;
  groups(): Promise<Group[]>;
  createGroup(name: string): Promise<string>;
  updateGroup(id: string, p: { name?: string; photoUri?: string }): Promise<void>;
  deleteGroup(id: string): Promise<void>;
  invite(groupId: string): Promise<string>;
  join(code: string): Promise<string>;
  members(groupId: string): Promise<Member[]>;
  setRole(groupId: string, userId: string, role: Member['role']): Promise<void>;
  removeMember(groupId: string, userId: string): Promise<void>;
  setSharing(groupId: string, on: boolean, until?: number | null): Promise<void>;
  stopSharing(): Promise<void>;
  trips(groupId?: string): Promise<Trip[]>;
  createTrip(t: Omit<Trip, 'id' | 'createdBy' | 'members'>): Promise<string>;
  deleteTrip(id: string): Promise<void>;
  setTripMember(tripId: string, on: boolean): Promise<void>;
  ranking(groupId: string, s: Scope): Promise<Ranking>;
  people(groupId: string, s: Scope, userId?: string): Promise<PersonStats[]>;
  publishLocation(l: Omit<Live, 'userId' | 'updatedAt'> & { accuracy?: number | null }): Promise<void>;
  live(groupId: string): Promise<Live[]>;
  onLive(groupId: string, cb: () => void): Unsub;
  meetings(groupId: string): Promise<Meeting[]>;
  addMeeting(groupId: string, m: Omit<Meeting, 'id' | 'by'>): Promise<void>;
  removeMeeting(id: string): Promise<void>;
  expenses(tripId: string): Promise<Expense[]>;
  addExpense(e: Expense): Promise<void>;
  removeExpense(id: string): Promise<void>;
  photos(tripId: string): Promise<Photo[]>;
  addPhoto(tripId: string, uri: string, caption?: string): Promise<void>;
  removePhoto(p: Photo): Promise<void>;
  skipasses(): Promise<Skipass[]>;
  saveSkipass(s: Omit<Skipass, 'id'> & { id?: string }): Promise<void>;
  removeSkipass(id: string): Promise<void>;
  notices(): Promise<Notice[]>;
  markRead(): Promise<void>;
  onNotice(cb: () => void): Unsub;
  achievements(userId: string): Promise<Record<string, number>>;
  /** Wysyła sesję w sposób idempotentny i zwraca wynik weryfikacji zjazdów. */
  syncSession(s: Session, points: GpsPoint[], runs: Run[], segments: unknown): Promise<VerifiedRun[]>;
  deleteSession(id: string): Promise<void>;
  /** Historia z serwera (nowy telefon). */
  pullHistory(known: string[]): Promise<{ session: Session; runs: Run[]; points: GpsPoint[] }[]>;
  exportData(): Promise<unknown>;
  deleteAccount(): Promise<void>;
}
export class OfflineError extends Error { constructor() { super('Brak połączenia z internetem'); } }
