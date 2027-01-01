import { dist, pathDistance } from './geo';
import { MAX_ACC, verifiedMaxSpeed } from './filter';
import type { GpsPoint, RunStats, Segment } from './types';

/**
 * ŚLAD ZGRUBNY
 * iPhone potrafi przez większość dnia podawać pozycję z Wi-Fi i nadajników (błąd 100–800 m, bez prędkości), a GPS tylko chwilami.
 * Pozioma pozycja nie nadaje się wtedy do rozpoznania zjazdu, ale wysokość tak: zjazd to wyraźny spadek po dłuższym wjeździe.
 */
const COARSE_SHARE = 0.15, H = 70, BIN = 15_000, MIN_S = 30, MAX_S = 900, MIN_LIFT = 90;
const hour = (t: number) => Math.floor(t / 3600_000);
/** Godziny ze śladem zgrubnym. Liczone osobno, bo noc przy dobrym zasięgu ukryłaby kiepski GPS na stoku (i odwrotnie). */
export function coarseHours(p: readonly GpsPoint[]): Set<number> {
  const n = new Map<number, [number, number]>(); for (const q of p) { const k = hour(q.t), c = n.get(k) ?? [0, 0]; c[0]++; if (q.acc > MAX_ACC) c[1]++; n.set(k, c); }
  return new Set([...n].filter(([, [all, bad]]) => all >= 20 && bad > all * COARSE_SHARE).map(([k]) => k));
}
export const isCoarse = (p: readonly GpsPoint[]) => coarseHours(p).size > 0;
/** Czy najnowsze pomiary są z Wi-Fi i nadajników zamiast z GPS. null: za mało danych, żeby ocenić. */
export const recentPoor = (p: readonly GpsPoint[]): boolean | null => { const q = p.slice(-20); return q.length < 10 ? null : q.filter((x) => x.acc > MAX_ACC).length >= q.length * 0.4; };
/** Punkty do zwykłej analizy: w zgrubnych godzinach tylko te z GPS. */
export const finePoints = (p: readonly GpsPoint[], hours: Set<number>) => p.filter((q) => q.acc <= MAX_ACC || !hours.has(hour(q.t)));

type Alt = { t: number; h: number };
/** Mediana wysokości w przedziałach 15 s, ważona dokładnością. Zero oznacza brak odczytu. */
function altitudes(p: readonly GpsPoint[]): Alt[] {
  const bins = new Map<number, GpsPoint[]>();
  for (const q of p) if (q.alt && q.acc > 0) { const k = Math.floor(q.t / BIN), b = bins.get(k); if (b) b.push(q); else bins.set(k, [q]); }
  const raw = [...bins.values()].map((b) => {
    const v = [...b].sort((x, y) => x.alt! - y.alt!), w = v.map((q) => 1 / Math.max(q.acc, 10) ** 2), half = w.reduce((x, y) => x + y, 0) / 2;
    let c = 0, i = 0; while (i < v.length - 1 && (c += w[i]) < half) i++;
    return { t: b[0].t, h: v[i].alt! };
  });
  // pojedynczy odstający przedział (np. wysokość z odległego nadajnika)
  return raw.map((x, i) => (i && i < raw.length - 1 ? { t: x.t, h: Math.max(Math.min(raw[i - 1].h, x.h), Math.min(Math.max(raw[i - 1].h, x.h), raw[i + 1].h)) } : x));
}
/** Zjazdy ze spadków wysokości: co najmniej 70 m w dół, poprzedzone wjazdem trwającym co najmniej 90 s. */
export function descents(p: readonly GpsPoint[]): [number, number][] {
  const s = altitudes(p); if (!s.length) return [];
  const raw: { a: number; b: number }[] = []; let hi = 0, lo = 0, down = false;
  for (let i = 1; i < s.length; i++) {
    if (!down) { if (s[i].h >= s[hi].h) hi = i; else if (s[hi].h - s[i].h >= H) { down = true; lo = i; } }
    else if (s[i].h < s[lo].h) lo = i;
    else if (s[i].h - s[lo].h >= H) { raw.push({ a: hi, b: lo }); down = false; hi = i; }
  }
  if (down) raw.push({ a: hi, b: lo });
  // skok wysokości w trakcie zjazdu to nie wjazd wyciągiem
  const joined: typeof raw = [];
  for (const r of raw) { const l = joined[joined.length - 1]; if (l && (s[r.a].t - s[l.b].t) / 1000 < MIN_LIFT) { if (s[r.b].h <= s[l.b].h + 15) l.b = r.b; } else joined.push({ ...r }); }
  const out: [number, number][] = [];
  for (const { a, b } of joined) {
    // postój na górze i na dole nie należy do zjazdu
    // koniec: przez następne 3 minuty wysokość już wyraźnie nie spada (późniejsze zejście do auta to nie zjazd)
    const low = (i: number) => { let m = s[i].h; for (let j = i + 1; j <= b && s[j].t - s[i].t <= 180_000; j++) m = Math.min(m, s[j].h); return m; };
    let y = a; while (y < b && (s[a].h - s[y].h < H * 0.8 || s[y].h > low(y) + 12)) y++;
    // początek: ostatnia chwila wysoko (na górze wysokość z Wi-Fi bywa zaniżona o kilkadziesiąt metrów), cofnięta do szczytu
    let x = a; for (let i = a; i < y; i++) if (s[i].h >= s[y].h + 0.6 * (s[a].h - s[y].h)) x = i;
    // cofamy się do szczytu także przez krótkie wypłaszczenie (powtórzona wysokość z Wi-Fi)
    for (let j = x - 1; j >= a && (j === x - 1 || s[x].t - s[j].t <= 45_000); j--) if (s[j].h > s[x].h + 3) x = j;
    // fałszywy skok w górę tuż przed metą: za krótko na zjazd, więc początek to ostatnia chwila przy samym szczycie
    if (s[y].t - s[x].t < MIN_S * 1000 || s[x].h - s[y].h < H) { const end = x; x = a; for (let i = a; i < end; i++) if (s[i].h >= s[a].h - 12) x = i; }
    const T = (s[y].t - s[x].t) / 1000; if (T >= MIN_S && T <= MAX_S && s[x].h - s[y].h >= H) out.push([s[x].t, s[y].t]);
  }
  return out;
}

/** Dojazd autem: droga opada o kilka procent, a stok dużo mocniej. Liczymy tylko pewną odległość, więc błędne pozycje nie odbiorą zjazdu. */
function road(p: readonly GpsPoint[], a: number, b: number) { const q = p.filter((x) => x.t >= a && x.t <= b), d = span(q.filter((x) => x.acc <= 50)); return d > 1000 && binDrop(q) < d * 0.08; }

/** Odcinki z dokładnych pomiarów uzupełnione o zjazdy widoczne tylko w wysokości; „zjazdy” ze skoków pozycji znikają. */
export function mergeCoarse(fine: Segment[], p: readonly GpsPoint[], hours = coarseHours(p)): Segment[] {
  const poor = (a: number, b: number) => hours.has(hour(a)) || hours.has(hour(b)), found = descents(p).filter(([a, b]) => poor(a, b) && !road(p, a, b)), used = new Set<Segment>(), add: Segment[] = [];
  for (const [a, b] of found) {
    const over = fine.filter((s) => s.type === 'run' && s.start < b && s.end > a);
    const one = over.find((s) => Math.min(s.end, b) - Math.max(s.start, a) >= 0.6 * Math.max(b - a, s.end - s.start));
    if (one) used.add(one); else add.push({ type: 'run', start: a, end: b, confidence: 0.5 });
  }
  const solid = (s: Segment) => p.filter((q) => q.t >= s.start && q.t <= s.end && q.acc <= 20 && q.spd != null && q.spd >= 0).length >= 0.5 * (s.end - s.start) / 1000;
  let segs: Segment[] = fine.map((s) => (s.type === 'run' && poor(s.start, s.end) && !used.has(s) && (add.some((x) => x.start < s.end && x.end > s.start) || !solid(s)) ? { ...s, type: 'unknown', confidence: 0.2 } : s));
  for (const x of add) segs = segs.flatMap((s) => s.end <= x.start || s.start >= x.end ? [s] : [...(s.start < x.start ? [{ ...s, end: x.start }] : []), ...(s.end > x.end ? [{ ...s, start: x.end }] : [])]);
  return [...segs, ...add].filter((s) => s.end > s.start).sort((x, y) => x.start - y.start);
}

/** Najdalsze od siebie miejsca zjazdu, pomniejszone o połowę ich błędów: tyle na pewno przejechano. */
function span(p: readonly GpsPoint[]) {
  const q = p.filter((x) => x.acc <= 150); let m = 0;
  for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) m = Math.max(m, dist(q[i], q[j]) - (q[i].acc + q[j].acc) / 2);
  return m;
}
/** Spadek zgrubny: z każdych 15 s bierzemy wysokość z najdokładniejszego odczytu. */
function binDrop(p: readonly GpsPoint[]) {
  const m = new Map<number, GpsPoint>(); for (const q of p) if (q.alt && q.acc > 0) { const k = Math.floor(q.t / BIN), o = m.get(k); if (!o || q.acc < o.acc) m.set(k, q); }
  const h = [...m.values()].map((q) => q.alt!); return h.length ? Math.max(...h) - Math.min(...h) : 0;
}
/**
 * Dystans zgrubny jest ostrożny (raczej zaniżony): trasa o średnim nachyleniu 25% to dolna granica długości. Prędkość maksymalna
 * tylko z dokładnych odczytów. Lustrzane odbicie: private.verify_run w bazie.
 */
export function coarseStats(p: readonly GpsPoint[], r: RunStats): RunStats {
  const good = p.filter((q) => q.acc <= MAX_ACC), dop = p.filter((q) => q.acc <= 20 && q.spd != null && q.spd >= 0).length;
  if (dop >= 0.5 * r.duration || p.length - good.length < 0.15 * p.length) return r;
  const drop = Math.max(r.drop, binDrop(p)), d = Math.max(pathDistance(good), span(p), drop * 4);
  return { ...r, drop, distance: d, avgSpeed: r.duration ? d / r.duration : 0, maxSpeed: verifiedMaxSpeed(good) };
}
