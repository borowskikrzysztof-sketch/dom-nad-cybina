/** Typy domenowe wspólne dla aplikacji, symulatora i testów. Jednostki: SI (m, s, m/s), czas: ms epoch. */
export type GpsPoint = {
  t: number;
  lat: number;
  lon: number;
  /** wysokość GPS [m] */
  alt: number | null;
  /** dokładność pozioma [m] */
  acc: number;
  /** prędkość z Dopplera [m/s], null gdy urządzenie jej nie podaje */
  spd: number | null;
  hdg?: number | null;
  /** wysokość barometryczna [m] – tylko różnice są wiarygodne */
  baro?: number | null;
  /** lokalizacja z symulatora/atrapy systemowej */
  mock?: boolean;
};

export type Activity = 'run' | 'lift' | 'rest' | 'walk' | 'car' | 'unknown';

export type Segment = {
  type: Activity;
  start: number;
  end: number;
  /** pewność 0..1 */
  confidence: number;
  /** użytkownik ręcznie zmienił klasyfikację */
  manual?: boolean;
  /** pierwotna klasyfikacja algorytmu, gdy manual */
  autoType?: Activity;
};

export type RunStats = {
  start: number;
  end: number;
  distance: number;
  duration: number;
  movingTime: number;
  maxSpeed: number;
  avgSpeed: number;
  altStart: number | null;
  altEnd: number | null;
  drop: number;
};

export type Run = RunStats & {
  id: string;
  sessionId: string;
  resortId: string | null;
  manual: boolean;
  /** wynik weryfikacji serwera: null = jeszcze niezweryfikowany */
  verified: boolean | null;
  flags: string[];
  hidden?: boolean;
};

export type SessionStatus = 'recording' | 'paused' | 'finished';

export type Session = {
  id: string;
  resortId: string | null;
  tripId: string | null;
  startedAt: number;
  endedAt: number | null;
  status: SessionStatus;
  /** przedziały ręcznej pauzy [od, do|null] */
  pauses: [number, number | null][];
  totals: SessionTotals | null;
  overrides: Override[];
  synced: boolean;
};

export type SessionTotals = {
  runs: number;
  runDistance: number;
  maxSpeed: number;
  avgSpeed: number;
  drop: number;
  runTime: number;
  liftTime: number;
  restTime: number;
  otherTime: number;
  totalTime: number;
};

export type Override = { start: number; end: number; type: Activity; at: number };

export type Difficulty = 'novice' | 'easy' | 'intermediate' | 'advanced' | 'freeride' | 'unknown';
export type LonLatAlt = [number, number, number];
export type Piste = { n: string; d: Difficulty; c: LonLatAlt[] };
export type Lift = { n: string; t: string; o?: number; c: LonLatAlt[] };
export type Resort = {
  id: string; name: string; region: string; country: string;
  lat: number; lon: number; bbox: [number, number, number, number];
  top: number; bottom: number; pistes: Piste[]; lifts: Lift[];
};
