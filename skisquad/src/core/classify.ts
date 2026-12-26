import { dist, distToLine, pathDistance } from './geo';
import { pointSpeeds, smoothAltitude } from './filter';
import type { Activity, GpsPoint, LonLatAlt, Override, Resort, Segment } from './types';

/**
 * ROZPOZNAWANIE AKTYWNOŚCI
 * 1. Cechy okna czasowego wokół każdego punktu: prędkość, prędkość pionowa, prostoliniowość, bliskość tras/wyciągów.
 * 2. Etykieta wstępna (góra/dół/płasko-szybko/płasko-wolno/postój).
 * 3. Odcinki → scalanie krótkich → klasyfikacja całych odcinków.
 * 4. „Rozlewanie" samochodu na sąsiadujące odcinki drogi, łączenie krótkich postojów w jeden zjazd.
 */
export type MapContext = Pick<Resort, 'pistes' | 'lifts' | 'bbox'> | null;
type Raw = 'up' | 'down' | 'fast' | 'slow' | 'still' | 'gap';
type Seg = { k: Raw; a: number; b: number; type: Activity; conf: number };

export const RULES = {
  window: 12, stillSpeed: 0.55, upRate: 0.3, downRate: -0.35,
  minSeg: 14, liftMaxSpeed: 13.5, minRunDrop: 12, minRunDistance: 80,
  runMergeGap: 150, carMergeGap: 240, gapS: 25, near: 45, nearPiste: 70,
};

/** Indeks siatkowy (~110 m) – pozwala szybko odpowiedzieć „jak daleko do najbliższej linii". */
class LineIndex {
  private cells = new Map<string, [LonLatAlt, LonLatAlt][]>();
  constructor(lines: LonLatAlt[][]) {
    for (const l of lines) for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], seen = new Set<string>(), n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) / 0.0015, (b[1] - a[1]) / 0.001) * 2));
      for (let s = 0; s <= n; s++) {
        const x = Math.floor((a[0] + ((b[0] - a[0]) * s) / n) / 0.0015), y = Math.floor((a[1] + ((b[1] - a[1]) * s) / n) / 0.001);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const k = `${x + dx},${y + dy}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const c = this.cells.get(k);
          if (c) c.push([a, b]); else this.cells.set(k, [[a, b]]);
        }
      }
    }
  }
  private memo = new WeakMap<object, number>();
  /** Odległość punktu z pamięcią podręczną – silnik na żywo pyta o te same punkty wielokrotnie. */
  of(q: GpsPoint): number {
    let d = this.memo.get(q);
    if (d === undefined) { d = this.dist(q.lat, q.lon); this.memo.set(q, d); }
    return d;
  }
  dist(lat: number, lon: number): number {
    const c = this.cells.get(`${Math.floor(lon / 0.0015)},${Math.floor(lat / 0.001)}`);
    let m = Infinity;
    if (c) for (const s of c) m = Math.min(m, distToLine(lat, lon, s));
    return m;
  }
}
const idxCache = new WeakMap<object, { lifts: LineIndex; pistes: LineIndex }>();
function indexFor(ctx: NonNullable<MapContext>) {
  let i = idxCache.get(ctx);
  if (!i) { i = { lifts: new LineIndex(ctx.lifts.map((l) => l.c)), pistes: new LineIndex(ctx.pistes.map((l) => l.c)) }; idxCache.set(ctx, i); }
  return i;
}

export function classify(p: readonly GpsPoint[], ctx: MapContext = null): Segment[] {
  if (p.length < 2) return [];
  const R = RULES, n = p.length, alt = smoothAltitude(p), spd = pointSpeeds(p), idx = ctx ? indexFor(ctx) : null;
  const raw: Raw[] = new Array(n);
  let lo = 0, hi = 0;
  const w = R.window * 1000;
  for (let i = 0; i < n; i++) {
    while (p[i].t - p[lo].t > w) lo++;
    while (hi < n - 1 && p[hi + 1].t - p[i].t <= w) hi++;
    // okno nie może przechodzić przez lukę sygnału
    let a = i, b = i;
    while (a > lo && p[a].t - p[a - 1].t <= R.gapS * 1000) a--;
    while (b < hi && p[b + 1].t - p[b].t <= R.gapS * 1000) b++;
    // na końcu bufora okno jest jednostronne – wydłuż w tył
    if (b === n - 1) while (a > 0 && p[b].t - p[a].t < w * 1.5 && p[a].t - p[a - 1].t <= R.gapS * 1000) a--;
    const dt = (p[b].t - p[a].t) / 1000;
    if (dt < 2) { raw[i] = 'gap'; continue; }
    const disp = dist(p[a], p[b]);
    let v = 0; for (let k = a; k <= b; k++) v += spd[k];
    v = v / (b - a + 1);
    const horiz = Math.max(disp / dt, Math.min(v, disp / dt * 3 + 0.5));
    const vz = alt[a] != null && alt[b] != null ? (alt[b]! - alt[a]!) / dt : 0;
    if (horiz < R.stillSpeed) raw[i] = 'still';
    else if (vz >= R.upRate && horiz > 0.8) raw[i] = 'up';
    else if (vz <= R.downRate && horiz > 1.2) raw[i] = 'down';
    else raw[i] = horiz > 2.4 ? 'fast' : 'slow';
  }

  // odcinki; luka w sygnale zawsze dzieli
  let segs: Seg[] = [];
  const push = (k: Raw, a: number, b: number) => {
    const l = segs[segs.length - 1];
    if (l && l.k === k && k !== 'gap') l.b = b; else segs.push({ k, a, b, type: 'unknown', conf: 0.5 });
  };
  for (let i = 1; i < n; i++) {
    const g = (p[i].t - p[i - 1].t) / 1000;
    if (g > R.gapS) {
      const d = dist(p[i - 1], p[i]), dz = (alt[i] ?? 0) - (alt[i - 1] ?? 0);
      // filtr odległości wstrzymuje odczyty na postoju: brak danych + brak ruchu = postój
      push(d < 25 + p[i].acc ? 'still' : dz > 25 && d / g < R.liftMaxSpeed ? 'up' : 'gap', i - 1, i);
    } else push(raw[i] === 'gap' ? 'slow' : raw[i], i - 1, i);
  }
  const dur = (s: Seg) => (p[s.b].t - p[s.a].t) / 1000;
  const mergeSame = () => {
    const o: Seg[] = [];
    for (const s of segs) { const l = o[o.length - 1]; if (l && l.k === s.k && s.k !== 'gap') l.b = s.b; else o.push(s); }
    segs = o;
  };
  // wchłanianie krótkich odcinków przez dłuższego sąsiada (od najkrótszych)
  for (;;) {
    mergeSame();
    let j = -1, m = R.minSeg;
    segs.forEach((s, i) => { if (s.k !== 'gap' && segs.length > 1 && dur(s) < m) { m = dur(s); j = i; } });
    if (j < 0) break;
    const L = segs[j - 1], N = segs[j + 1];
    const ok = (x?: Seg) => x && x.k !== 'gap';
    const t = ok(L) && ok(N) ? (dur(L) >= dur(N) ? L : N) : ok(L) ? L : ok(N) ? N : undefined;
    if (!t) { segs[j].k = 'gap'; continue; }
    if (t === L) { L.b = segs[j].b; } else { t.a = segs[j].a; }
    segs.splice(j, 1);
  }

  const feat = (s: Seg) => {
    const path = pathDistance(p.slice(s.a, s.b + 1));
    let vs = 0, v1 = 0, v2 = 0, ci = 0, nl = 0, np = 0, c = 0;
    for (let i = s.a; i <= s.b; i++) {
      vs += spd[i]; c++;
      // zmienność prędkości bez brzegów – ruszanie i hamowanie nie świadczą o rodzaju ruchu
      if (dur(s) < 40 || (p[i].t - p[s.a].t > w && p[s.b].t - p[i].t > w)) { v1 += spd[i]; v2 += spd[i] ** 2; ci++; }
      if (idx) { if (idx.lifts.of(p[i]) < R.near) nl++; if (idx.pistes.of(p[i]) < R.nearPiste) np++; }
    }
    const disp = dist(p[s.a], p[s.b]), T = Math.max(dur(s), 1), mean = vs / c;
    const dz = (alt[s.b] ?? 0) - (alt[s.a] ?? 0);
    return { path, disp, T, dz, v: Math.max(disp / T, Math.min(mean, path / T)), v0: mean, cv: ci ? Math.sqrt(Math.max(0, v2 / ci - (v1 / ci) ** 2)) / Math.max(v1 / ci, 0.3) : 1, straight: path ? disp / path : 1, grade: Math.abs(dz) / Math.max(disp, 1), pathGrade: Math.abs(dz) / Math.max(path, 1), lift: nl / c, piste: np / c };
  };
  const F = new Map<Seg, ReturnType<typeof feat>>();
  for (let si = 0; si < segs.length; si++) {
    const s = segs[si], f = feat(s); F.set(s, f);
    // wypłaszczenie tuż przy zjeździe to zwykle dojazd do wyciągu, nie samochód
    const besideRun = [segs[si - 1], segs[si + 1]].some((x) => x?.k === 'down') && f.T < 75 && f.path < 900 && f.v < 18;
    const set = (t: Activity, c: number) => { s.type = t; s.conf = Math.max(0.05, Math.min(1, c)); };
    if (s.k === 'still') set('rest', 0.95);
    // pozycja „ucieka" znacznie szybciej, niż wskazuje Doppler – przeskok GPS, a nie ruch
    else if (f.path / f.T > f.v0 * 2.2 + 4) set('unknown', 0.2);
    else if (s.k === 'gap') set('unknown', 0.3);
    else if (s.k === 'slow') set(f.v < 0.7 ? 'rest' : f.v > 1.7 && f.lift > 0.8 && f.straight > 0.9 && f.T > 40 ? 'lift' : 'walk', 0.7);
    else if (s.k === 'up') {
      if (f.lift > 0.6 && f.v > 1.7 && f.v <= R.liftMaxSpeed) set('lift', 0.75 + f.lift * 0.25);
      else if (f.v < 1.7 && f.cv > 0.12 && f.grade < 0.5 && !(f.straight > 0.97 && f.T > 90 && f.v > 1.2)) set('walk', 0.65);
      else if (f.straight > 0.92 && f.v <= R.liftMaxSpeed && (f.grade > 0.07 ? f.cv < 0.4 || f.grade > 0.2 : f.grade > 0.045 && f.cv < 0.25 && f.straight > 0.96)) set('lift', 0.8);
      else if (f.v > 4.5) set('car', 0.7);
      else set('unknown', 0.4);
    } else if (s.k === 'down') {
      const enough = -f.dz >= R.minRunDrop && f.path >= R.minRunDistance;
      if (f.lift > 0.85 && f.piste < 0.3 && f.cv < 0.2 && f.straight > 0.97) set('lift', 0.6); // zjazd wyciągiem w dół
      else if (f.v < 1.5) set('walk', 0.6);
      else if (f.piste > 0.5) set(enough ? 'run' : 'unknown', 0.7 + f.piste * 0.3);
      else if (f.pathGrade < 0.045 && f.v > 7) set('car', 0.7);
      else if (idx && f.piste < 0.1 && f.v > 8 && f.pathGrade < 0.1) set('car', 0.6);
      else if (enough) set('run', f.pathGrade > 0.08 ? 0.8 : 0.55);
      else set('unknown', 0.4);
    } else { // szybko po płaskim
      if (f.lift > 0.8 && f.straight > 0.95 && f.cv < 0.3 && f.v < R.liftMaxSpeed) set('lift', 0.6);
      else if (f.v > 7 && f.T > 20 && !besideRun && !(idx && f.piste > 0.5)) set('car', 0.7);
      else set('unknown', 0.4);
    }
  }

  // łagodny początek/koniec wyciągu należy do wyciągu
  segs.forEach((s, i) => { if (s.type === 'unknown' && (s.k === 'up' || s.k === 'fast') && F.get(s)!.straight > 0.85 && F.get(s)!.cv < 0.3 && F.get(s)!.v < R.liftMaxSpeed && (segs[i - 1]?.type === 'lift' || segs[i + 1]?.type === 'lift')) { s.type = 'lift'; s.conf = 0.55; } });

  // samochód „rozlewa się" na sąsiednie odcinki drogi, które same wyglądają jak zjazd/wyciąg
  const roadLike = (s: Seg) => {
    const f = F.get(s)!;
    if (idx && (f.piste > 0.4 || (f.lift > 0.6 && f.straight > 0.9))) return false;
    if (s.type === 'rest' || s.k === 'gap') return f.T <= R.carMergeGap;
    return f.pathGrade < 0.12 && (f.v > 2.5 || f.T < 60) && !(s.k === 'up' && f.straight > 0.985 && f.grade > 0.12);
  };
  for (const dir of [1, -1]) {
    const o = dir > 0 ? segs : [...segs].reverse();
    let car = false, wait: Seg[] = [];
    for (const s of o) {
      if (s.type === 'car') { wait.forEach((x) => { x.type = 'car'; x.conf = 0.6; }); wait = []; car = true; }
      else if (car && roadLike(s)) {
        if (s.type === 'rest' || s.type === 'walk') wait.push(s);
        else { [...wait, s].forEach((x) => { x.type = 'car'; x.conf = 0.6; }); wait = []; }
      } else { car = false; wait = []; }
    }
  }

  // jeden zjazd = od wyciągu do wyciągu: krótkie postoje, trawersy i podejścia nie dzielą zjazdu
  let out: Seg[] = segs.filter((s) => s.b > s.a);
  for (let i = 0; i < out.length; i++) {
    if (out[i].type !== 'run') continue;
    for (;;) {
      let j = i + 1, t = 0, climb = 0, blocked = false;
      while (j < out.length && out[j].type !== 'run') {
        const f = feat(out[j]);
        t += dur(out[j]); climb += Math.max(0, f.dz);
        if (out[j].type === 'lift' || out[j].type === 'car' || (out[j].k === 'gap' && dur(out[j]) > 60)) blocked = true;
        j++;
      }
      if (j >= out.length || blocked || t > R.runMergeGap || climb > (t < 45 ? 28 : 12)) break;
      out[i].b = out[j].b; out[i].conf = Math.min(out[i].conf, out[j].conf);
      out.splice(i + 1, j - i);
    }
  }
  // szybki dojazd po płaskim bezpośrednio przed/po zjeździe należy do zjazdu
  for (let i = 0; i < out.length; i++) {
    if (out[i].type !== 'run') continue;
    const N = out[i + 1], L = out[i - 1];
    if (N && N.type === 'unknown' && N.k !== 'gap' && N.k !== 'up' && dur(N) < 90) { out[i].b = N.b; out.splice(i + 1, 1); }
    if (L && L.type === 'unknown' && L.k !== 'gap' && L.k !== 'up' && dur(L) < 60) { out[i].a = L.a; out.splice(i - 1, 1); i--; }
  }
  // łączenie jednakowych sąsiadów (np. wyciąg zatrzymany na chwilę)
  const fin: Seg[] = [];
  for (let i = 0; i < out.length; i++) {
    const s = out[i], l = fin[fin.length - 1], nx = out[i + 1];
    if (l && l.type === 'lift' && nx?.type === 'lift' && s.type !== 'run' && s.type !== 'car' && dur(s) < 240 && dist(p[s.a], p[s.b]) < 120 && (!idx || idx.lifts.of(p[s.b]) < R.near)) { l.b = nx.b; i++; continue; }
    if (l && l.type === s.type) { l.b = s.b; l.conf = Math.min(l.conf, s.conf); } else fin.push({ ...s });
  }
  // doprecyzowanie granic postój↔ruch: okno uśrednia ±12 s, więc przesuwamy granicę do faktycznego ruszenia/zatrzymania
  const calm = (i: number) => (spd[Math.max(0, i - 1)] + spd[i] + spd[Math.min(n - 1, i + 1)]) / 3 < 0.9;
  for (let i = 1; i < fin.length; i++) {
    const L = fin[i - 1], N = fin[i], t0 = p[N.a].t;
    if (L.type === 'rest' && N.type !== 'rest') { while (N.a < N.b - 5 && calm(N.a) && p[N.a].t - t0 < 15000) N.a++; L.b = N.a; }
    else if (N.type === 'rest' && L.type !== 'rest') { while (L.b > L.a + 5 && calm(L.b) && t0 - p[L.b].t < 15000) L.b--; N.a = L.b; }
  }
  return fin.map((s) => ({ type: s.type, start: p[s.a].t, end: p[s.b].t, confidence: Math.round(s.conf * 100) / 100 }));
}

/** Nakłada ręczne poprawki użytkownika na wynik algorytmu; zmienione odcinki są oznaczone `manual`. */
export function applyOverrides(segs: Segment[], ov: readonly Override[]): Segment[] {
  let r = segs;
  for (const o of [...ov].sort((a, b) => a.at - b.at)) {
    const next: Segment[] = [];
    for (const s of r) {
      if (s.end <= o.start || s.start >= o.end) { next.push(s); continue; }
      if (s.start < o.start) next.push({ ...s, end: o.start });
      const auto = s.autoType ?? s.type;
      next.push({ ...s, start: Math.max(s.start, o.start), end: Math.min(s.end, o.end), type: o.type, manual: auto !== o.type, autoType: auto });
      if (s.end > o.end) next.push({ ...s, start: o.end });
    }
    r = [];
    for (const s of next) {
      const l = r[r.length - 1];
      if (l && l.type === s.type && !!l.manual === !!s.manual && l.end === s.start && s.start > o.start && s.end <= o.end) r[r.length - 1] = { ...l, end: s.end };
      else r.push(s);
    }
  }
  return r;
}
