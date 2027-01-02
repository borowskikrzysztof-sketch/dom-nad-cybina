export type Expense = { id: string; tripId: string; title: string; amount: number; currency: string; paidBy: string | null; createdBy: string | null; settlement: boolean; createdAt: number; shares: { userId: string; cents: number }[] };
/** Dzieli kwotę po równo co do grosza: reszta trafia po 1 gr do pierwszych osób. */
export function splitEven(amount: number, users: string[]) {
  const b = Math.floor(amount / users.length), r = amount - b * users.length;
  return users.map((userId, i) => ({ userId, cents: b + (i < r ? 1 : 0) }));
}
export function balances(list: Expense[], currency = 'PLN'): Map<string, number> {
  const m = new Map<string, number>(), add = (u: string, v: number) => m.set(u, (m.get(u) ?? 0) + v);
  for (const e of list) { if (e.currency !== currency || !e.paidBy) continue; add(e.paidBy, e.amount); for (const s of e.shares) add(s.userId, -s.cents); }
  return m;
}
/** Minimalna w praktyce liczba przelewów: największy dłużnik spłaca największego wierzyciela. */
export function settle(bal: Map<string, number>) {
  const p = [...bal].filter(([, v]) => v).map(([u, v]) => ({ u, v })), out: { from: string; to: string; cents: number }[] = [];
  for (;;) {
    p.sort((a, b) => a.v - b.v); const d = p[0], c = p[p.length - 1];
    if (!d || !c || d.v >= 0 || c.v <= 0) return out;
    const x = Math.min(-d.v, c.v); out.push({ from: d.u, to: c.u, cents: x }); d.v += x; c.v -= x;
  }
}
