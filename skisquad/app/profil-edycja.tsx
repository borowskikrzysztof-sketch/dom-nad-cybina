import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { Level, Profile, Sport } from '@/data/backend';
import { refreshProfile, useApp } from '@/state/app';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/icons';
import { Button, Card, Field, Loading, Row, Screen, Segmented, T, toast } from '@/ui/kit';
import { pickPhoto } from '@/ui/pick';
import { useTheme } from '@/ui/theme';
const LV: [Level, string][] = [['beginner', 'Początkujący'], ['intermediate', 'Średnio zaawansowany'], ['advanced', 'Zaawansowany'], ['expert', 'Ekspert']];
export default function Edycja() { const p = useApp((s) => s.profile); return p ? <Form p={p} /> : <Screen title="Edytuj profil"><Loading /></Screen>; }
function Form({ p }: { p: Profile }) {
  const t = useTheme(), b = useApp((s) => s.backend)!, [name, setName] = useState(p.name), [nick, setNick] = useState(p.nickname ?? ''), [sport, setSport] = useState<Sport>(p.sport), [lv, setLv] = useState<Level>(p.level);
  return <Screen title="Edytuj profil"><View style={{ alignItems: 'center', gap: 12 }}><Avatar uri={p.avatar} name={p.name} size={124} ring="#fff" /><Button kind="glass" icon="camera" title="Zmień zdjęcie" onPress={async () => { const u = await pickPhoto(true); if (u) { await b.setAvatar(u); await refreshProfile(); toast('Zdjęcie zapisane'); } }} /></View>
    <Card pad={16}><View style={{ gap: 13 }}><Field label="Imię" value={name} onChangeText={setName} maxLength={40} /><Field label="Pseudonim (opcjonalnie)" value={nick} onChangeText={setNick} maxLength={30} /><T v="small" color={t.soft}>Na czym jeździsz</T><Segmented<Sport> items={[['ski', 'Narty'], ['snowboard', 'Snowboard']]} value={sport} onChange={setSport} /></View></Card>
    <T v="h3">Poziom</T>{LV.map(([k, l]) => <Row key={k} icon="mountain" title={l} onPress={() => setLv(k)} right={lv === k ? <Icon name="check" color={t.primary} /> : undefined} />)}<Button title="Zapisz" icon="check" disabled={!name.trim()} onPress={async () => { await b.updateProfile({ name: name.trim(), nickname: nick.trim() || null, sport, level: lv }); await refreshProfile(); toast('Profil zapisany'); router.back(); }} /></Screen>;
}
