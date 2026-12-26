import { useState } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { dateRange, dayKey } from '@/core/format';
import type { Skipass } from '@/data/backend';
import { useQuery } from '@/data/query';
import { resortName } from '@/services/resorts';
import { useApp } from '@/state/app';
import { Calendar } from '@/ui/Calendar';
import { Button, Card, confirm, Empty, Field, Loading, Press, Screen, Sheet, T } from '@/ui/kit';
import { Icon } from '@/ui/icons';
import { F, useTheme } from '@/ui/theme';
export default function Skipassy() {
  const t = useTheme(), b = useApp((s) => s.backend)!, rid = useApp((s) => s.resortId), q = useQuery('skipasses', (x) => x.skipasses()), today = dayKey(Date.now()), [ed, setEd] = useState<(Omit<Skipass, 'id'> & { id?: string }) | null>(null), [see, setSee] = useState<Skipass | null>(null);
  const day = (d: string) => setEd((e) => e && (!e.from || (e.from && e.to && e.from !== e.to) || d < e.from ? { ...e, from: d, to: d } : { ...e, to: d }));
  return <Screen title="Portfel skipassów" onRefresh={q.reload}>{q.data ? q.data.length ? q.data.map((s) => { const old = !!s.to && s.to < today; return <Press key={s.id} onPress={() => setSee(s)} accessibilityLabel={s.label}><Card tint={old ? undefined : ['#1B7BEA', '#0A3F87']} pad={18}><View style={{ gap: 12, opacity: old ? 0.6 : 1 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Icon name="ticket" color={old ? t.text : '#fff'} /><T v="h2" color={old ? t.text : '#fff'} style={{ flex: 1 }}>{s.label}</T>{old ? <T v="small">nieważny</T> : null}</View><T color={old ? t.soft : '#D8EEFF'}>{resortName(s.resortId)}</T><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T color={old ? t.text : '#fff'} style={{ fontFamily: F.semi, letterSpacing: 1 }}>{s.code ?? ''}</T><T v="small" color={old ? t.soft : '#D8EEFF'}>{s.from && s.to ? dateRange(s.from, s.to) : ''}</T></View></View></Card></Press>; }) : <Empty icon="ticket" title="Portfel jest pusty" text="Zapisz numer karnetu i termin ważności, aby mieć je zawsze pod ręką." /> : q.error ? <T>{q.error}</T> : <Loading />}
    <Button title="Dodaj skipass" icon="plus" onPress={() => setEd({ label: '', code: '', resortId: rid, from: today, to: today })} /><T v="tiny" color={t.soft} style={{ lineHeight: 17 }}>To notatnik widoczny tylko dla Ciebie. Kod w aplikacji nie zastępuje karty na bramce – wyciągi czytają chip w karnecie.</T>
    <Sheet open={!!ed} onClose={() => setEd(null)} title={ed?.id ? 'Edytuj skipass' : 'Nowy skipass'}>{ed ? <><Field label="Nazwa" value={ed.label} onChangeText={(label) => setEd({ ...ed, label })} placeholder="np. Karnet 3-dniowy" maxLength={60} /><Field label="Numer karnetu (opcjonalnie)" value={ed.code ?? ''} onChangeText={(code) => setEd({ ...ed, code })} maxLength={80} /><T v="small" color={t.soft}>Ważność{ed.from ? `: ${dateRange(ed.from, ed.to ?? ed.from)}` : ''}</T><Card pad={10}><Calendar from={ed.from} to={ed.to} onDay={day} /></Card><Button title="Zapisz" icon="check" disabled={!ed.label.trim()} onPress={async () => { await b.saveSkipass({ ...ed, label: ed.label.trim(), code: ed.code?.trim() || null }); await q.reload(); setEd(null); }} /></> : null}</Sheet>
    <Sheet open={!!see} onClose={() => setSee(null)} title={see?.label ?? ''}>{see ? <><View style={{ alignItems: 'center', gap: 12 }}>{see.code ? <><View style={{ backgroundColor: '#fff', padding: 16, borderRadius: 20 }}><QRCode value={see.code} size={180} /></View><T selectable style={{ fontFamily: F.black, fontSize: 24 }}>{see.code}</T></> : null}<T color={t.soft}>{resortName(see.resortId)}</T></View><Button kind="glass" icon="pencil" title="Edytuj" onPress={() => { setEd(see); setSee(null); }} /><Button kind="ghost" icon="trash" title="Usuń" onPress={async () => { if (await confirm('Usunąć skipass?', see.label, 'Usuń')) { await b.removeSkipass(see.id); setSee(null); q.reload(); } }} /></> : null}</Sheet></Screen>;
}
