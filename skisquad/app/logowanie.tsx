import Constants from 'expo-constants';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { accounts, configured, type Account } from '@/data/supabase';
import { apple, authOptions, google, resend, sendReset, setPassword, signIn, signUp, validEmail, verify } from '@/services/auth';
import { enterDemo, enterLive, useApp } from '@/state/app';
import { Button, Card, Field, Row, T, tatryEkipa, toast } from '@/ui/kit';
import { Icon, Logo } from '@/ui/icons';
import { Avatar } from '@/ui/Avatar';
import { F, useTheme } from '@/ui/theme';
type Step = 'login' | 'register' | 'confirm' | 'forgot' | 'reset';
export default function Logowanie() {
  const t = useTheme(), i = useSafeAreaInsets(), err0 = useApp((s) => s.error), [step, setStep] = useState<Step>('login'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [name, setName] = useState(''), [code, setCode] = useState(''), [ok, setOk] = useState(false), [tried, setTried] = useState(false), [acc, setAcc] = useState<Account[]>([]);
  const [opt, setOpt] = useState({ google: !configured, apple: !configured, mail: true });
  useEffect(() => { authOptions().then(setOpt).catch(() => {}); accounts.list().then(setAcc).catch(() => {}); }, []);
  const go = (s: Step) => { setStep(s); setTried(false); setCode(''); }, eE = tried && !validEmail(email) ? 'Podaj poprawny adres e-mail' : null, eP = tried && pw.length < 8 ? 'Co najmniej 8 znaków' : null;
  const guard = (c: boolean) => { setTried(true); if (!c) throw new Error('Sprawdź wpisane dane'); };
  const mail = <Field label="E-mail" icon="mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" error={eE} />;
  const pass = (l: string, fresh: boolean) => <Field label={l} icon="lock" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete={fresh ? 'new-password' : 'current-password'} textContentType={fresh ? 'newPassword' : 'password'} error={eP} />;
  const otp = <Field label="Kod z e-maila" value={code} onChangeText={(x) => setCode(x.replace(/\D/g, ''))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={8} style={{ letterSpacing: 6, fontFamily: F.bold, fontSize: 22 }} />;
  const link = (l: string, f: () => void) => <Pressable accessibilityRole="button" hitSlop={8} onPress={f} style={{ alignSelf: 'center', padding: 8 }}><T color={t.primary} style={{ fontFamily: F.semi }}>{l}</T></Pressable>;
  return <View style={{ flex: 1, backgroundColor: t.bg }}><View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }}><Image source={tatryEkipa} style={{ flex: 1 }} contentFit="cover" contentPosition={{ top: '62%', left: '50%' }} /><LinearGradient colors={['rgba(9,50,86,0.8)', 'rgba(9,50,86,0.15)', t.bg]} locations={[0, 0.5, 1]} style={{ position: 'absolute', inset: 0 }} /></View>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: i.top + 46, paddingHorizontal: 18, paddingBottom: i.bottom + 24, gap: 14, width: '100%', maxWidth: 500, alignSelf: 'center' }}>
      <View style={{ alignItems: 'center', gap: 10, marginBottom: 34 }}><Logo size={46} /><Text style={{ fontFamily: F.italic, fontSize: 42, color: '#fff', letterSpacing: -1.5 }}>SkiSquad</Text><T style={{ color: '#fff', fontFamily: F.semi, textShadowColor: 'rgba(8,28,56,0.6)', textShadowRadius: 8 }}>Wspólne wyjazdy. Jeden stok.</T></View>
      {err0 ? <T v="small" color={t.red}>{err0}</T> : null}
      {step === 'login' && acc.length ? <Card><View style={{ gap: 8 }}><T v="h3">Konta na tym telefonie</T>{acc.map((a) => <Row key={a.userId} left={<Avatar name={a.name} size={34} />} title={a.name} sub={a.email} onPress={async () => { try { await accounts.switchTo(a.userId); await enterLive(a.userId); } catch (e: any) { toast(e.message, 'error'); setEmail(a.email); accounts.list().then(setAcc); } }} />)}</View></Card> : null}
      <Card pad={18}><View style={{ gap: 13 }}>
        {step === 'login' ? <><T v="h2">Zaloguj się</T>{mail}{pass('Hasło', false)}<Button title="Zaloguj się" onPress={async () => { guard(validEmail(email) && pw.length > 0); await signIn(email, pw); }} />{link('Nie pamiętam hasła', () => (opt.mail ? go('forgot') : toast('Nowe hasło ustawi Ci osoba, która prowadzi serwer ekipy.')))}
          {opt.google || opt.apple ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ flex: 1, height: 1, backgroundColor: t.hair }} /><T v="tiny" color={t.faint}>albo</T><View style={{ flex: 1, height: 1, backgroundColor: t.hair }} /></View> : null}
          {!opt.apple || Constants.expoConfig?.extra?.free ? null : Platform.OS === 'ios' && configured ? <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE} buttonStyle={t.dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={26} style={{ height: 52 }} onPress={() => apple().catch((e) => toast(e.message, 'error'))} /> : <Button kind="glass" title="Kontynuuj z Apple" onPress={apple} />}{opt.google ? <Button kind="glass" title="Kontynuuj z Google" onPress={google} /> : null}{link('Nie masz konta? Zarejestruj się', () => go('register'))}</> : null}
        {step === 'register' ? <><T v="h2">Nowe konto</T><Field label="Imię" icon="user" value={name} onChangeText={setName} autoComplete="given-name" maxLength={40} error={tried && !name.trim() ? 'Podaj imię' : null} />{mail}{pass('Hasło (min. 8 znaków)', true)}
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ok }} onPress={() => setOk(!ok)} style={{ flexDirection: 'row', gap: 11, alignItems: 'flex-start' }}><View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: tried && !ok ? t.red : ok ? t.primary : t.faint, backgroundColor: ok ? t.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{ok ? <Icon name="check" color="#fff" size={17} stroke={3} /> : null}</View><T v="small" color={t.soft} style={{ flex: 1, lineHeight: 19 }}>Rozumiem, że aplikacja zapisuje moje trasy GPS na moim koncie. Pozycję na żywo widzi tylko ekipa, gdy sam(a) to włączę. Dane mogę w każdej chwili pobrać lub usunąć.</T></Pressable>
          <Button title="Załóż konto" onPress={async () => { guard(validEmail(email) && pw.length >= 8 && !!name.trim() && ok); if ((await signUp(email, pw, name, ok)) === 'code') { go('confirm'); toast('Wysłaliśmy kod na Twój e-mail'); } }} />{link('Mam już konto', () => go('login'))}</> : null}
        {step === 'confirm' ? <><T v="h2">Potwierdź adres</T><T v="small" color={t.soft}>Wpisz kod wysłany na {email}. Sprawdź też folder ze spamem.</T>{otp}<Button title="Potwierdź" disabled={code.length < 6} onPress={() => verify(email, code, 'signup')} /><Button kind="ghost" title="Wyślij kod ponownie" onPress={async () => { await resend(email); toast('Kod wysłany'); }} />{link('Wróć', () => go('login'))}</> : null}
        {step === 'forgot' ? <><T v="h2">Odzyskaj hasło</T>{mail}<Button title="Wyślij kod" onPress={async () => { guard(validEmail(email)); await sendReset(email); setPw(''); go('reset'); toast('Jeśli konto istnieje, kod jest już w drodze'); }} />{link('Wróć do logowania', () => go('login'))}</> : null}
        {step === 'reset' ? <><T v="h2">Ustaw nowe hasło</T>{otp}{pass('Nowe hasło (min. 8 znaków)', true)}<Button title="Zapisz i zaloguj" disabled={code.length < 6} onPress={async () => { guard(pw.length >= 8); await verify(email, code, 'recovery'); await setPassword(pw); toast('Hasło zmienione'); }} />{link('Wróć do logowania', () => go('login'))}</> : null}
      </View></Card>
      <Card><View style={{ gap: 10 }}><T v="h3">Obejrzyj bez konta</T><T v="small" color={t.soft} style={{ lineHeight: 19 }}>Tryb demo pokazuje fikcyjną ekipę i symulowane zjazdy. Jest całkowicie oddzielony od prawdziwych danych.</T><Button kind="glass" icon="flask" title="Uruchom tryb demo" onPress={enterDemo} /></View></Card>
      {!configured ? <T v="tiny" color={t.soft} style={{ textAlign: 'center' }}>Ta wersja nie ma jeszcze podłączonego serwera – konta będą dostępne po konfiguracji Supabase.</T> : null}
    </ScrollView></KeyboardAvoidingView></View>;
}
