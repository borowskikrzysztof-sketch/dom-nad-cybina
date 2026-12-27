# Raport z testów

## Sprawdzone automatycznie
| Zestaw | Polecenie | Wynik 26.12.2026 |
|---|---|---|
| Algorytmy, SQLite, kolejka offline, demo | `npm test` | 40/40 |
| Baza: RLS, role, rankingi, duplikaty, współbieżność (8 osób) | `npm run test:db` | 22/22 na PostgreSQL 16 |
| Kod aplikacji ↔ prawdziwy Supabase Auth 2.200 i PostgREST 16.8 | `npm run test:live` | 14/14 |
| Ten sam przepływ na serwerze ekipy w chmurze Supabase, z Realtime i Storage (konta testowe są usuwane) | `npm run test:cloud` | 14/14 |
| Cała aplikacja w przeglądarce (demo) | `npm run test:e2e` | 13/13 |
| Typy TypeScript, pakiety JS iOS/Android/web, `expo prebuild` | – | bez błędów |
| Aplikacja na symulatorze iPhone'a: ekrany, GPS w tle, zabicie procesu | `tests/ios/smoke.py` (GitHub Actions) | 27.12.2026: cały test przeszedł 3 razy – w tle 54–60 pomiarów w 60 s, największa przerwa 2 s, jazda odzyskana po zabiciu procesu; zablokowany ekran prawdziwego iPhone'a niesprawdzony; aktualny wynik w zakładce Actions |
| Prawdziwy dzień na stoku (27.12.2026, Białka, 2 iPhone'y z Overland) | porównanie z Apple Watch | dokładny ślad: 14 i 4 zjazdy rozpoznane; ślad zgrubny: 12 z 12 zjazdów od włączenia Overland (zegarek: 13, pierwszy sprzed włączenia), wcześniej 32 fałszywe odcinki |
| Prawdziwy APK na emulatorze Androida 14: ekrany, GPS przy wygaszonym ekranie, zabicie procesu | `tests/android/smoke.py` (GitHub Actions) | 27.12.2026: 12 z 12 prób w całości – 40–44 pomiary w 54 s ruchu przy wygaszonym ekranie, 6 zabić i otwarć bez awarii, 1 zjazd (682–739 m); w 2 z nich dopiero po powtórce, bo zrestartował się system emulatora (w zbadanym przypadku Watchdog: usługa GNSS systemu zablokowana po zgaszeniu ekranu); bez próby na prawdziwym telefonie; losowa awaria przy starcie (GWP-ASan w silniku Hermes) wyłączona w manifeście; ciśnienie emulatora musi iść za wysokością, bo Android koryguje nim wysokość z GPS; aktualny – wynik w zakładce Actions |

Co obejmują m.in.: błąd dystansu (< 10% przy zwykłym szumie, < 17% z zanikami sygnału), odrzucanie skoków prędkości, samochód i chodzenie poza statystykami, odzyskanie sesji po zabiciu procesu, ponowna wysyłka bez duplikatów, rejestracja z kodem, reset hasła, przełączanie kont, brak dostępu obcych do pozycji, usunięcie konta.

Ślady GPS w testach są **symulowane** na prawdziwych trasach. To nie zastępuje jazdy.

**Wersja internetowa** (`npm run build:live && npm run test:web`, Chromium + lokalny Supabase): rejestracja, jazda z GPS przeglądarki, tryb kieszonkowy, przeładowanie w trakcie jazdy, import GPX, połączenie dla Overland, start bez sieci. Odbiór śladu w tle, ochrona kodem i brak duplikatów: `npm run test:live`.

## Niesprawdzone – wymaga telefonu lub kont
- Tryb kieszonkowy przez cały dzień oraz pełny dzień na stoku z Overland.

**Na prawdziwym iPhonie (26.12.2026):** ikona na ekranie początkowym, GPS w Safari (±5 m), konfiguracja Overland jednym linkiem i wysyłka 1 pomiaru na sekundę na serwer. Nagrywania przy zablokowanym ekranie jeszcze nie potwierdzono.
- nagrywanie przy zablokowanym ekranie, zużycie baterii, prawdziwy GPS i barometr
- Live Activity, powiadomienie Androida, push, aparat, haptyka, logowanie Apple/Google
- mapa MapLibre i pobieranie map offline na urządzeniu
- kompilacja i podpis iOS

## Scenariusze na telefonie (iPhone i Android)
Wynik zapisuj w tabeli: telefon, system, data, OK/uwagi. Zacznij od spaceru lub autobusu, zanim pojedziesz na stok.

1. **Zgody.** Odmów lokalizacji → komunikat i przejście do ustawień. Włącz przybliżoną → prośba o dokładną. Wyłącz GPS w systemie → komunikat.
2. **Blokada ekranu.** Start, zablokuj, 30 min ruchu. Oczekiwane: ciągły ślad, brak luk > 60 s, wskaźnik lokalizacji widoczny.
3. **Tryb samolotowy.** Nagraj 3 zjazdy bez sieci, zakończ, włącz sieć. Zjazdy pojawiają się raz, ze statusem „zweryfikowany".
4. **Zamknięcie siłą.** W trakcie jazdy zamknij aplikację z listy ostatnich, odczekaj 5 min, otwórz. Pojawia się pytanie o wznowienie, ślad sprzed zamknięcia jest cały.
5. **Restart i rozładowanie telefonu** w trakcie jazdy – jak wyżej.
6. **Połączenie, muzyka, aparat** podczas nagrywania nie przerywają śladu.
7. **Rozpoznawanie.** Notuj ręcznie zjazdy i wyciągi przez godzinę; porównaj z sesją. Cel: różnica najwyżej 1 zjazd na 10.
8. **Odniesienie.** Jedź równolegle z zegarkiem lub inną aplikacją: dystans ±10%, prędkość maks. ±5 km/h.
9. **Bateria.** Cały dzień (6 h) w profilu dokładnym i osobno w zrównoważonym; zapisz % na start i koniec.
10. **Mróz** poniżej −10°C, telefon w kieszeni wewnętrznej, ostrzeżenia przy 20% i 10%.
11. **Dojazd samochodem** na stok przy włączonym nagrywaniu – 0 zjazdów.
12. **Rękawiczki i słońce.** Start, pauza, przytrzymanie „Zakończ", czytelność w pełnym słońcu.
13. **Prywatność.** Osoba B widzi A tylko podczas jazdy i po zgodzie A; po wyłączeniu znika natychmiast. Osoba spoza ekipy nie widzi nic.
14. **Ranking** na 2–4 telefonach zgodny u wszystkich.
15. **iPhone:** Live Activity na ekranie blokady i w Dynamic Island, pauza, zakończenie. **Android:** powiadomienie stałe, wyłączona i włączona optymalizacja baterii.
16. **Konta:** rejestracja, reset hasła, drugie konto na tym samym telefonie, usunięcie konta.
