import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import '../live/native';
import { analyze } from '../../src/core/engine';
import { simulateDay } from '../../src/core/simulator';
import { dayKey, parseDay } from '../../src/core/format';
import type { Session } from '../../src/core/types';

const RUN='t'+process.env.RUNID;
let  A: typeof import('../../src/services/auth'), D: typeof import('../../src/data/supabase'), app: typeof import('../../src/state/app');
const st = () => app.useApp.getState(), be = () => st().backend!;
async function register(name: string) { const mail = `${name.toLowerCase()}@${RUN}.example.com`; expect(await A.signUp(mail, 'zimowe-haslo-1', name, true)).toBe('in'); return mail; }
const ids: Record<string, string> = {}; let group = '', trip = '';
beforeAll(async () => {
  
  D = await import('../../src/data/supabase'); app = await import('../../src/state/app'); A = await import('../../src/services/auth');
}, 60000);


describe('logowanie na prawdziwym serwerze Supabase Auth', () => {
  it('rejestracja z kodem z e-maila tworzy konto i profil', async () => { await register('Ania'); ids.Ania = be().userId; expect(st().phase).toBe('ready'); expect((await be().profile()).name).toBe('Ania'); });
  it('drugie konto jest niezależne, a przełączanie nie wymaga hasła', async () => {
    await register('Bartek'); ids.Bartek = be().userId; expect(ids.Bartek).not.toBe(ids.Ania); expect((await D.accounts.list()).map((a) => a.name).sort()).toEqual(['Ania', 'Bartek']);
    await st().store!.set('resort', 'szczyrk'); await D.accounts.switchTo(ids.Ania); await app.enterLive(ids.Ania); expect((await be().profile()).name).toBe('Ania'); expect(st().resortId).toBe('bialka');
    await D.accounts.switchTo(ids.Bartek); await app.enterLive(ids.Bartek); expect((await be().profile()).name).toBe('Bartek'); expect(st().resortId).toBe('szczyrk');
  });
  it('sesja przetrwa ponowne uruchomienie aplikacji', async () => { const { data } = await D.supabase.auth.getSession(); expect(data.session?.user.id).toBe(ids.Bartek); expect(await D.secure.getItem('skisquad-auth')).toContain('refresh_token'); });
});
describe('pełny przepływ aplikacji: ekipa → jazda → ranking', () => {
  const as = async (n: string) => { await D.accounts.switchTo(ids[n]); await app.enterLive(ids[n]); };
  const ride = async (seed: number, skill: number, tr: string | null) => {
    const r = (await import('../../src/services/resorts')).resortById('bialka')!, start = parseDay(dayKey(Date.now() - 86400_000)).getTime() + 9 * 3600_000, p = simulateDay(r, start, 4, { seed, skill, baro: true }).points, a = analyze(p, r), id = crypto.randomUUID(), store = st().store!;
    const x: Session = { id, resortId: 'bialka', tripId: tr, startedAt: p[0].t, endedAt: p[p.length - 1].t, status: 'finished', pauses: [], totals: a.totals, overrides: [], synced: false };
    await store.addPoints(id, p); await store.saveSession(x); await store.replaceRuns(id, a.runs.map((q) => ({ ...q, id: crypto.randomUUID(), sessionId: id, resortId: 'bialka', verified: null, flags: [] }))); await store.enqueue('session', id, {}); return { id, a };
  };
  it('ekipa, zaproszenie i dołączenie kodem', async () => { await as('Ania'); group = await be().createGroup('Testowa'); const code = await be().invite(group); await as('Bartek'); await expect(be().members(group)).resolves.toEqual([]); await be().join(code); expect((await be().members(group)).map((m) => [m.name, m.role, m.sharing])).toEqual([['Ania', 'admin', false], ['Bartek', 'member', false]]); });
  it('wyjazd i synchronizacja jazdy: serwer sam weryfikuje zjazdy', async () => {
    await as('Ania'); const d = dayKey(Date.now() - 86400_000); trip = await be().createTrip({ groupId: group, name: 'Test', resortId: 'bialka', startsOn: d, endsOn: d }); const { a, id } = await ride(3, 0.7, trip); await app.sync(true);
    expect(st().sync).toMatchObject({ left: 0, failed: 0 }); const runs = await st().store!.runs(); expect(runs).toHaveLength(a.runs.length); expect(runs.every((r) => r.verified)).toBe(true); expect((await st().store!.session(id))!.synced).toBe(true);
    await st().store!.enqueue('session', id, {}); await app.sync(true); expect((await be().ranking(group, { scope: 'all' })).distance[0].value).toBeCloseTo(runs.reduce((q, r) => q + r.distance, 0), -2); // ponowna wysyłka niczego nie dubluje
  });
  it('dwa niezależne rankingi we wszystkich zakresach', async () => {
    await as('Bartek'); await be().setTripMember(trip, true); await ride(9, 0.45, trip); await app.sync(true); const d = dayKey(Date.now() - 86400_000), y = (await import('../../src/core/format')).seasonOf(Date.now() - 86400_000);
    for (const sc of [{ scope: 'day', day: d }, { scope: 'trip', tripId: trip }, { scope: 'season', season: y }, { scope: 'all' }] as const) { const r = await be().ranking(group, sc); expect(r.speed.map((x) => x.place)).toEqual([1, 2]); expect(r.speed[0].value).toBeGreaterThan(r.speed[1].value); expect(r.speed[0].value).toBeLessThan(120); expect(r.distance[0].value).toBeGreaterThanOrEqual(r.distance[1].value); expect(r.distance).toHaveLength(2); }
    expect((await be().ranking(group, { scope: 'day', day: '2020-01-01' })).speed).toEqual([]);
  });
  it('pozycja na żywo tylko po zgodzie i tylko dla ekipy', async () => {
    const pos = { lat: 49.39, lon: 20.09, alt: 900, speed: 5, heading: 10, battery: 0.8, activity: 'run' }; await as('Ania'); await be().publishLocation(pos); await as('Bartek'); expect(await be().live(group)).toEqual([]);
    await as('Ania'); await be().setSharing(group, true, null); await be().publishLocation(pos); await as('Bartek'); expect(await be().live(group)).toMatchObject([{ userId: ids.Ania, activity: 'run' }]);
    await as('Ania'); await be().stopSharing(); await as('Bartek'); expect(await be().live(group)).toEqual([]);
  });
  it('wydatek dodany offline wysyła się raz', async () => { const e = { id: crypto.randomUUID(), tripId: trip, title: 'Obiad', amount: 10001, currency: 'PLN', paidBy: ids.Bartek, createdBy: ids.Bartek, settlement: false, createdAt: Date.now(), shares: [{ userId: ids.Ania, cents: 5000 }, { userId: ids.Bartek, cents: 5001 }] }; await st().store!.enqueue('expense', e.id, e); await app.sync(true); await st().store!.enqueue('expense', e.id, e); await app.sync(true); expect((await be().expenses(trip)).map((x) => [x.title, x.amount, x.shares.length])).toEqual([['Obiad', 10001, 2]]); });
  it('spotkanie, skipass, powiadomienia i osiągnięcia', async () => {
    await be().addMeeting(group, { label: 'Karczma', lat: 49.39, lon: 20.09, at: Date.now() + 3600_000 }); expect((await be().meetings(group))[0].label).toBe('Karczma'); await be().saveSkipass({ resortId: 'bialka', label: 'Karnet', code: '123', from: null, to: null }); expect(await be().skipasses()).toHaveLength(1);
    await as('Ania'); expect(await be().skipasses()).toHaveLength(0); expect((await be().notices()).map((n) => n.type)).toEqual(expect.arrayContaining(['meeting_point', 'expense', 'achievement'])); await be().markRead(); expect((await be().notices()).every((n) => n.readAt)).toBe(true); expect(Object.keys(await be().achievements(ids.Ania))).toContain('first-run');
  });
  it('nowy telefon odtwarza historię z serwera', async () => { const h = await be().pullHistory([]); expect(h).toHaveLength(1); expect(h[0].runs.length).toBeGreaterThan(2); expect(h[0].points.length).toBeGreaterThan(100); });
  it('ukrycie statystyk usuwa z rankingu u innych', async () => { await be().updateProfile({ visibility: 'private' }); await as('Bartek'); expect((await be().ranking(group, { scope: 'all' })).speed.map((x) => x.userId)).toEqual([ids.Bartek]); });
  it('zdjęcia i mapa na żywo w chmurze', async () => {
    await as('Ania'); const p=`${trip}/${ids.Ania}/1.jpg`, jpg=new Uint8Array([255,216,255,217]); const up=await D.supabase.storage.from('trip-photos').upload(p,jpg,{contentType:'image/jpeg'}); expect(up.error).toBeNull();
    const bad=await D.supabase.storage.from('trip-photos').upload(`${trip}/${ids.Bartek}/x.jpg`,jpg,{contentType:'image/jpeg'}); expect(bad.error).not.toBeNull();
    await as('Bartek'); expect((await D.supabase.storage.from('trip-photos').createSignedUrl(p,60)).error).toBeNull(); expect((await D.supabase.storage.from('trip-photos').remove([p])).data).toEqual([]);
    await be().setSharing(group,true,null); let n=0; const off=be().onLive(group,()=>{n++}); await new Promise(r=>setTimeout(r,5000)); await be().publishLocation({ lat: 49.39, lon: 20.09, alt: 900, speed: 5, heading: 10, battery: 0.8, activity: 'run' }); for(let i=0;i<40&&!n;i++) await new Promise(r=>setTimeout(r,250)); off(); console.log('realtime events',n); expect(n).toBeGreaterThan(0);
    await as('Ania'); expect((await D.supabase.storage.from('trip-photos').remove([p])).data).toHaveLength(1);
  });
  it('eksport i trwałe usunięcie konta', async () => {
    await as('Ania'); expect(JSON.stringify(await be().exportData())).toContain('Ania'); await be().deleteAccount(); await app.leave(true);  
    await expect(A.signIn(`ania@${RUN}.example.com`, 'zimowe-haslo-1')).rejects.toThrow('Nieprawidłowy'); await as('Bartek'); expect((await be().members(group)).map((m) => m.name)).toEqual(['Bartek']);
  });
  it('sprzątanie', async () => { await be().deleteAccount(); await app.leave(true); });
});
