// Zamienniki modułów natywnych: reszta kodu (logowanie, konta, backend, synchronizacja) jest prawdziwa.
import { createHash, randomUUID as uuid } from 'node:crypto';
export const Platform = { OS: 'web', select: (o: any) => o.web ?? o.default };
export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
export const Appearance = { setColorScheme() {} };
export const randomUUID = uuid; export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' }; export const digestStringAsync = async (_: string, s: string) => createHash('sha256').update(s).digest('hex');
export const AFTER_FIRST_UNLOCK = 0; export const maybeCompleteAuthSession = () => {}; export const openAuthSessionAsync = async () => ({ type: 'cancel' }); export const createURL = (p: string) => `skisquad://${p}`; export const parse = (u: string) => ({ queryParams: Object.fromEntries(new URL(u).searchParams) });
export const ImageManipulator = {}; export const SaveFormat = {}; export const signInAsync = async () => ({}); export const AppleAuthenticationScope = {};
const m = new Map<string, string>(); (globalThis as any).localStorage ??= { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
export default {};
