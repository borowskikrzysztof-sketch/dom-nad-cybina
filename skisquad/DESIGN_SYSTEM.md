# System ICE

Punkt odniesienia: zatwierdzona makieta pięciu ekranów. Grafika makiety nie jest nigdzie użyta – każdy element to komponent.

**Kolory** (`src/ui/theme.ts`): `#FFFFFF` · `#F4FAFF` tło · `#C6E9FA` lód · `#30A9DF` akcent · `#0066FF` główny · `#164E75` granat · `#081C38` tekst. Ciemny motyw to te same role na granacie. Podium: złoto, srebro, brąz. Trudność tras ma kolory z polskich stoków.

**Pismo:** Inter (interfejs), Inter ExtraBold Italic (logo i prędkość), Source Serif 4 Bold (nagłówki ekranów). Liczby o stałej szerokości cyfr.

| Komponent | Zasady |
|---|---|
| `Card` | lodowe szkło: gradient, jasna krawędź, miękki cień, promień 20 |
| `Button` | wysokość 52 (duży 62) – do obsługi w rękawiczkach |
| `HoldButton` | „Zakończ" wymaga przytrzymania 1,2 s |
| `Stat`, `Row`, `Segmented`, `Toggle`, `Field`, `Sheet` | jeden wygląd na wszystkich ekranach |
| `Speedometer`, `AreaChart`, `Bars` | rysowane wektorowo; bez czerwonej strefy i zachęt do szybkiej jazdy |
| `Avatar` | zdjęcie, inicjał albo wektorowy portret w demo |
| `Icon` | Lucide + własne „narciarz" i „wyciąg"; bez emoji |

**Ruch:** sprężyste naciśnięcie, płynna wskazówka, pulsujący znacznik nagrywania. **Haptyka:** lekka przy dotknięciu, mocniejsza przy zapisie; można wyłączyć.
**Dostępność:** etykiety dla czytnika ekranu, kontrast tekstu na tle kart, układ sprawdzony od 320 px szerokości.
