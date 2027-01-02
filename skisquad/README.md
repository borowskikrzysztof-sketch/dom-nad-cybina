# SkiSquad

Aplikacja na iPhone'a i Androida do wspólnych wyjazdów na narty i snowboard: nagrywanie zjazdów, mapa ekipy, rankingi, wyjazdy, wydatki, zdjęcia.

| Dokument | Zawartość |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | budowa aplikacji, algorytm GPS, baza, bezpieczeństwo |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | styl ICE i komponenty |
| [TESTING.md](TESTING.md) | raport z testów i scenariusze na prawdziwy telefon |
| [TASKS.md](TASKS.md) / [PROGRESS.md](PROGRESS.md) | co zostało, stan etapów |
| [CHANGELOG.md](CHANGELOG.md) | historia zmian |

## 1. Najszybciej: tryb demo
Aplikacja bez żadnej konfiguracji działa w trybie demo (fikcyjna ekipa, symulowany GPS). W trybie demo można też włączyć prawdziwy GPS: Ustawienia → „Używaj prawdziwego GPS".

**Android z telefonu, bez komputera:** GitHub → *Actions* → *SkiSquad* → najnowsze uruchomienie → *Artifacts* → `SkiSquad-apk`. Rozpakuj ZIP, dotknij pliku APK i zezwól na instalację z tego źródła. To kompilacja z podpisem testowym.

## ZA DARMO – cała ekipa za 0 zł
Nie potrzeba karty płatniczej. Nic z poniższego samo nie zacznie kosztować.

### Krok 1: serwer (ok. 10 minut, da się z telefonu)
1. [supabase.com](https://supabase.com) → *Start your project* → nowy projekt, region *Frankfurt*, plan *Free*.
2. Otwórz na GitHubie plik `skisquad/supabase/setup.sql`, skopiuj całość, w Supabase wybierz *SQL Editor*, wklej i naciśnij *Run*.
3. *Authentication → Sign In / Providers → Email*: wyłącz **Confirm email**. Dzięki temu nie potrzeba żadnej poczty. Konsekwencja: zapomniane hasło ustawisz znajomemu tylko Ty, w panelu. Zanim wyłączysz, wiedz, że ktoś może założyć konto na cudzy adres – do ekipy i tak wejdzie tylko z kodem.
4. *Project Settings → API Keys*: skopiuj adres projektu i klucz **publishable** (nigdy *secret*).
5. GitHub → *Settings → Secrets and variables → Actions → Variables*: dodaj `EXPO_PUBLIC_SUPABASE_URL` i `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Oba są jawne z założenia, danych pilnują reguły bazy.
6. *Actions → SkiSquad → Run workflow*. Powstaną nowe pliki aplikacji połączone z Twoim serwerem.

### Krok 2a: Android
*Actions* → ostatnie uruchomienie → *SkiSquad-apk* → rozpakuj → zainstaluj. Działa bez terminu ważności. Aktualizacja: zainstaluj nowszy plik.

### Krok 2b: iPhone przez internet (bez Maca, AltStore i trybu dewelopera)
Otwórz adres wersji internetowej w Safari → Udostępnij → **Do ekranu początkowego**. SkiSquad ma wtedy ikonę i działa na pełnym ekranie.
iPhone zatrzymuje strony po zablokowaniu ekranu, dlatego są dwa sposoby nagrywania:
- **Schowaj do kieszeni** – ekran zostaje włączony, ale jest czarny i nie reaguje na dotyk.
- **Nagrywanie z zablokowanym ekranem** (Jazda → „Nagrywaj po zablokowaniu” albo Ustawienia) – trasę nagrywa darmowa aplikacja Overland i wysyła na Wasz serwer, a SkiSquad dodaje zjazdy do historii i rankingu. Pozycję na żywo włącza się osobnym przełącznikiem na tym samym ekranie.

Budowanie: `WEB_BASE=/nazwa-repo EXPO_PUBLIC_SUPABASE_URL=… EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… npm run build:pwa` → katalog `dist-www` na dowolny darmowy hosting (np. GitHub Pages). Istniejąca baza potrzebuje migracji `20261226100400_tracker.sql` i `20261226100500_tracker_live.sql`.

### Krok 2c: iPhone, pełna aplikacja bez płatnego konta
Potrzebny jest **komputer** (Windows lub Mac) i zwykłe, darmowe Apple ID. Najwygodniej [AltStore Classic](https://faq.altstore.io/):
1. Zainstaluj AltServer na komputerze, przez niego AltStore na iPhonie.
2. *Ustawienia → Prywatność i ochrona → Tryb dewelopera* → włącz.
3. Pobierz *SkiSquad-iPhone* z zakładki Actions, rozpakuj i otwórz `SkiSquad.ipa` w AltStore (*My Apps → +*).

Ograniczenia Apple dla darmowego konta:
- **Aplikacja działa 7 dni** i trzeba ją odświeżyć: AltStore robi to przy komputerze z włączonym AltServerem w tym samym Wi-Fi. Odśwież w przeddzień wyjazdu; na wyjazd dłuższy niż tydzień weź laptop.
- Najwyżej 3 takie aplikacje na iPhonie. Dane zostają przy odświeżaniu.
- Bez push, logowania Apple i Live Activity. Nagrywanie w tle, mapa, rankingi i e-mail z hasłem nie zależą od tych funkcji.
- Instaluj IPA wyłącznie z własnego repozytorium. AltServer dostaje Twoje Apple ID, więc możesz użyć osobnego konta Apple.

Repozytorium musi pozostać **publiczne**, żeby kompilacje były bez limitu. W prywatnym darmowa pula starcza na kilka kompilacji iPhone'a miesięcznie.

---
Dalsze rozdziały opisują pełniejszą konfigurację i sklepy z aplikacjami. Do używania w ekipie nie są potrzebne.

## 2. Serwer (Supabase, plan darmowy)
1. Załóż projekt na [supabase.com](https://supabase.com), region w UE.
2. Na komputerze z Node 22, w katalogu `skisquad`:
   ```bash
   npm ci
   npx supabase login
   npx supabase link --project-ref ID_PROJEKTU
   npx supabase db push        # tabele, funkcje, reguły dostępu, zasobniki na zdjęcia
   ```
3. **Poczta – obowiązkowo.** Wbudowana poczta Supabase wysyła tylko do członków Twojego projektu, 2 wiadomości na godzinę. W *Authentication → SMTP* podłącz własną skrzynkę lub darmowego dostawcę.
4. W *Authentication → Email Templates* wklej `supabase/templates/confirmation.html` (Confirm signup) i `recovery.html` (Reset password). Aplikacja prosi o kod, więc szablon musi zawierać `{{ .Token }}`. Ustaw długość kodu na 6.
5. *Authentication → URL Configuration*: Site URL `skisquad://`, dodatkowy adres `skisquad://**`.
6. Skopiuj `.env.example` do `.env` i wpisz adres projektu oraz klucz **publishable**. Klucza `service_role` / `sb_secret_` nigdy nie wpisuj do aplikacji.

### Google i Apple
- **Google:** w Google Cloud utwórz klienta OAuth typu *Web application*, adres zwrotny z panelu Supabase, wpisz ID i sekret w *Authentication → Providers → Google*.
- **Apple:** włącz *Sign in with Apple* dla identyfikatora aplikacji i dodaj ten identyfikator jako *Client ID* w Supabase. Logowanie Apple na Androidzie wymaga dodatkowo *Services ID* i sekretu.

### Powiadomienia push
```bash
npx supabase functions deploy push
npx supabase secrets set PUSH_WEBHOOK_SECRET=dlugi-losowy-ciag
```
Następnie *Database → Webhooks*: tabela `notifications`, zdarzenie INSERT, adres funkcji `push`, nagłówek `x-webhook-secret` z tą samą wartością. Android wymaga też darmowego projektu Firebase (`google-services.json` jako plik poza repozytorium i klucz FCM V1 wgrany przez `eas credentials`).

## 3. Kompilacja w chmurze (EAS)
```bash
npx eas-cli login
npx eas-cli init                      # ID wpisz do .env jako EAS_PROJECT_ID
npx eas-cli env:create                # dodaj EXPO_PUBLIC_* i EAS_PROJECT_ID dla development/preview/production
```
Przed pierwszą kompilacją ustaw własny `APP_BUNDLE_ID`. Po publikacji nie można go zmienić.

### iPhone
Wymagane: iPhone i konto Apple Developer. Mac nie jest potrzebny.
```bash
npx eas-cli device:create                                  # rejestracja iPhone'a przez link/QR
npx eas-cli build -p ios --profile preview                 # po zakończeniu otwórz link na iPhonie
```
Na iPhonie włącz *Ustawienia → Prywatność i ochrona → Tryb dewelopera*.

### TestFlight
```bash
npx eas-cli build -p ios --profile production --auto-submit
```
App Store Connect → TestFlight → dodaj testerów. Do 100 testerów wewnętrznych nie czeka na recenzję; zewnętrzni wymagają krótkiej recenzji Apple. W opisie dla recenzenta napisz, że lokalizacja w tle działa wyłącznie po naciśnięciu „Rozpocznij jazdę" i że aplikację można obejrzeć w trybie demo.

### Android
```bash
npx eas-cli build -p android --profile preview             # APK do instalacji z linku
npx eas-cli build -p android --profile production          # AAB do Google Play
```
W Play Console zadeklaruj usługę pierwszoplanową typu *location* i wypełnij formularz bezpieczeństwa danych.

## 4. Praca nad kodem
```bash
npm ci
npm run web            # podgląd w przeglądarce (demo)
npx expo run:android   # lub run:ios na Macu; Expo Go nie wystarczy – są moduły natywne
npm run typecheck && npm test
npm run test:db        # wymaga PostgreSQL ≥16 w systemie
npm run test:live      # prawdziwy Supabase Auth i PostgREST na localhost (Linux x64)
npm run export:web && npm run test:e2e   # wymaga Playwright
```

## 5. Koszty (sprawdzone 26.12.2026, ceny netto)
| Usługa | Dla ekipy znajomych | Kiedy rośnie |
|---|---|---|
| [Supabase](https://supabase.com/pricing) | 0 zł: 500 MB bazy, 1 GB plików, 5 GB transferu | Pro od 25 USD/mies.; darmowy projekt usypia po tygodniu bez ruchu (latem trzeba go wznowić) |
| [Expo EAS](https://expo.dev/pricing) | 0 zł: 15 kompilacji Android i 15 iOS miesięcznie | Starter 19 USD/mies. |
| [Apple Developer](https://developer.apple.com/programs/whats-included/) | 99 USD/rok – tylko dla TestFlight i App Store; darmowa droga jest opisana wyżej | – |
| [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435) | 25 USD jednorazowo, tylko dla publikacji w sklepie (APK bez opłat) | – |
| Mapy, pogoda, Expo Push, Firebase FCM | 0 zł | Open-Meteo jest darmowe tylko do użytku niekomercyjnego |

Szacunek miejsca: dzień jazdy to ok. 10–15 tys. pomiarów. Cztery osoby przez kilkanaście dni w sezonie mieszczą się w planie darmowym; zdjęcia (ok. 0,4 MB każde) zajmą 1 GB po ok. 2500 sztukach.

## 6. Ograniczenia, których nie da się obejść
- **iPhone:** przesunięcie aplikacji w górę na liście ostatnich zatrzymuje nagrywanie. Zapisane pomiary zostają, a aplikacja proponuje wznowienie. System nie pozwala jej samej się włączyć.
- **Android:** niektórzy producenci (Xiaomi, Huawei, Oppo, starsze Samsungi) ubijają aplikacje w tle. Trzeba wyłączyć dla SkiSquad optymalizację baterii.
- Pozycja na żywo wymaga zasięgu. Nagrywanie działa bez sieci.
- Dokładność prędkości zależy od GPS telefonu; w lesie i głębokiej kieszeni spodziewaj się błędów kilku km/h.
- Aktualny stan tras i wyciągów nie jest pokazywany, bo nie ma otwartego, wiarygodnego źródła.
- Aplikacja nie zastępuje mapy ani numerów ratunkowych: 985, 601 100 300, 112.
