import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { accounts, api, configured, plError, supabase } from '../data/supabase';
import { enterLive } from '../state/app';
import type { Session } from '@supabase/supabase-js';
WebBrowser.maybeCompleteAuthSession();
const need = () => { if (!configured) throw new Error('Konta wymagają podłączenia Supabase (plik .env). Tryb demo działa bez konfiguracji.'); };
const chk = (e: unknown) => { if (e) throw new Error(plError(e)); };
async function enter(s: Session | null, name?: string) { if (!s) throw new Error('Nie udało się zalogować'); await accounts.remember(s, name); await enterLive(s.user.id); }

export type AuthOptions = { google: boolean; apple: boolean; mail: boolean };
/** Pokazujemy tylko te sposoby logowania, które właściciel serwera naprawdę włączył. */
export async function authOptions(): Promise<AuthOptions> {
  if (!configured) return { google: true, apple: true, mail: true };
  const { url, key } = api(), r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } }); if (!r.ok) throw new Error('settings');
  const j = await r.json(); return { google: !!j.external?.google, apple: !!j.external?.apple, mail: !j.mailer_autoconfirm };
}
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
export async function signIn(email: string, password: string) { need(); const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password }); chk(error); await enter(data.session); }
/** Zwraca 'code', gdy trzeba potwierdzić adres kodem z e-maila. */
export async function signUp(email: string, password: string, name: string, consent: boolean): Promise<'in' | 'code'> {
  need(); if (!consent) throw new Error('Zaakceptuj zasady prywatności');
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() } } }); chk(error);
  if (data.session) { await enter(data.session, name.trim()); return 'in'; } return 'code';
}
export async function verify(email: string, token: string, type: 'signup' | 'recovery') { need(); const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: type === 'signup' ? 'email' : 'recovery' }); chk(error); if (type === 'signup') await enter(data.session); }
export async function sendReset(email: string) { need(); const { error } = await supabase.auth.resetPasswordForEmail(email.trim()); chk(error); }
export async function setPassword(password: string) { need(); const { error } = await supabase.auth.updateUser({ password }); chk(error); const { data } = await supabase.auth.getSession(); await enter(data.session); }
/** Zmiana hasła zalogowanej osoby – bez przeładowania konta, więc nie przerywa jazdy. */
export async function changePassword(password: string) { need(); const { error } = await supabase.auth.updateUser({ password }); chk(error); }
export async function resend(email: string) { need(); const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() }); chk(error); }

async function oauth(provider: 'google' | 'apple') {
  const redirectTo = Linking.createURL('/logowanie'), { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true, queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined } }); chk(error);
  const r = await WebBrowser.openAuthSessionAsync(data.url!, redirectTo); if (r.type !== 'success') return false;
  const q = Linking.parse(r.url).queryParams, code = q?.code; if (typeof code !== 'string') throw new Error(plError(String(q?.error_description ?? 'Logowanie przerwane')));
  const x = await supabase.auth.exchangeCodeForSession(code); chk(x.error); await enter(x.data.session); return true;
}
export async function google() { need(); return oauth('google'); }
export async function apple() {
  need(); if (Platform.OS !== 'ios') return oauth('apple');
  const raw = Crypto.randomUUID() + Crypto.randomUUID(), nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  let c; try { c = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL], nonce }); } catch (e: any) { if (e.code === 'ERR_REQUEST_CANCELED') return false; throw e; }
  if (!c.identityToken) throw new Error('Apple nie zwróciło tokenu'); const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: c.identityToken, nonce: raw }); chk(error);
  // imię Apple podaje tylko przy pierwszym logowaniu
  const name = c.fullName?.givenName ?? undefined; if (name && data.user) await supabase.from('profiles').update({ display_name: name }).eq('id', data.user.id);
  await enter(data.session, name); return true;
}
