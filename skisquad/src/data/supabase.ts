import 'react-native-url-polyfill/auto';
import { createClient, processLock, type Session as AuthSession } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

export const api = () => ({ url, key });
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
/** Bez kluczy aplikacja działa w trybie demo i jasno o tym informuje. */
export const configured = /^https?:\/\//.test(url) && key.length > 20;

/** Pęk kluczy iOS / Keystore. Wpisy > 2 KB dzielimy na części. */
const CH = 1800, opt = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
export const secure = Platform.OS === 'web' ? {
  getItem: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
  setItem: async (k: string, v: string) => { globalThis.localStorage?.setItem(k, v); },
  removeItem: async (k: string) => { globalThis.localStorage?.removeItem(k); },
} : {
  async getItem(k: string) {
    const n = Number(await SecureStore.getItemAsync(`${k}.n`, opt)); if (!n) return null;
    const p = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`, opt)));
    return p.some((x) => x == null) ? null : p.join('');
  },
  async setItem(k: string, v: string) {
    const n = Math.ceil(v.length / CH);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${k}.${i}`, v.slice(i * CH, (i + 1) * CH), opt);
    await SecureStore.setItemAsync(`${k}.n`, String(n), opt);
  },
  async removeItem(k: string) {
    const n = Number(await SecureStore.getItemAsync(`${k}.n`, opt)) || 0;
    await SecureStore.deleteItemAsync(`${k}.n`, opt);
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, opt);
  },
};
export const supabase = createClient(configured ? url : 'http://localhost', configured ? key : 'brak-konfiguracji', {
  auth: { storage: secure, autoRefreshToken: configured, persistSession: true, detectSessionInUrl: false, flowType: 'pkce', lock: processLock, storageKey: 'skisquad-auth' },
});
if (configured && Platform.OS !== 'web') AppState.addEventListener('change', (s) => { if (s === 'active') supabase.auth.startAutoRefresh(); else supabase.auth.stopAutoRefresh(); });

export type Account = { userId: string; email: string; name: string };
const LIST = 'skisquad-accounts';
/** Przełączanie kont: tokeny każdego konta leżą osobno w pęku kluczy, a dane – w osobnych bazach SQLite. */
export const accounts = {
  async list(): Promise<Account[]> { return JSON.parse((await secure.getItem(LIST)) ?? '[]'); },
  async remember(s: AuthSession, name?: string) {
    const l = await this.list(), o = l.find((a) => a.userId === s.user.id);
    await secure.setItem(LIST, JSON.stringify([{ userId: s.user.id, email: s.user.email ?? '', name: name || o?.name || s.user.user_metadata?.display_name || s.user.email || 'Konto' }, ...l.filter((a) => a.userId !== s.user.id)]));
    await secure.setItem(`acct.${s.user.id}`, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token }));
  },
  async switchTo(userId: string) {
    const t = await secure.getItem(`acct.${userId}`); if (!t) throw new Error('Zaloguj się ponownie na to konto');
    const { error } = await supabase.auth.setSession(JSON.parse(t));
    if (error) { await this.forget(userId); throw new Error('Sesja wygasła – zaloguj się ponownie'); }
  },
  async forget(userId: string) { await secure.setItem(LIST, JSON.stringify((await this.list()).filter((a) => a.userId !== userId))); await secure.removeItem(`acct.${userId}`); },
};
const PL: [RegExp, string][] = [
  [/invalid login credentials/i, 'Nieprawidłowy e-mail lub hasło'], [/email not confirmed/i, 'Potwierdź adres – kliknij link w wiadomości e-mail'], [/already registered|already been registered/i, 'Konto z tym adresem już istnieje'],
  [/password should be|weak password/i, 'Hasło jest za słabe – użyj co najmniej 8 znaków'], [/valid email|invalid format/i, 'Nieprawidłowy adres e-mail'], [/rate limit|too many/i, 'Zbyt wiele prób – odczekaj chwilę'], [/network|fetch failed|failed to fetch|timeout/i, 'Brak połączenia z internetem'],
  [/token has expired|otp_expired|invalid.*token/i, 'Kod wygasł lub jest nieprawidłowy'], [/different from the old/i, 'Nowe hasło musi różnić się od poprzedniego'],
];
export const plError = (e: any): string => { const m = String(e?.message ?? e ?? 'Nieznany błąd'); return PL.find(([r]) => r.test(m))?.[1] ?? m; };
