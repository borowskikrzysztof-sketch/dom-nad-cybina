/** Formatowanie po polsku (przecinek dziesiętny, polskie liczebniki). Bez Intl – Hermes na Androidzie bywa okrojony. */
const pad = (n: number) => String(n).padStart(2, '0');
export const num = (v: number, d = 1) => {
  const [i, f] = Math.abs(v).toFixed(d).split('.');
  return (v < 0 && Number(v.toFixed(d)) !== 0 ? '−' : '') + i.replace(/\B(?=(\d{3})+$)/g, ' ') + (f ? ',' + f : '');
};
export const speed = (ms: number, d = 1) => num(ms * 3.6, d);
/** Prędkość maksymalna zapisanych zjazdów. Zero przy zjazdach znaczy, że telefon nie podał prędkości, a nie że ktoś stał. */
export const topSpeed = (ms: number, runs: number) => (runs && !ms ? '–' : speed(ms));
export const km = (m: number, d = 1) => num(m / 1000, d);
export const metersLabel = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${km(m)} km`);
export const clock = (s: number) => { s = Math.max(0, Math.floor(s)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
export const dur = (s: number) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${m} min` : m ? `${m} min${m < 10 && s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`; };
export const time = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const MONTHS_N = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
export const DAYS = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
export const dayKey = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const parseDay = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k: string, n: number) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };
export const date = (k: string | number, year = true) => { const d = typeof k === 'string' ? parseDay(k) : new Date(k); return `${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`; };
export const dateRange = (a: string, b: string) => { const x = parseDay(a), y = parseDay(b); return a === b ? date(a) : x.getMonth() === y.getMonth() ? `${x.getDate()}–${date(b)}` : `${date(a, x.getFullYear() !== y.getFullYear())} – ${date(b)}`; };
export const ago = (t: number, now = Date.now()) => { const s = Math.max(0, (now - t) / 1000); return s < 15 ? 'teraz' : s < 60 ? `${Math.round(s)} s temu` : s < 3600 ? `${Math.round(s / 60)} min temu` : s < 86400 ? `${Math.round(s / 3600)} h temu` : date(t); };
/** Polska odmiana: plural(5, 'zjazd', 'zjazdy', 'zjazdów'). */
export const plural = (n: number, one: string, few: string, many: string) => { const a = Math.abs(Math.round(n)); return a === 1 ? one : a % 10 >= 2 && a % 10 <= 4 && (a % 100 < 12 || a % 100 > 14) ? few : many; };
export const runsWord = (n: number) => plural(n, 'zjazd', 'zjazdy', 'zjazdów');
export const money = (c: number, cur = 'PLN') => `${num(c / 100, 2)} ${cur === 'PLN' ? 'zł' : cur}`;
/** Sezon narciarski: 1 lipca – 30 czerwca; identyfikatorem jest rok początku (jak private.season_of w SQL). */
export const seasonOf = (t: number | Date = Date.now()) => { const d = new Date(t); return d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; };
export const seasonLabel = (s: number) => `${s}/${String(s + 1).slice(2)}`;
export const seasonRange = (s: number): [number, number] => [new Date(s, 6, 1).getTime(), new Date(s + 1, 6, 1).getTime()];
