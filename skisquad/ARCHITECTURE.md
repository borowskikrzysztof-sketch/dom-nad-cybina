# Architektura

```
app/            ekrany (Expo Router)
src/core/       czysta logika bez zależności od telefonu: filtr GPS, klasyfikator, statystyki, symulator, GPX, rozliczenia
src/tracking/   zadanie GPS w tle, stan jazdy, uprawnienia, Live Activity / powiadomienie
src/data/       baza lokalna (SQLite), kolejka wysyłki, interfejs Backend: Supabase albo Demo
src/state/      konto, ustawienia, wybrana ekipa i ośrodek
src/map/        panorama 3D (offline) i mapa GPS MapLibre
src/ui/         system komponentów ICE
supabase/       migracje SQL, szablony e-mail, funkcja push
tools/          generatory panoram, danych tras i ikon
```

## Przepływ pomiaru
`expo-location` (zadanie w tle) → `GpsFilter` → zapis do SQLite → `TrackEngine` (odcinki na żywo) → ekran.
Po „Zakończ": pełna analiza → zjazdy w SQLite → kolejka `outbox` → RPC `upsert_session` / `push_points` / `finalize_session` → serwer **sam przelicza** dystans i prędkość z punktów.

- Każdy pomiar trafia na dysk natychmiast (WAL). Po awarii sesja jest odtwarzana, a przerwa liczona jak pauza.
- Sesja, punkty i zjazdy mają stałe identyfikatory, więc ponowna wysyłka niczego nie dubluje. Ponowienia: 15 s → 30 min.
- Konflikt: ostatnia wersja sesji z telefonu zastępuje zjazdy tej sesji. Dwie nakładające się w czasie jazdy tej samej osoby (np. dwa telefony) blokuje ograniczenie wykluczające w bazie.
- Każde konto i tryb demo mają osobny plik SQLite.

## Rozpoznawanie aktywności
1. Filtr: kolejność, dokładność ≤ 40 m, skoki, lokalizacje podstawione (mock).
2. Cechy w oknie: prędkość, pion (barometr lub wygładzone GPS), prostoliniowość, równomierność prędkości, odległość od linii tras i wyciągów z OpenStreetMap.
3. Reguły (`RULES` w `classify.ts`) → łączenie krótkich odcinków → korekta granic. Wynik: zjazd, wyciąg, postój, chodzenie, samochód, niepewny + pewność 0–1.
4. Prędkość maksymalna musi utrzymać się w kilku kolejnych pomiarach i zgadzać z przemieszczeniem. Pojedynczy skok nie ustanowi rekordu.
5. Ręczna poprawka jest zapisywana obok wyniku algorytmu, oznaczana w rankingu i ponownie weryfikowana.

## Lokalizacja w tle
- Wystarcza zgoda „Podczas używania". iOS: tryb tła `location` i niebieski wskaźnik. Android: usługa pierwszoplanowa typu `location` ze stałym powiadomieniem. Aplikacja nie prosi o „Zawsze".
- Profile: dokładny (1 s / 2 m), zrównoważony (2 s / 5 m), oszczędny (4 s / 12 m). Filtr odległości usypia aplikację na postojach.

### Wersja internetowa
`WebStore` trzyma dane w pamięci i od razu zapisuje je w IndexedDB. `webGps.ts` łączy `watchPosition` z Screen Wake Lock. Strona nie działa przy zablokowanym ekranie, więc `tracker_ingest` przyjmuje ślad z aplikacji Overland. Kod urządzenia pozwala tylko dopisywać punkty, w bazie leży jego skrót, a ślad widzi wyłącznie właściciel. `services/tracker.ts` odcina punkty poza ośrodkami, zapisuje jazdę i kasuje ślad z serwera.

## Baza i bezpieczeństwo
- Wszystkie tabele mają RLS. Role `anon` niczego nie widzi. Zapisy wrażliwe idą przez funkcje `security definer` z pustym `search_path`.
- Aplikacja nie ma uprawnień do kolumn z wynikami weryfikacji – nie może wpisać sobie rekordu.
- Ranking: dwie niezależne tabele (prędkość jednego zjazdu, suma dystansu). Zakresy: dzień, wyjazd, sezon (1 VII–30 VI), wszystkie. Strefa Europe/Warsaw.
- Pozycja na żywo: jedna, ostatnia, na osobę. Zapis i odczyt tylko w ekipach z włączoną zgodą; wyłączenie od razu kasuje pozycję.
- Kody zaproszeń: 8 losowych znaków, ważne do 14 dni, z limitem użyć; administrator zarządza członkami.
- Tokeny logowania są w pęku kluczy / Keystore. Zdjęcia w prywatnych zasobnikach, podpisane adresy; EXIF usuwany w telefonie.
- Eksport danych i usunięcie konta kasujące wszystko (RODO) są w Ustawieniach.
- Granica ochrony: ktoś, kto zmodyfikuje aplikację, może wysłać spreparowany, fizycznie wiarygodny ślad. Dla ekipy znajomych to akceptowalne.

## Mapy i dane
- Trasy i wyciągi 14 ośrodków: OpenStreetMap (ODbL) z wydania Overture Maps 2026-12-16. Aktualizacja: `tools/terrain/overture.py`, potem `resorts.py`.
- Panorama Białki to render prawdziwej rzeźby terenu; pozycje GPS są na nią rzutowane macierzą kamery (`projection.ts`). Obejmuje stok Kotelnicy – reszta ośrodka jest na mapie GPS.
- Mapa GPS: MapLibre + OpenFreeMap (bez klucza). Pakiety offline na ośrodek.

## Apple Watch
Zegarek może użyć `src/core` przez JavaScriptCore albo przepisać go 1:1 (to czyste funkcje). Kontrakt: zegarek nagrywa `GpsPoint[]` i przekazuje je przez WatchConnectivity do `addPoints`; stan jazdy dla tarczy to już istniejący `Presence`. Aplikacja na zegarek wymaga osobnego celu natywnego i nie jest częścią tej wersji.
