# Historia zmian
## 1.1.0 – 26.12.2026
- Wersja internetowa z prawdziwymi kontami: ikona na ekranie początkowym, start bez zasięgu, dane jazdy w pamięci przeglądarki, GPS przeglądarki, tryb kieszonkowy (czarny ekran odporny na dotyk).
- Nagrywanie przy zablokowanym iPhonie w wersji internetowej przez darmową aplikację Overland: ślad trafia na serwer ekipy, a SkiSquad zamienia go w zjazdy.
- Import pliku GPX.
- Zmiana hasła w Ustawieniach.
- Zjazdy z Overland mają własną część na ekranach Start i Jazda: wczytują się same co minutę, a guzik wczytuje cały dzień od razu.
- Przegląd całości: historia bez pustych nagrań, tylko działające ustawienia, czytelne napisy na małych telefonach.
- Zjazdy dopisane bez śladu GPS mają własny opis zamiast pustej mapy i wykresów.
- Ostrzeżenie, gdy Overland przestał wysyłać pomiary.
- Lokalizacja rusza od razu po otwarciu aplikacji, a nie dopiero po „Rozpocznij jazdę”; koniec fałszywego „Brak zgody na lokalizację” na iPhonie.
- Ślad zgrubny (pozycje z Wi‑Fi i nadajników zamiast GPS): zjazdy rozpoznawane po wysokości, fałszywe znikają, zapisane jazdy przeliczają się same; podpowiedź, jak poprawić dokładność w Overland.
- Android: telefony, które zawieszają wysokość na cały zjazd, liczą zjazdy z wysokości na mapie tras. Wcześniejsze jazdy przeliczą się same.
- Overland włączony całą dobę: każdy dzień i każda góra to osobna jazda. Wcześniej zjazdy z innych gór mogły zniknąć; sklejone jazdy podzielą się same.
- Dojazd autem w góry przy słabym GPS nie jest już liczony jako zjazd.
- Prędkość maksymalna liczona wzdłuż stoku, tak jak w Slopes, a nie po mapie.
- Życzenia noworoczne: pokazują się raz, od 1 do 6 stycznia, nigdy w trakcie jazdy.
- Wyjazd w inne góry: aplikacja sama rozpoznaje ośrodek po położeniu i zapisuje do niego jazdę, nawet gdy wybrany był inny.
- Słaby GPS: zjazdy nie wypadają już jako „za szybkie”, a skok wysokości w trakcie nie ukrywa zjazdu. Zapisane jazdy przeliczą się same.
- Zjazdy dopisane na koncie (np. z zegarka) pojawiają się po powrocie do aplikacji, bez zamykania jej. Wcześniej ekran Start mógł pokazać 0 zjazdów.
- Nowe zdjęcie Tatr zrobione przez ekipę na ekranie logowania i grafice podsumowania.
- Prędkość maksymalna liczy się także wtedy, gdy Overland zapisuje pozycję co 5 sekund.
- Ekran Start ostrzega, gdy Overland zapisuje pozycję bez GPS. Nieznana prędkość to „–”, a nie 0,0.
- Po „Zakończ” widać, co się zapisało, a na ekranie Jazda jest suma z dzisiaj. Android ostrzega, gdy oszczędzanie baterii przerywało GPS.
- Android: ekran ekipy pokazuje całą treść (wcześniej karta ze zdjęciem zasłaniała resztę).
- Zjazdy z treningu Apple Watch: własny opis, a zjazdy z GPS z tych samych godzin nie liczą się podwójnie.
- Ranking i historia bez dopisku „poprawione ręcznie”.
- Android: telefony, które podają zawieszoną wysokość (np. Redmi), nie dzielą już zjazdu na dwa i nie robią zjazdu z wyciągu. Zapisane jazdy przeliczają się same.
- Ślad zgrubny oceniany godzina po godzinie: noc w domu nie ukrywa kiepskiego GPS na stoku.
- Android: usunięta losowa awaria przy starcie (GWP-ASan i silnik Hermes).
- Po zabiciu procesu i ponownym otwarciu aplikacja odnawia zamówienie GPS, więc pomiary nie przestają przychodzić.
- Zacięty barometr w telefonie nie kasuje już zjazdów: aplikacja przechodzi na wysokość z GPS.
- Po zabiciu aplikacji nagrywanie wraca samo tylko po przerwie do 10 minut; po dłuższej aplikacja pyta.
- Zjazdy z Overland pojawiają się na bieżąco, a pozycja na żywo działa także przy zablokowanym telefonie (osobna zgoda, tylko do 8 km od ośrodka).

## 1.0.0 – 26.12.2026
Pierwsza wersja: nagrywanie i rozpoznawanie zjazdów, mapa ekipy z panoramą 3D, dwa rankingi, historia z odtwarzaniem i GPX, ekipy z kodem QR, wyjazdy, zdjęcia, wydatki, skipassy, pogoda, osiągnięcia, podsumowania na Stories, tryb demo, laboratorium GPS, backend Supabase, kompilacja APK w GitHub Actions.

- Test zbudowanego APK na emulatorze Androida w CI.
- Tylko używane kroje czcionek w paczce (z 34 do 7 plików).
- Darmowy wariant na iPhone'a (IPA do podpisania zwykłym Apple ID), jeden plik SQL do wklejenia, test na symulatorze iPhone'a.
