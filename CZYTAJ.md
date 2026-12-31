# Kanion 900

Wyścigi odrzutowców przez kanion, dla 1–12 graczy, w przeglądarce.

## Uruchomienie

Kliknij dwukrotnie `Graj.bat` albo wpisz `python server.py` i otwórz http://localhost:8080.
Potrzebny jest Python 3.10+ i internet (silnik Three.js oraz czcionki wczytują się z sieci).

## Granie ze znajomymi

- Przez internet: kliknij dwukrotnie `Graj ze znajomymi.bat` (albo wpisz `python server.py --online`) i wyślij link, który się pokaże. Potrzebny jest cloudflared (`winget install Cloudflare.cloudflared`). Każdy, kto ma link, może dołączyć; link znika po zamknięciu okna.
- W tej samej sieci: `python server.py --lan`, a znajomi wpisują `http://ADRES-TWOJEGO-KOMPUTERA:8080`.

## Zasady

- Przelot między pylonami bramki dodaje paliwa do dopalacza. Lot tuż przy skale i w strumieniu za rywalem też.
- Hamulec zacieśnia zakręt. Lekkie otarcie o skałę wybacza, mocne uderzenie cofa na trasę.
- Nie wylatuj ponad krawędź kanionu: po 4,5 s maszyna wraca na trasę.

## Pliki

- `server.py`: serwer, zasady wyścigu, przekazywanie pozycji
- `public/js/terrain.js`: tor, kolejność przeszkód (`PLAN`) i kształt kanionu; `world.js`: skały, niebo, woda, rośliny; `obstacles.js`: przeszkody
- `public/js/flight.js`: model lotu; `jet.js`: wygląd maszyny; `main.js`: gra, kamera, HUD; `post.js`: rozmycie ruchu i pył
- `tools/make_jet.py`: skrypt Blendera, który tworzy `public/assets/jet.glb`; `prep_*.py`: skrypty, które z materiałów Poly Haven zrobiły lekkie pliki gry

Tekstury, niebo, rośliny i głazy: Poly Haven (polyhaven.com), licencja CC0.
