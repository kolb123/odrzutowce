# Kanion 900

Wyścigi odrzutowców przez kanion, w przeglądarce, dla 1–12 graczy. **Multiplayer już jest.**

## Jak uruchomić

Potrzebne: Python 3.10+ i internet (Three.js i czcionki wczytują się z sieci). Nie ma nic do instalowania przez npm ani pip.

```
python server.py
```

Potem otwórz http://localhost:8080. Na Windowsie wystarczy dwuklik w `Graj.bat`.

Ze znajomymi:

- ta sama sieć: `python server.py --lan`, znajomi otwierają `http://ADRES-KOMPUTERA:8080`
- przez internet: `python server.py --online` albo `Graj ze znajomymi.bat`; potrzebny jest cloudflared (`winget install Cloudflare.cloudflared`). Każdy, kto ma link, może dołączyć.

## Sterowanie

`A`/`D` skręt, `W`/`S` góra i dół, `Shift` dopalacz, `Spacja` hamulec, `C` kamera, `Enter` start wyścigu.

## Technologie

- Klient: Three.js 0.187 (z CDN), czysty JavaScript, bez etapu budowania
- Serwer: Python, sama biblioteka standardowa, własna obsługa WebSocket. **Bez Node.js i Colyseusa.**
- Grafika: model odrzutowca ze skryptu Blendera (`tools/`), tekstury i skały na bazie Poly Haven (CC0)

## Co działa

- lot, kolizje, trasa z przeszkodami i bramkami, menu
- wyścig od odliczania do tabeli wyników; do 12 graczy i do 7 botów
- multiplayer: wspólny zegar, pozycje na żywo, ponowne łączenie z serwerem; dwóch graczy sprawdzonych także przez internet (ping 60–90 ms)

## Czego nie ma albo co jest niepewne

- nie ma strzelania, trafień ani punktów za nie
- jest jeden wspólny wyścig na serwer, bez osobnych pokoi
- pozycję i czasy podaje klient, serwer sprawdza je tylko pobieżnie, więc da się oszukiwać
- nie ma sterowania na telefonie
- dźwięk i pad nie były sprawdzane, podobnie działanie na słabszych komputerach

## Pliki

- `server.py`: serwer, zasady wyścigu, przekazywanie pozycji
- `public/js/`: `main` (gra, kamera, HUD), `flight` (model lotu), `jet` (wygląd maszyny), `world` i `terrain` (świat i tor), `obstacles` (przeszkody), `net` (połączenie), `audio` (dźwięk), `post` (efekty obrazu), `worker` (obliczenia w tle)
- `public/assets/`: modele i tekstury
- `tools/`: skrypty Blendera, które tworzą zasoby; do grania niepotrzebne
- `CZYTAJ.md`: zasady gry

## Współpraca

Nie przebudowujemy gry, dopóki nie ustalimy nowego podziału pracy.
