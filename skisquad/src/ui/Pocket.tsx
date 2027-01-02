import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { F } from './theme';
const HOLD = 1500;
/**
 * Tryb kieszonkowy (wersja internetowa): ekran zostaje włączony, bo inaczej Safari zatrzyma GPS,
 * ale jest czarny (OLED prawie nie zużywa wtedy prądu) i reaguje wyłącznie na długie przytrzymanie w wyznaczonym miejscu.
 */
export function Pocket({ open, onClose, time, distance }: { open: boolean; onClose: () => void; time: string; distance: string }) {
  const [lit, setLit] = useState(true), [hold, setHold] = useState(false), t = useRef<ReturnType<typeof setTimeout> | null>(null), d = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wake = () => { setLit(true); if (d.current) clearTimeout(d.current); d.current = setTimeout(() => setLit(false), 5000); };
  const off = () => { if (t.current) clearTimeout(t.current); t.current = null; setHold(false); };
  useEffect(() => { if (open) wake(); return () => { off(); if (d.current) clearTimeout(d.current); }; }, [open]);
  // napisy lekko wędrują, żeby nie wypalić ekranu
  const drift = (Number(time.slice(-4, -3)) % 5) * 12;
  return <Modal visible={open} animationType="fade" onRequestClose={() => {}}><Pressable accessible={false} onPress={wake} style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 90 }}>
    <View style={{ alignItems: 'center', gap: 6, marginTop: drift, opacity: lit ? 1 : 0.28 }}><Text style={{ fontFamily: F.bold, fontSize: 34, color: '#7F9BB5', fontVariant: ['tabular-nums'] }}>{time}</Text><Text style={{ fontFamily: F.semi, fontSize: 17, color: '#5F7A93' }}>{distance}</Text></View>
    {lit ? <Text style={{ fontFamily: F.semi, fontSize: 16, lineHeight: 23, color: '#7F9BB5', textAlign: 'center', paddingHorizontal: 40 }}>GPS nagrywa. Schowaj telefon, ale nie naciskaj bocznego przycisku.</Text> : null}
    <Pressable accessibilityRole="button" accessibilityLabel="Odblokuj" accessibilityHint="Przytrzymaj półtorej sekundy" onPressIn={() => { wake(); setHold(true); t.current = setTimeout(() => { off(); onClose(); }, HOLD); }} onPressOut={off} style={{ width: 210, height: 64, borderRadius: 32, borderWidth: 2, borderColor: hold ? '#30A9DF' : '#1D3247', alignItems: 'center', justifyContent: 'center', opacity: lit ? 1 : 0.35 }}><Text selectable={false} style={{ fontFamily: F.semi, fontSize: 16, color: hold ? '#fff' : '#7F9BB5' }}>{hold ? 'Trzymaj…' : 'Przytrzymaj, aby wrócić'}</Text></Pressable></Pressable></Modal>;
}
