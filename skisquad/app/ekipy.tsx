import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useQuery } from '@/data/query';
import { pickGroup, useApp } from '@/state/app';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/icons';
import { Button, Card, Empty, Field, Loading, Row, Screen, Sheet, T, toast } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
export const parseCode = (s: string) => { const m = /dolacz\/([A-Za-z0-9-]+)/.exec(s), c = (m?.[1] ?? s).replace(/[^A-Za-z0-9]/g, '').toUpperCase(); return c.length >= 6 && c.length <= 16 ? c : null; };
export default function Ekipy() {
  const t = useTheme(), b = useApp((s) => s.backend)!, g = useApp((s) => s.groupId), q = useQuery('groups', (x) => x.groups()), [sheet, setSheet] = useState<null | 'new' | 'join' | 'scan'>(null), [name, setName] = useState(''), [code, setCode] = useState(''), [perm, ask] = useCameraPermissions();
  const join = async (raw: string) => { const c = parseCode(raw); if (!c) throw new Error('Nieprawidłowy kod'); const id = await b.join(c); setSheet(null); setCode(''); await pickGroup(id); toast('Jesteś w ekipie'); router.push(`/ekipa/${id}`); };
  return <Screen title="Ekipy" onRefresh={q.reload}>{q.data ? q.data.length ? q.data.map((x) => <Row key={x.id} left={<Avatar uri={x.photo} name={x.name} size={42} />} title={x.name} sub={`${x.members} ${x.members === 1 ? 'osoba' : x.members < 5 ? 'osoby' : 'osób'}${x.id === g ? ' · aktywna na mapie i w rankingu' : ''}`} onPress={() => router.push(`/ekipa/${x.id}`)} />) : <Empty icon="users" title="Nie masz jeszcze ekipy" text="Ekipa jest prywatna: widzą się tylko zaproszone osoby." /> : q.error ? <T>{q.error}</T> : <Loading />}
    <Button title="Utwórz ekipę" icon="plus" onPress={() => setSheet('new')} /><Button kind="glass" title="Dołącz kodem" icon="adduser" onPress={() => setSheet('join')} /><Button kind="glass" title="Zeskanuj kod QR" icon="qr" onPress={() => setSheet('scan')} />
    <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title="Nowa ekipa"><Field label="Nazwa" value={name} onChangeText={setName} placeholder="np. Ekipa z pracy" maxLength={60} autoFocus /><Button title="Utwórz" disabled={!name.trim()} onPress={async () => { const id = await b.createGroup(name); setSheet(null); setName(''); await pickGroup(id); router.push(`/ekipa/${id}`); }} /></Sheet>
    <Sheet open={sheet === 'join'} onClose={() => setSheet(null)} title="Dołącz do ekipy"><Field label="Kod zaproszenia" value={code} onChangeText={setCode} placeholder="XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} maxLength={60} /><Button title="Dołącz" disabled={!parseCode(code)} onPress={() => join(code)} /></Sheet>
    <Sheet open={sheet === 'scan'} onClose={() => setSheet(null)} title="Zeskanuj kod QR">{perm?.granted ? <View style={{ height: 340, borderRadius: 20, overflow: 'hidden' }}><CameraView style={{ flex: 1 }} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={sheet === 'scan' ? (e) => { if (!/skisquad|dolacz/i.test(e.data)) return; setSheet(null); join(e.data).catch((x) => toast(x.message, 'error')); } : undefined} /></View> : <Card><View style={{ gap: 12, alignItems: 'center' }}><Icon name="camera" size={34} color={t.primary} /><T style={{ textAlign: 'center' }}>Aparat jest potrzebny tylko do odczytania kodu.</T><Button title="Włącz aparat" onPress={async () => { const p = await ask(); if (!p.granted && !p.canAskAgain) Linking.openSettings(); }} /></View></Card>}</Sheet></Screen>;
}
