import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { pickGroup, useApp } from '@/state/app';
import { Icon } from '@/ui/icons';
import { Button, Card, Screen, T, toast } from '@/ui/kit';
import { F, useTheme } from '@/ui/theme';
/** Cel linku zaproszenia skisquad://dolacz/KOD. */
export default function Dolacz() {
  const { code } = useLocalSearchParams<{ code: string }>(), t = useTheme(), b = useApp((s) => s.backend), phase = useApp((s) => s.phase), [done, setDone] = useState<string | null>(null), c = (code ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (done) return <Redirect href={`/ekipa/${done}`} />;
  return <Screen title="Zaproszenie"><Card pad={22}><View style={{ alignItems: 'center', gap: 14 }}><Icon name="users" size={46} color={t.primary} /><T v="h2" style={{ textAlign: 'center' }}>Znajomi zapraszają Cię do ekipy</T><T style={{ fontFamily: F.black, fontSize: 27, letterSpacing: 2 }}>{c.slice(0, 4)}-{c.slice(4)}</T><T v="small" color={t.soft} style={{ textAlign: 'center', lineHeight: 19 }}>Członkowie ekipy zobaczą Twój profil i zjazdy w rankingu. Pozycja na żywo pozostaje wyłączona, dopóki sam(a) jej nie włączysz.</T>
    {phase === 'ready' && b ? <Button title="Dołącz do ekipy" icon="check" onPress={async () => { const id = await b.join(c); await pickGroup(id); toast('Jesteś w ekipie'); setDone(id); }} /> : <><T v="small" style={{ textAlign: 'center' }}>Najpierw się zaloguj, a potem ponownie otwórz link lub wpisz kod.</T><Button title="Przejdź do logowania" onPress={() => router.replace('/logowanie')} /></>}</View></Card></Screen>;
}
