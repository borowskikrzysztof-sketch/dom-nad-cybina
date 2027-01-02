import Constants from 'expo-constants';
import type { Presence } from './presence.types';

/** Darmowy wariant (podpis zwykłym Apple ID) nie zawiera rozszerzenia Live Activity – nagrywanie działa tak samo. */
const impl: typeof import('./rideActivity') | null = Constants.expoConfig?.extra?.free ? null : require('./rideActivity');
export async function showPresence(p: Presence) { await impl?.showPresence(p); }
export async function hidePresence() { await impl?.hidePresence(); }
